package main

import (
	"bufio"
	"bytes"
	"compress/gzip"
	"context"
	"crypto/sha256"
	_ "embed"
	"fmt"
	"io"
	"os"
	"os/exec"
	"os/signal"
	"path/filepath"
	"strconv"
	"strings"
	"sync/atomic"
	"syscall"
	"time"
)

//go:embed kitchen.bin.gz
var kitchen []byte

const rendererHash = "b2c9509e8976622b62fced918bf12f8031ddcd366486ff8c33862644cfbb01ca"

var pinned = map[string]string{
	"cycles.exe":                    rendererHash,
	"lib/kernel_compute_50.ptx.zst": "18095c2b15b29fef84e010fd900df50c515d96eccc3311d07daa6eee4de15385",
	"lib/kernel_compute_75.ptx.zst": "ffe644cd394c9fe8863aef5d02f619b5f33478711ba1f2570969b31ee181fa62",
}

func pinnedRuntime(root string) string {
	for file, expected := range pinned {
		data, e := os.ReadFile(filepath.Join(root, file))
		if e != nil || fmt.Sprintf("%x", sha256.Sum256(data)) != expected {
			return ""
		}
	}
	return filepath.Join(root, "cycles.exe")
}
func locate(dir string) string {
	folders := []string{dir}
	for _, base := range []string{filepath.Join(os.Getenv("LOCALAPPDATA"), "Programs"), os.Getenv("ProgramFiles")} {
		if filepath.IsAbs(base) {
			folders = append(folders, filepath.Join(base, "123 Home Visualizer"))
		}
	}
	if len(os.Args) > 1 && os.Args[1] != "--batch" {
		folders = []string{os.Args[1]}
	}
	for _, folder := range folders {
		if strings.EqualFold(filepath.Ext(folder), ".exe") {
			folder = filepath.Dir(folder)
		}
		folder, _ = filepath.Abs(folder)
		for _, path := range []string{filepath.Join(folder, "resources", "cycles"), folder} {
			if bin := pinnedRuntime(path); bin != "" {
				return bin
			}
		}
	}
	return ""
}
func command(ctx context.Context, dir, exe, mode string) *exec.Cmd {
	cmd := exec.CommandContext(ctx, exe, mode)
	cmd.Dir = dir
	cmd.SysProcAttr = &syscall.SysProcAttr{HideWindow: true}
	return cmd
}

type progress struct {
	percent atomic.Int32
	rest    string
}

func (s *progress) Write(p []byte) (int, error) {
	s.rest += string(p)
	for {
		line, tail, ok := strings.Cut(s.rest, "\n")
		if !ok {
			break
		}
		s.rest = tail
		if strings.HasPrefix(line, "PROGRESS ") {
			n, err := strconv.Atoi(strings.TrimSpace(line[9:]))
			if err == nil && n >= 0 && n <= 100 {
				s.percent.Store(int32(n))
				fmt.Printf("\rRendering the kitchen   %3d%%", n)
			}
		}
	}
	return len(p), nil
}

func check(ctx context.Context, dir, out string, w io.Writer) (string, int) {
	fail := func(msg string) (string, int) { return "NOT VERIFIED - " + msg, 1 }
	fmt.Fprintf(w, "123 Home Visualizer 1.29.0  |  Cycles 5.4.0  |  %s\n", time.Now().UTC().Format(time.RFC3339))
	exe := locate(dir)
	if exe == "" {
		return fail("Could not find the original 1.29.0 renderer and CUDA kernels. Drag the installed app folder onto Check-Cycles.exe.")
	}
	fmt.Fprintf(w, "Renderer SHA-256 %s\nBoth NVIDIA kernels match the published installer.\n", rendererHash)
	tmp, err := os.MkdirTemp("", "cycles-device-test-")
	if err != nil {
		return fail("Cannot create a private render folder.")
	}
	defer os.RemoveAll(tmp)
	probeCtx, stop := context.WithTimeout(ctx, 45*time.Second)
	list, err := command(probeCtx, tmp, exe, "--devices").Output()
	stop()
	if err != nil {
		return fail("The installed Cycles device scan failed. Check that all application files are present.")
	}
	cpu, gpu := deviceList(string(list))
	fmt.Fprintf(w, "CPU  %s\nCUDA  %s\n", cpu, gpu)
	if cpu == "" {
		return fail("Cycles did not detect a CPU.")
	}
	if gpu == "" {
		return fail("Cycles found no compatible NVIDIA GPU. Check the GPU and driver (580 series or newer). No CPU-only retry was allowed.")
	}
	ids, v, err := adapters()
	fmt.Fprintf(w, "CUDA driver API  %d.%d\n", v/1000, (v%1000)/10)
	if err != nil {
		fmt.Fprintln(w, err)
	}
	for id := range ids {
		fmt.Fprintf(w, "CUDA adapter LUID  %016x\n", id)
	}
	z, err := gzip.NewReader(bytes.NewReader(kitchen))
	if err != nil {
		return fail("Cannot open the built-in project.")
	}
	scene, err := io.ReadAll(z)
	z.Close()
	if err != nil || os.WriteFile(filepath.Join(tmp, "scene.bin"), scene, 0600) != nil {
		return fail("Cannot prepare the built-in project.")
	}
	const mode = "--hybrid"
	fmt.Fprintf(w, "Oak & Olive Kitchen  %dx%d  %d samples  %s\n", width, height, samples, mode)
	fmt.Fprintln(w, "A first run can take several minutes while the driver prepares CUDA kernels.")
	cmd := command(ctx, tmp, exe, mode)
	var errOut bytes.Buffer
	var status progress
	cmd.Stdout = &status
	cmd.Stderr = &errOut
	start := time.Now()
	if cmd.Start() != nil {
		return fail("Could not launch the native renderer.")
	}
	done := make(chan error, 1)
	go func() { done <- cmd.Wait() }()
	m := monitor{pid: cmd.Process.Pid, adapters: ids}
	defer m.close()
	fmt.Fprintf(w, "Cycles process ID  %d\n", m.pid)
	monitoring := true
	if err := m.open(); err != nil {
		monitoring = false
		fmt.Fprintln(w, "Monitoring unavailable.", err)
	}
	ticker := time.NewTicker(200 * time.Millisecond)
	defer ticker.Stop()
	measurements := []reading{}
	lastProgress := int(status.percent.Load())
	lastTime := time.Now()
	lastCPU := -1.0
	if monitoring {
		lastCPU = m.cpuSeconds()
	}
	var result error
loop:
	for {
		select {
		case result = <-done:
			break loop
		case <-ticker.C:
			if !monitoring {
				continue
			}
			load, name := m.gpuUsage()
			cpuNow := m.cpuSeconds()
			now := time.Now()
			percent := int(status.percent.Load())
			interval := now.Sub(lastTime).Seconds()
			if lastCPU >= 0 && cpuNow >= lastCPU && interval > 0 && percent > 0 {
				measurements = append(measurements, reading{now.Sub(start).Seconds(), interval, (cpuNow - lastCPU) / interval, load, lastProgress, percent, name})
			}
			lastProgress = percent
			lastTime = now
			lastCPU = cpuNow
		}
	}
	fmt.Println()
	fmt.Fprintf(w, "Elapsed  %.2f seconds   Final progress  %d%%\n", time.Since(start).Seconds(), status.percent.Load())
	if ctx.Err() != nil {
		return fail("The test was stopped or timed out.")
	}
	if result != nil {
		fmt.Fprintln(w, "Cycles", result)
		for _, line := range strings.Split(errOut.String(), "\n") {
			if strings.HasPrefix(line, "Cycles: ") || strings.Contains(line, "CUDA error") {
				fmt.Fprintln(w, strings.TrimSpace(line))
			}
		}
	}
	file := filepath.Join(tmp, "render.png")
	imageOK := result == nil && validKitchen(file)
	if imageOK {
		data, e := os.ReadFile(file)
		if e != nil || os.WriteFile(filepath.Join(out, "Kitchen.png"), data, 0600) != nil {
			return fail("Unable to save Kitchen.png.")
		}
		fmt.Fprintf(w, "Kitchen.png SHA-256 %x\n", sha256.Sum256(data))
	}
	if monitoring && !m.matched {
		fmt.Fprintf(w, "No matching process GPU counter was seen. Final PDH status 0x%08x.\n", m.latestStatus)
	}
	f, e := os.Create(filepath.Join(out, "Samples.csv"))
	if e != nil {
		return fail("Unable to save the samples.")
	}
	fmt.Fprintln(f, "end_seconds,interval_seconds,from_percent,to_percent,cpu_core_equivalents,nvidia_peak_engine_percent,matched_interval,engine")
	for _, s := range measurements {
		fmt.Fprintf(f, "%.4f,%.4f,%d,%d,%.4f,%.4f,%t,%s\n", s.Seconds, s.Interval, s.From, s.To, s.Cores, s.GPU, s.overlap(), s.Engine)
	}
	if f.Close() != nil {
		return fail("Unable to finish writing the samples.")
	}
	fmt.Fprintln(w, "Samples.csv covers the Cycles process only. CPU units are logical cores. GPU is the busiest matching compute-capable engine.")
	fmt.Fprintln(w, "This measures simultaneous activity during rendering. It does not measure each device's exact pixel share.")
	return verdict(mode, result == nil, imageOK, status.percent.Load() == 100, measurements)
}
func run() int {
	self, e := os.Executable()
	if e != nil {
		return 1
	}
	dir := filepath.Dir(self)
	out, e := os.MkdirTemp(dir, "Cycles-results-")
	if e != nil {
		fmt.Println("Extract the ZIP into a writable folder, then try again.")
		return 1
	}
	fmt.Println("Results folder:", out)
	f, e := os.Create(filepath.Join(out, "Report.txt"))
	if e != nil {
		return 1
	}
	defer f.Close()
	w := io.MultiWriter(os.Stdout, f)
	parent, cancel := signal.NotifyContext(context.Background(), os.Interrupt)
	defer cancel()
	ctx, stop := context.WithTimeout(parent, 20*time.Minute)
	defer stop()
	msg, code := check(ctx, dir, out, w)
	fmt.Fprintln(w, "\n"+msg)
	return code
}
func main() {
	code := run()
	if len(os.Args) < 2 || os.Args[1] != "--batch" {
		fmt.Println("\nPress Enter to close.")
		bufio.NewReader(os.Stdin).ReadString('\n')
	}
	os.Exit(code)
}

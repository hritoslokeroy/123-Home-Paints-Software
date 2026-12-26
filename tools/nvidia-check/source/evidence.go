// Evidence for the unmodified Windows 1.29.0 Cycles host.
package main

import (
	"fmt"
	"image/png"
	"os"
	"regexp"
	"strconv"
	"strings"
)

const (
	width   = 960
	height  = 600
	samples = 128
)

var engineName = regexp.MustCompile(`(?i)^pid_([0-9]+)_luid_0x([a-f0-9]+)_0x([a-f0-9]+)_phys_[0-9]+_eng_[0-9]+_engtype_(compute[0-9_]*|cuda[0-9_]*|3d)(?:#[0-9]+)?$`)

// Only compute-capable engines from THIS Cycles PID on the NVIDIA adapter.
// Ignore engines used for copies, display composition or video decoding.
func matches(name string, pid int, allowed map[uint64]bool) bool {
	m := engineName.FindStringSubmatch(name)
	if len(m) == 0 || m[1] != strconv.Itoa(pid) {
		return false
	}
	high, err1 := strconv.ParseUint(m[2], 16, 32)
	low, err2 := strconv.ParseUint(m[3], 16, 32)
	return err1 == nil && err2 == nil && allowed[high<<32|low]
}

type reading struct {
	Seconds, Interval, Cores, GPU float64
	From, To                      int
	Engine                        string
}

func (s reading) overlap() bool {
	// Discard process startup, JIT, first batch, final image assembly & denoising.
	// Demand more CPU time than a single CUDA submission thread could consume.
	return s.Interval >= .10 && s.Interval <= 1 && s.From > 0 && s.From <= s.To && s.To < 99 &&
		s.Cores >= 1.25 && s.GPU >= 1 && s.GPU <= 100 && s.Engine != ""
}
func verdict(mode string, clean, imageOK, finished bool, rows []reading) (string, int) {
	if mode != "--hybrid" || !clean || !imageOK || !finished {
		return "NOT VERIFIED - the strict hybrid render did not finish with a valid kitchen image.", 1
	}
	count := 0
	var seconds float64
	for _, s := range rows {
		if s.overlap() {
			count++
			seconds += s.Interval
		}
	}
	if count < 2 || seconds < .35 {
		return "INCONCLUSIVE - hybrid render finished but there was insufficient simultaneous CPU and NVIDIA telemetry.", 2
	}
	return fmt.Sprintf("OBSERVED - the same Cycles hybrid process used CPU and NVIDIA resources in %d matching intervals (%.2f seconds sampled).", count, seconds), 0
}
func validKitchen(path string) bool {
	f, err := os.Open(path)
	if err != nil {
		return false
	}
	defer f.Close()
	im, err := png.Decode(f)
	if err != nil || im.Bounds().Dx() != width || im.Bounds().Dy() != height {
		return false
	}
	for _, top := range []int{0, height / 2} {
		low, high := 255, 0
		for y := top + 8; y < top+height/2; y += 16 {
			for x := 8; x < width; x += 16 {
				r, g, b, _ := im.At(x, y).RGBA()
				v := int((r + g + b) / (3 * 257))
				if v < low {
					low = v
				}
				if v > high {
					high = v
				}
			}
		}
		if high-low < 40 {
			return false
		}
	}
	return true
}
func deviceList(lines string) (cpu, gpu string) {
	for _, s := range strings.Split(lines, "\n") {
		if strings.HasPrefix(s, "DEVICE CPU ") {
			cpu = strings.TrimSpace(s[11:])
		}
		if strings.HasPrefix(s, "DEVICE CUDA ") {
			gpu = strings.TrimSpace(s[12:])
		}
	}
	return
}

package main

import (
	"fmt"
	"math"
	"os"
	"path/filepath"
	"runtime"
	"syscall"
	"unsafe"
)

func systemDLL(name string) *syscall.LazyDLL {
	return syscall.NewLazyDLL(filepath.Join(os.Getenv("SystemRoot"), "System32", name))
}

// Each Windows GPU engine counter identifies an adapter by its LUID.
// Ask the NVIDIA CUDA driver for those exact identifiers, not just the model names.
func adapters() (map[uint64]bool, int, error) {
	dll := systemDLL("nvcuda.dll")
	init := dll.NewProc("cuInit")
	version := dll.NewProc("cuDriverGetVersion")
	count := dll.NewProc("cuDeviceGetCount")
	device := dll.NewProc("cuDeviceGet")
	luid := dll.NewProc("cuDeviceGetLuid")
	for _, fn := range []*syscall.LazyProc{init, version, count, device, luid} {
		if err := fn.Find(); err != nil {
			return nil, 0, fmt.Errorf("CUDA driver API unavailable (%s)", fn.Name)
		}
	}
	if rc, _, _ := init.Call(0); rc != 0 {
		return nil, 0, fmt.Errorf("CUDA driver initialization returned %d", rc)
	}
	var v, n int32
	version.Call(uintptr(unsafe.Pointer(&v)))
	count.Call(uintptr(unsafe.Pointer(&n)))
	ids := make(map[uint64]bool)
	for i := int32(0); i < n; i++ {
		var dev int32
		var id uint64
		var mask uint32
		if rc, _, _ := device.Call(uintptr(unsafe.Pointer(&dev)), uintptr(i)); rc != 0 {
			continue
		}
		if rc, _, _ := luid.Call(uintptr(unsafe.Pointer(&id)), uintptr(unsafe.Pointer(&mask)), uintptr(dev)); rc == 0 && id != 0 && mask != 0 {
			ids[id] = true
		}
	}
	if len(ids) == 0 {
		return nil, int(v), fmt.Errorf("no CUDA adapter exposed a Windows WDDM identifier")
	}
	return ids, int(v), nil
}

var (
	pdh        = systemDLL("pdh.dll")
	openQuery  = pdh.NewProc("PdhOpenQueryW")
	closeQuery = pdh.NewProc("PdhCloseQuery")
	addCounter = pdh.NewProc("PdhAddEnglishCounterW")
	collect    = pdh.NewProc("PdhCollectQueryData")
	getArray   = pdh.NewProc("PdhGetFormattedCounterArrayW")
)

type monitor struct {
	handle         syscall.Handle
	query, counter uintptr
	adapters       map[uint64]bool
	pid            int
	latestStatus   uint32
	matched        bool
}

func (m *monitor) close() {
	if m.query != 0 {
		closeQuery.Call(m.query)
	}
	if m.handle != 0 {
		syscall.CloseHandle(m.handle)
	}
}
func (m *monitor) open() error {
	if len(m.adapters) == 0 {
		return fmt.Errorf("no matching NVIDIA telemetry adapter")
	}
	for _, proc := range []*syscall.LazyProc{openQuery, closeQuery, addCounter, collect, getArray} {
		if proc.Find() != nil {
			return fmt.Errorf("Windows performance counter API unavailable")
		}
	}
	var err error
	// Query-only access to our child process.
	m.handle, err = syscall.OpenProcess(0x1000, false, uint32(m.pid))
	if err != nil {
		return err
	}
	if rc, _, _ := openQuery.Call(0, 0, uintptr(unsafe.Pointer(&m.query))); rc != 0 {
		return fmt.Errorf("PdhOpenQuery 0x%x", uint32(rc))
	}
	path, _ := syscall.UTF16PtrFromString(`\GPU Engine(*)\Utilization Percentage`)
	if rc, _, _ := addCounter.Call(m.query, uintptr(unsafe.Pointer(path)), 0, uintptr(unsafe.Pointer(&m.counter))); rc != 0 {
		return fmt.Errorf("GPU counters unavailable (0x%x)", uint32(rc))
	}
	collect.Call(m.query)
	return nil
}

func (m *monitor) cpuSeconds() float64 {
	var created, exited, kernel, user syscall.Filetime
	if syscall.GetProcessTimes(m.handle, &created, &exited, &kernel, &user) != nil {
		return -1
	}
	ticks := func(f syscall.Filetime) uint64 { return uint64(f.HighDateTime)<<32 | uint64(f.LowDateTime) }
	return float64(ticks(kernel)+ticks(user)) / 1e7
}

// Native x64 PDH_FMT_COUNTERVALUE_ITEM_W, with PDH_FMT_DOUBLE.
type engineItem struct {
	Name    *uint16
	Status  uint32
	Padding uint32
	Util    float64
}

func (m *monitor) gpuUsage() (float64, string) {
	rc, _, _ := collect.Call(m.query)
	m.latestStatus = uint32(rc)
	if rc != 0 {
		return 0, ""
	}
	var size, count uint32
	const formatDouble = 0x200
	rc, _, _ = getArray.Call(m.counter, formatDouble, uintptr(unsafe.Pointer(&size)), uintptr(unsafe.Pointer(&count)), 0)
	m.latestStatus = uint32(rc)
	if uint32(rc) != 0x800007d2 || size == 0 || size > 64*1024*1024 {
		return 0, ""
	} // PDH_MORE_DATA
	buf := make([]byte, size)
	rc, _, _ = getArray.Call(m.counter, formatDouble, uintptr(unsafe.Pointer(&size)), uintptr(unsafe.Pointer(&count)), uintptr(unsafe.Pointer(&buf[0])))
	m.latestStatus = uint32(rc)
	if rc != 0 || uintptr(count) > uintptr(len(buf))/unsafe.Sizeof(engineItem{}) {
		return 0, ""
	}
	base := uintptr(unsafe.Pointer(&buf[0]))
	end := base + uintptr(len(buf))
	best, label := 0.0, ""
	for _, item := range unsafe.Slice((*engineItem)(unsafe.Pointer(&buf[0])), count) {
		if item.Status > 1 || math.IsNaN(item.Util) || item.Util < 0 || item.Util > 100 {
			continue
		}
		ptr := uintptr(unsafe.Pointer(item.Name))
		if ptr < base || ptr >= end {
			continue
		}
		name := syscall.UTF16ToString(unsafe.Slice(item.Name, min((end-ptr)/2, 512)))
		if !matches(name, m.pid, m.adapters) {
			continue
		}
		m.matched = true
		if item.Util > best || label == "" {
			best, label = item.Util, name
		}
	}
	runtime.KeepAlive(buf)
	return best, label
}

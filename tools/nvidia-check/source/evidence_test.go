package main

import "testing"

func TestEngineAttribution(t *testing.T) {
	onlyGPU := map[uint64]bool{0x10000dead: true}
	for _, s := range []string{"Compute_0", "3D", "Cuda", "Compute"} {
		if !matches("pid_664_luid_0x00000001_0x0000DEAD_phys_0_eng_1_engtype_"+s, 664, onlyGPU) {
			t.Error(s)
		}
	}
	for _, s := range []string{"pid_665_luid_0x1_0xdead_phys_0_eng_1_engtype_Compute", "pid_664_luid_0x1_0xbeef_phys_0_eng_1_engtype_Compute", "pid_664_luid_0x1_0xdead_phys_0_eng_1_engtype_Copy", "pid_664_luid_0x1_0xdead_phys_0_eng_1_engtype_VideoDecode", "bad"} {
		if matches(s, 664, onlyGPU) {
			t.Error(s)
		}
	}
}
func TestEvidenceRules(t *testing.T) {
	// Unit fixtures exercise classification only. They are never used in real reports.
	a := reading{Seconds: 1, Interval: .22, From: 8, To: 12, Cores: 3, GPU: 28, Engine: "test"}
	b := a
	b.Seconds += .22
	rows := []reading{a, b}
	if _, exit := verdict("--hybrid", true, true, true, rows); exit != 0 {
		t.Fatal("paired intervals")
	}
	for _, state := range [][3]bool{{false, true, true}, {true, false, true}, {true, true, false}} {
		if _, exit := verdict("--hybrid", state[0], state[1], state[2], rows); exit == 0 {
			t.Fatal("invalid render")
		}
	}
	if _, exit := verdict("--cpu", true, true, true, rows); exit == 0 {
		t.Fatal("CPU fallback")
	}
	for _, mutate := range []func(*reading){
		func(s *reading) { s.From = 0 }, func(s *reading) { s.To = 99 }, func(s *reading) { s.Cores = 1 }, func(s *reading) { s.GPU = 0 }, func(s *reading) { s.Engine = "" }, func(s *reading) { s.Interval = 2 },
	} {
		c := b
		mutate(&c)
		if _, exit := verdict("--hybrid", true, true, true, []reading{a, c}); exit == 0 {
			t.Fatal("failed to exclude", c)
		}
	}
	c, d := a, b
	c.Cores = 0
	d.GPU = 0
	if _, exit := verdict("--hybrid", true, true, true, []reading{c, d}); exit == 0 {
		t.Fatal("disjoint activity")
	}
}
func TestDevices(t *testing.T) {
	a, b := deviceList("Warning\r\nDEVICE CPU Core X\r\nDEVICE CUDA NVIDIA RTX Test\r\n")
	if a != "Core X" || b != "NVIDIA RTX Test" {
		t.Fatal(a, b)
	}
	_, no := deviceList("DEVICE CPU Intel\nDEVICE HIP Other")
	if no != "" {
		t.Fatal("no CUDA")
	}
}

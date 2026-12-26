123 Home Visualizer 1.29.0
Windows x64 | Cycles CPU and NVIDIA hardware check

1. Extract the entire ZIP into a writable folder.
2. Run Check-Cycles.exe on the Windows computer with the NVIDIA GPU.
   The checker is unsigned. It needs no administrator rights or internet access.
3. Wait for the result. The first render may take several minutes.
   Look in Cycles-results-... beside the checker for Report.txt.
   If present, Samples.csv and Kitchen.png provide additional evidence.

This package includes the original Cycles renderer, its libraries, and the
CUDA kernels from the public 1.29.0 installer. It does not install or update
the app. The test uses only the bundled Oak & Olive Kitchen scene. It
does not read your projects or upload the results.

Use a compatible NVIDIA GPU and current NVIDIA Windows driver (580 or newer).
Windows GPU performance counters require a WDDM driver. Close other renders
and connect laptop power for a consistent test. Ctrl+C cancels the render.

What the results mean

OBSERVED
The original Cycles process finished a strict --hybrid render and produced
a detailed 960 x 600 PNG. Windows also recorded simultaneous CPU and NVIDIA
engine activity for the same process during rendering.

INCONCLUSIVE
Rendering completed, but there was insufficient matching activity to confirm
overlap. Missing counters, a short run, or a CPU with very few cores can
cause this. It does not prove that the GPU failed.

NOT VERIFIED
The hardware scan, renderer check or render did not pass. Check the report.
The utility never retries on the CPU alone.

How it works

The test checks the SHA-256 of cycles.exe and both CUDA kernels. It requests
128 samples on the CPU and one CUDA GPU together. The shipped Windows host
requires a multi-device session for --hybrid. It exits with an error if the
two devices cannot be selected. The desktop app's CPU retry is deliberately
excluded here.

Windows reports CPU time for the renderer PID and per-engine GPU activity
for that PID. Only NVIDIA adapter identifiers returned by the CUDA driver
are eligible. Compute, CUDA and 3D engine readings qualify. Copy and video
engines are excluded. A value of 2 in the CPU column means two logical cores'
worth of CPU time during the interval. The GPU column is the busiest matched
engine in that interval, as a percentage.

A positive result requires at least two qualifying intervals totaling at
least 0.35 seconds. Each must have at least 1.25 CPU core equivalents and
1 percent GPU utilization while progress is above zero and below 99 percent.
This is process activity evidence, not a count of the rays each device traced.
The report includes device names and the local process ID. Review it before
sharing. Only Report.txt and Samples.csv are needed for review.

Source and provenance

The checker source, unit tests and compressed sample are in source/.
To build with Go 1.24 on Windows x64, run these commands from source/.
  go test -buildvcs=false .
  go build -buildvcs=false -trimpath -ldflags="-s -w" -o ../Check-Cycles.exe .

Visualizer and Cycles source
https://github.com/hritoslokeroy/123-Home-Paints-Software/tree/v1.29.0
Original Windows release
https://github.com/hritoslokeroy/123-Home-Paints-Software/releases/tag/v1.29.0
Original installer SHA-256
90581605c913bd3a112927947b8a4ba9c7ba526da97248b6fb5fe58e2f266be9

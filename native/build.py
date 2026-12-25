"""Build the Visualizer renderer from the supplied standalone Cycles source."""
import hashlib
import os
from pathlib import Path
import shutil
import subprocess
import zipfile

ROOT = Path(__file__).resolve().parent
SOURCE = ROOT / "build/cycles"
OUTPUT = ROOT / "runtime"
BUILD = ROOT / "build/obj"
ARCHIVE = ROOT / "cycles-5.4.0.zip"
if hashlib.sha256(ARCHIVE.read_bytes()).hexdigest() != "0b712092a1c06c565d7c67c74df2ad9f4bebdc4a6f04c4523416b8313f261048":
    raise ValueError("Unexpected Cycles source version")
if not (SOURCE / "CMakeLists.txt").exists():
    with zipfile.ZipFile(ARCHIVE) as z:
        z.extractall(SOURCE.parent)
if (ROOT / "visualizer.cpp").exists():
    shutil.copyfile(ROOT / "visualizer.cpp", SOURCE / "src/app/cycles_standalone.cpp")
options = ["-DCMAKE_BUILD_TYPE=Release", f"-DCMAKE_INSTALL_PREFIX={OUTPUT}"]
disable = "USD HYDRA_RENDER_DELEGATE ALEMBIC OSL OPENSUBDIV OPENVDB NANOVDB DEVICE_OPTIX"
options.extend(f"-DWITH_CYCLES_{name}=OFF" for name in disable.split())
if os.name == "nt":
    from dependencies import get_windows_libs, get_cuda, DEPS
    DEPS.mkdir(exist_ok=True)
    get_windows_libs()
    get_cuda()
    shutil.copytree(DEPS / "windows_x64", SOURCE / "lib/windows_x64", dirs_exist_ok=True)
    options.extend(["-G", "Visual Studio 17 2022", "-A", "x64",
                    f"-DCUDA_TOOLKIT_ROOT_DIR={DEPS / 'cuda'}", "-DWITH_CYCLES_CUDA_BINARIES=ON",
                    "-DCUDA_NVCC_FLAGS=-allow-unsupported-compiler",
                    "-DCYCLES_CUDA_BINARIES_ARCH=compute_50;compute_75"])
else:
    options.extend(["-DWITH_LIBS_PRECOMPILED=OFF", "-DWITH_CYCLES_OPENIMAGEDENOISE=OFF"])
subprocess.run(["cmake", "-S", SOURCE, "-B", BUILD, *options], check=True)
subprocess.run(["cmake", "--build", BUILD, "--config", "Release", "--parallel", "4"], check=True)
subprocess.run(["cmake", "--install", BUILD, "--config", "Release"], check=True)
for name in ("LICENSE", "AUTHORS"):
    shutil.copyfile(SOURCE / name, OUTPUT / f"CYCLES-{name}.txt")
if os.name == "nt" and not (OUTPUT / "lib/kernel_compute_75.ptx.zst").is_file():
    raise RuntimeError("The CUDA kernel was not compiled")

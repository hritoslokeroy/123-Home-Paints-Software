"""Fetch the Windows build inputs. The finished application does not need a network."""
import hashlib
import json
from pathlib import Path
import shutil
import subprocess
import tempfile
import urllib.request
import zipfile

DEPS = Path(__file__).resolve().parent / "deps"
# The uploaded Blender Foundation Cycles source snapshot identifies this git commit.
CYCLES_REV = "7c48cb71e997a022595910549ab6c5a8bb6c0e8d"
BLENDER = "https://projects.blender.org/blender"
CUDA = "https://developer.download.nvidia.com/compute/cuda/redist/"
MODULES = "aom dpcpp embree fmt imath jpeg level_zero level-zero opencolorio openexr openimagedenoise openimageio openjph pthreads pugixml tbb zlib zstd"


def git(folder, *args):
    return subprocess.check_output(["git", *args], cwd=folder, encoding="utf-8").strip()


def get_windows_libs():
    target = DEPS / "windows_x64"
    if (target / ".complete").exists() and (target / ".complete").read_text() == CYCLES_REV + MODULES:
        return
    with tempfile.TemporaryDirectory() as folder:
        git(folder, "init", "-q")
        git(folder, "fetch", "--depth=1", f"{BLENDER}/cycles.git", CYCLES_REV)
        rev = git(folder, "ls-tree", "FETCH_HEAD", "lib/windows_x64").split()[2]
        print("Windows dependencies", rev, flush=True)
        git(folder, "fetch", "--depth=1", f"{BLENDER}/lib-windows_x64.git", rev)
        git(folder, "remote", "add", "origin", f"{BLENDER}/lib-windows_x64.git")
        git(folder, "lfs", "install", "--local")
        git(folder, "sparse-checkout", "set", *MODULES.split())
        git(folder, "checkout", "--detach", rev)
        git(folder, "lfs", "pull", "--include=" + ",".join(d + "/**" for d in MODULES.split()))
        target.mkdir(exist_ok=True)
        for module in MODULES.split():
            source = Path(folder) / module
            if source.exists():
                shutil.copytree(source, target / module, dirs_exist_ok=True)
        (target / ".complete").write_text(CYCLES_REV + MODULES)


def get_cuda():
    target = DEPS / "cuda"
    if (target / ".complete").exists():
        return
    version = "12.8.1"
    manifest = json.load(urllib.request.urlopen(CUDA + f"redistrib_{version}.json", timeout=60))
    for module in ("cuda_nvcc", "cuda_cudart", "cuda_cccl"):
        item = manifest[module]["windows-x86_64"]
        print("CUDA build tools", item["relative_path"], flush=True)
        with tempfile.TemporaryDirectory() as folder:
            archive = Path(folder) / "package.zip"
            urllib.request.urlretrieve(CUDA + item["relative_path"], archive)
            if hashlib.sha256(archive.read_bytes()).hexdigest() != item["sha256"]:
                raise ValueError("CUDA package hash mismatch")
            with zipfile.ZipFile(archive) as z:
                z.extractall(folder)
            shutil.copytree(Path(folder) / Path(item["relative_path"]).stem, target, dirs_exist_ok=True)
    (target / ".complete").write_text(version)


if __name__ == "__main__":
    DEPS.mkdir(exist_ok=True)
    get_windows_libs()
    get_cuda()

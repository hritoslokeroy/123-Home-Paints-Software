"""Bundle transitive dependencies of the Windows renderer and its CPU denoiser."""
import os
from pathlib import Path
import re
import shutil
import subprocess


def check_runtime(output, libs):
    windows = Path(os.environ["SystemRoot"])
    candidates = {dll.name.lower(): dll for dll in libs.rglob("*.dll")}
    pending = [output / "cycles.exe", *output.glob("*Denoise_device_cpu*.dll")]
    checked = set()
    missing = set()
    while pending:
        program = pending.pop()
        if program in checked:
            continue
        checked.add(program)
        imports = subprocess.check_output(["dumpbin", "/nologo", "/dependents", program],
                                          encoding="utf-8", errors="replace")
        # Optional delay-load libraries, such as video drivers, are not required for CPU renders.
        imports = imports.split("delay load dependencies")[0]
        for name in re.findall(r"^\s+([^\s]+\.dll)\s*$", imports, re.MULTILINE | re.IGNORECASE):
            key = name.lower()
            if key.startswith(("api-ms-", "ext-ms-")):
                continue
            dest = output / name
            if not dest.exists() and key in candidates:
                print("Adding runtime dependency", name, "required by", program.name)
                shutil.copyfile(candidates[key], dest)
            if dest.exists():
                pending.append(dest)
            elif not (windows / "System32" / name).exists():
                missing.add(f"{name} required by {program.name}")
    if missing:
        raise RuntimeError("Missing runtime DLLs: " + ", ".join(sorted(missing)))
    env = dict(os.environ, PATH=str(windows / "System32"))
    subprocess.run([output / "cycles.exe", "--devices"], env=env, check=True, timeout=60)

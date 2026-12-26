const path = require('node:path');
const fs = require('node:fs');

for (const file of ['cycles.exe', 'lib/kernel_compute_50.ptx.zst', 'lib/kernel_compute_75.ptx.zst', 'CYCLES-LICENSE.txt']) {
  const location = path.join(__dirname, '..', 'native', 'runtime', file);
  if (!fs.statSync(location, { throwIfNoEntry: false })?.size) {
    throw new Error(`Missing ${file}. Run python native/build.py in the Windows x64 developer shell before packaging.`);
  }
}

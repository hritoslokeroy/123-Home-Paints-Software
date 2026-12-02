export const surfaceDetails = {
  ceramic: { frequency: 2.7, relief: 0.28, variation: 0.13, roughness: 0.48 },
  quartz: { frequency: 0.85, relief: 0.043, variation: 0.18, roughness: 0.26 },
  stoneFloor: { frequency: 0.71, relief: 0.065, variation: 0.24, roughness: 0.38, tile: 0.60 },
  satin: { frequency: 2.4, relief: 0.031, variation: 0.035, roughness: 0.46 },
};

const size = 64;
const mask = size - 1;

function mix(a, b, t) {
  return a + (b - a) * t;
}

// The height field repeats seamlessly. Its slopes are precomputed for use at each ray hit.
function makePattern() {
  let seed = 351;
  const height = new Float32Array(size * size);
  for (const [cells, amplitude] of [[4, 0.38], [12, 0.30], [24, 0.23], [48, 0.09]]) {
    const lattice = Float32Array.from({ length: cells * cells }, () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296 - 0.5;
    });
    for (let y = 0; y < size; y++) {
      const row = Math.floor(y * cells / size);
      const nextRow = (row + 1) % cells;
      const sy = y * cells / size - row;
      const fy = sy * sy * (3 - 2 * sy);
      for (let x = 0; x < size; x++) {
        const col = Math.floor(x * cells / size);
        const nextCol = (col + 1) % cells;
        const sx = x * cells / size - col;
        const fx = sx * sx * (3 - 2 * sx);
        const top = mix(lattice[row * cells + col], lattice[row * cells + nextCol], fx);
        const bottom = mix(lattice[nextRow * cells + col], lattice[nextRow * cells + nextCol], fx);
        height[y * size + x] += amplitude * mix(top, bottom, fy);
      }
    }
  }
  const pattern = new Float32Array(size * size * 3);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const index = (y * size + x) * 3;
      pattern[index] = height[y * size + x];
      pattern[index + 1] = (height[y * size + ((x + 1) & mask)] - height[y * size + ((x - 1) & mask)]) * 7;
      pattern[index + 2] = (height[((y + 1) & mask) * size + x] - height[((y - 1) & mask) * size + x]) * 7;
    }
  }
  return pattern;
}

const pattern = makePattern();

export function sampleSurface(detail, x, y, z, normal, color) {
  const [nx, ny, nz] = normal;
  const horizontal = Math.abs(ny) > Math.max(Math.abs(nx), Math.abs(nz));
  const side = !horizontal && Math.abs(nx) > Math.abs(nz);
  const u = (side ? z : x) * detail.frequency * size;
  const v = (horizontal ? z : y) * detail.frequency * size;
  const ix = Math.floor(u), iy = Math.floor(v), sx = u - ix, sy = v - iy;
  const a = ((iy & mask) * size + (ix & mask)) * 3;
  const b = ((iy & mask) * size + ((ix + 1) & mask)) * 3;
  const c = (((iy + 1) & mask) * size + (ix & mask)) * 3;
  const d = (((iy + 1) & mask) * size + ((ix + 1) & mask)) * 3;
  const value = mix(mix(pattern[a], pattern[b], sx), mix(pattern[c], pattern[d], sx), sy);
  const slopeU = mix(mix(pattern[a + 1], pattern[b + 1], sx), mix(pattern[c + 1], pattern[d + 1], sx), sy) * detail.relief;
  const slopeV = mix(mix(pattern[a + 2], pattern[b + 2], sx), mix(pattern[c + 2], pattern[d + 2], sx), sy) * detail.relief;
  const dx = side ? 0 : slopeU, dy = horizontal ? 0 : slopeV;
  const dz = side ? slopeU : horizontal ? slopeV : 0;
  const projection = 1 + nx * dx + ny * dy + nz * dz;
  const bx = nx * projection - dx, by = ny * projection - dy, bz = nz * projection - dz;
  const inverse = 1 / Math.sqrt(bx * bx + by * by + bz * bz);
  normal[0] = bx * inverse;
  normal[1] = by * inverse;
  normal[2] = bz * inverse;

  let tint = 1 + detail.variation * value;
  let roughness = detail.roughness + value * 0.13;
  if (detail.tile && horizontal) {
    const tx = x / detail.tile, tz = z / detail.tile;
    const seam = Math.min(Math.abs(tx - Math.round(tx)), Math.abs(tz - Math.round(tz)));
    const grout = Math.max(0, 1 - seam * detail.tile / 0.003);
    tint *= 1 - grout * 0.34;
    roughness += grout * 0.3;
  }
  color[0] *= tint;
  color[1] *= tint;
  color[2] *= tint;
  return roughness;
}

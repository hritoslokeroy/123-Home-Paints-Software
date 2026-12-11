export function coveredWalls(mask, walls) {
  if (!mask) return new Set();
  if (!walls) return new Set(mask.some(amount => amount > 0) ? [0] : []);
  const found = new Set();
  for (let index = 0; index < mask.length; index++) {
    if (mask[index]) found.add(walls[index]);
  }
  return found;
}

export function lassoWall(mask, walls, width, height, points, wall) {
  if (points.length < 3) return null;
  const edges = points.map((point, index) => [point, points[(index + 1) % points.length]])
    .filter(([a, b]) => a.y !== b.y);
  const rows = points.map(point => point.y);
  const top = Math.max(0, Math.ceil(Math.min(...rows) - 0.5));
  const bottom = Math.min(height, Math.ceil(Math.max(...rows) - 0.5));
  const counts = new Map();
  let labels, source = 0, largest = 0;

  for (let y = top; y < bottom; y++) {
    const center = y + 0.5;
    const crossings = [];
    for (const [a, b] of edges) {
      if ((a.y > center) !== (b.y > center)) crossings.push(a.x + (b.x - a.x) * (center - a.y) / (b.y - a.y));
    }
    crossings.sort((a, b) => a - b);
    for (let i = 0; i + 1 < crossings.length; i += 2) {
      const start = Math.max(0, Math.ceil(crossings[i] - 0.5));
      const end = Math.min(width, Math.ceil(crossings[i + 1] - 0.5));
      for (let x = start; x < end; x++) {
        const index = y * width + x;
        if (!mask[index]) continue;
        labels ??= walls?.slice() ?? new Uint32Array(mask.length);
        labels[index] = wall;
        if (walls) {
          const previous = walls[index];
          const count = (counts.get(previous) ?? 0) + 1;
          counts.set(previous, count);
          if (count > largest) { source = previous; largest = count; }
        }
      }
    }
  }
  return labels ? { walls: labels, source } : null;
}

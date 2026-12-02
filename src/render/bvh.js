const leafSize = 6;
const epsilon = 0.0002;
const binCount = 10;

function surfaceArea(bounds, at) {
  const x = bounds[at + 3] - bounds[at], y = bounds[at + 4] - bounds[at + 1], z = bounds[at + 5] - bounds[at + 2];
  return x * y + x * z + y * z;
}

function union(target, at, source, start) {
  for (let axis = 0; axis < 3; axis++) {
    target[at + axis] = Math.min(target[at + axis], source[start + axis]);
    target[at + 3 + axis] = Math.max(target[at + 3 + axis], source[start + 3 + axis]);
  }
}

export function buildBvh(positions, triangles) {
  const count = triangles.length / 3;
  const order = new Uint32Array(count);
  const edges = new Float32Array(count * 9);
  const triangleBounds = new Float32Array(count * 6);
  const centers = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    order[i] = i;
    const a = triangles[3 * i] * 3;
    const b = triangles[3 * i + 1] * 3;
    const c = triangles[3 * i + 2] * 3;
    for (let axis = 0; axis < 3; axis++) {
      const p = positions[a + axis], q = positions[b + axis], r = positions[c + axis];
      edges[9 * i + axis] = p;
      edges[9 * i + 3 + axis] = q - p;
      edges[9 * i + 6 + axis] = r - p;
      triangleBounds[6 * i + axis] = Math.min(p, q, r);
      triangleBounds[6 * i + 3 + axis] = Math.max(p, q, r);
      centers[3 * i + axis] = (p + q + r) / 3;
    }
  }

  const bounds = new Float32Array(Math.max(1, count * 2) * 6);
  // A leaf records its first triangle and size. A branch records its right child and split axis.
  const nodes = new Int32Array(Math.max(1, count * 2) * 3);
  let nodeCount = 0, maxDepth = 0;

  function selectMedian(start, end, middle, axis) {
    while (end - start > 1) {
      const pivot = centers[3 * order[(start + end) >> 1] + axis];
      let left = start, right = end - 1;
      while (left <= right) {
        while (centers[3 * order[left] + axis] < pivot) left++;
        while (centers[3 * order[right] + axis] > pivot) right--;
        if (left <= right) {
          const temporary = order[left];
          order[left++] = order[right];
          order[right--] = temporary;
        }
      }
      if (middle <= right) end = right + 1;
      else if (middle >= left) start = left;
      else return;
    }
  }

  function splitByArea(first, end, axis, smallest, span) {
    if (end - first < 30 || span < 0.0001) return first;
    const occupancy = new Int32Array(binCount);
    const extents = new Float32Array(binCount * 6);
    for (let i = 0; i < binCount; i++) extents.set([Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity], 6 * i);
    const factor = binCount / span;
    const binOf = triangle => Math.min(binCount - 1, Math.floor((centers[triangle * 3 + axis] - smallest) * factor));
    for (let i = first; i < end; i++) {
      const triangle = order[i], bin = binOf(triangle);
      occupancy[bin]++;
      union(extents, bin * 6, triangleBounds, triangle * 6);
    }
    const left = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
    const right = left.slice();
    const prefix = new Float64Array(binCount - 1);
    let leftSize = 0, rightSize = 0;
    for (let bin = 0; bin + 1 < binCount; bin++) {
      if (occupancy[bin]) union(left, 0, extents, bin * 6);
      leftSize += occupancy[bin];
      prefix[bin] = leftSize ? surfaceArea(left, 0) * leftSize : Infinity;
    }
    let cost = Infinity, split = 0;
    for (let bin = binCount - 1; bin > 0; bin--) {
      if (occupancy[bin]) union(right, 0, extents, bin * 6);
      rightSize += occupancy[bin];
      const candidate = prefix[bin - 1] + surfaceArea(right, 0) * rightSize;
      if (rightSize && candidate < cost) {
        cost = candidate;
        split = bin;
      }
    }
    if (!split) return first;
    let middle = first;
    for (let i = first; i < end; i++) {
      if (binOf(order[i]) >= split) continue;
      const temporary = order[i];
      order[i] = order[middle];
      order[middle++] = temporary;
    }
    return middle;
  }

  function makeNode(first, end, depth) {
    const id = nodeCount++;
    maxDepth = Math.max(maxDepth, depth);
    const minimum = [Infinity, Infinity, Infinity];
    const maximum = [-Infinity, -Infinity, -Infinity];
    const firstCenter = [Infinity, Infinity, Infinity];
    const lastCenter = [-Infinity, -Infinity, -Infinity];
    for (let i = first; i < end; i++) {
      const triangle = order[i];
      for (let axis = 0; axis < 3; axis++) {
        minimum[axis] = Math.min(minimum[axis], triangleBounds[triangle * 6 + axis]);
        maximum[axis] = Math.max(maximum[axis], triangleBounds[triangle * 6 + 3 + axis]);
        firstCenter[axis] = Math.min(firstCenter[axis], centers[triangle * 3 + axis]);
        lastCenter[axis] = Math.max(lastCenter[axis], centers[triangle * 3 + axis]);
      }
    }
    bounds.set(minimum, id * 6);
    bounds.set(maximum, id * 6 + 3);
    const size = end - first;
    if (size <= leafSize) {
      nodes[id * 3] = first;
      nodes[id * 3 + 1] = size;
      return id;
    }
    const span = lastCenter.map((value, axis) => value - firstCenter[axis]);
    const axis = span.indexOf(Math.max(...span));
    let middle = splitByArea(first, end, axis, firstCenter[axis], span[axis]);
    if (middle - first < size / 12 || end - middle < size / 12) {
      middle = (first + end) >> 1;
      selectMedian(first, end, middle, axis);
    }
    makeNode(first, middle, depth + 1);
    nodes[id * 3] = makeNode(middle, end, depth + 1);
    nodes[id * 3 + 2] = axis;
    return id;
  }
  if (count) makeNode(0, count, 0);
  const stack = new Int32Array(maxDepth + 2);

  function hit(ox, oy, oz, dx, dy, dz, limit, output = null) {
    if (!nodeCount) return false;
    const ix = 1 / (dx || 1e-30), iy = 1 / (dy || 1e-30), iz = 1 / (dz || 1e-30);
    const xs = dx < 0 ? 3 : 0, ys = dy < 0 ? 3 : 0, zs = dz < 0 ? 3 : 0;
    let found = false, top = 1;
    stack[0] = 0;
    while (top) {
      const node = stack[--top];
      const at = node * 6, record = node * 3;
      const ax = (bounds[at + xs] - ox) * ix, bx = (bounds[at + 3 - xs] - ox) * ix;
      const ay = (bounds[at + 1 + ys] - oy) * iy, by = (bounds[at + 4 - ys] - oy) * iy;
      const az = (bounds[at + 2 + zs] - oz) * iz, bz = (bounds[at + 5 - zs] - oz) * iz;
      if (Math.max(epsilon, ax, ay, az) > Math.min(limit, bx, by, bz)) continue;
      const size = nodes[record + 1];
      if (!size) {
        const axis = nodes[record + 2];
        const forward = (axis === 0 ? dx : axis === 1 ? dy : dz) >= 0;
        stack[top++] = forward ? nodes[record] : node + 1;
        stack[top++] = forward ? node + 1 : nodes[record];
        continue;
      }
      const first = nodes[record];
      for (let i = first; i < first + size; i++) {
        const triangle = order[i];
        const t = triangle * 9;
        const e1x = edges[t + 3], e1y = edges[t + 4], e1z = edges[t + 5];
        const e2x = edges[t + 6], e2y = edges[t + 7], e2z = edges[t + 8];
        const px = dy * e2z - dz * e2y, py = dz * e2x - dx * e2z, pz = dx * e2y - dy * e2x;
        const determinant = e1x * px + e1y * py + e1z * pz;
        if (Math.abs(determinant) < 1e-10) continue;
        const inverse = 1 / determinant;
        const sx = ox - edges[t], sy = oy - edges[t + 1], sz = oz - edges[t + 2];
        const u = (sx * px + sy * py + sz * pz) * inverse;
        if (u < 0 || u > 1) continue;
        const qx = sy * e1z - sz * e1y, qy = sz * e1x - sx * e1z, qz = sx * e1y - sy * e1x;
        const v = (dx * qx + dy * qy + dz * qz) * inverse;
        if (v < 0 || u + v > 1) continue;
        const distance = (e2x * qx + e2y * qy + e2z * qz) * inverse;
        if (distance <= epsilon || distance >= limit) continue;
        if (!output) return true;
        output.triangle = triangle;
        output.u = u;
        output.v = v;
        output.distance = limit = distance;
        found = true;
      }
    }
    return found;
  }
  return { hit };
}

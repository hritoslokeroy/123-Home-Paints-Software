import { MathUtils, Vector3 } from 'three';

const up = new Vector3(0, 1, 0);
export const perspectiveDirection = new Vector3(7.9, 4.75, 9.15).normalize();

export function perspectiveFitDistance(room, direction, fov, aspect) {
  const right = new Vector3().crossVectors(up, direction).normalize();
  const vertical = new Vector3().crossVectors(direction, right);
  const halfFov = Math.tan(MathUtils.degToRad(fov / 2)) * 0.88;
  const targetHeight = room.height * 0.00041;
  const halfWidth = room.width / 2000 + 0.12;
  const halfDepth = room.depth / 2000 + 0.12;
  const corner = new Vector3();
  let distance = 0;
  for (const x of [-halfWidth, halfWidth]) {
    for (const y of [-0.15, room.height / 1000]) {
      for (const z of [-halfDepth, halfDepth]) {
        corner.set(x, y - targetHeight, z);
        const horizontal = Math.abs(corner.dot(right)) / (halfFov * aspect);
        const height = Math.abs(corner.dot(vertical)) / halfFov;
        distance = Math.max(distance, corner.dot(direction) + Math.max(horizontal, height));
      }
    }
  }
  return distance;
}

export function wallIsVisible({ axis, boundary, side }, eye, plan = false) {
  return plan || (eye[axis] - boundary) * side <= 0;
}

// The point on the axis closest to the pointer ray, measured from the gizmo origin.
export function axisProjection(ray, origin, direction) {
  const alignment = ray.direction.dot(direction);
  const denominator = 1 - alignment ** 2;
  if (denominator < 0.008) return null;
  const offset = ray.origin.clone().sub(origin);
  return (offset.dot(direction) - alignment * offset.dot(ray.direction)) / denominator;
}

export function dragCoordinate(meters, axis, room, snap) {
  const step = snap ? 50 : 1;
  const position = Math.round(meters * 1000 / step) * step;
  if (axis === 'y') return MathUtils.clamp(position, 0, room.height);
  const half = (axis === 'x' ? room.width : room.depth) / 2;
  return MathUtils.clamp(position, -half, half);
}

export function normalizeRotation(degrees) {
  return MathUtils.euclideanModulo(Math.round(degrees), 360);
}

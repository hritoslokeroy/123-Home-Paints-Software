import { Euler, MathUtils, Quaternion, Vector3 } from 'three';

const up = new Vector3(0, 1, 0);
export const perspectiveDirection = new Vector3(7.9, 4.75, 9.15).normalize();

export function perspectiveFitDistance(room, direction, fov, aspect) {
  const right = new Vector3().crossVectors(up, direction).normalize();
  const vertical = new Vector3().crossVectors(direction, right);
  const halfFov = Math.tan(MathUtils.degToRad(fov / 2)) * 0.88;
  const targetHeight = room.height * 0.00041;
  const thickness = (room.structure?.wallThickness ?? 120) / 1000;
  const halfWidth = room.width / 2000 + thickness;
  const halfDepth = room.depth / 2000 + thickness;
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

export function insideRoom(room, eye) {
  return Math.abs(eye.x) < room.width / 2000 && Math.abs(eye.z) < room.depth / 2000
    && eye.y >= 0 && eye.y < room.height / 1000;
}

export function wallIsVisible({ axis, boundary, side, angle = 0, pivot = 0 }, eye, plan = false) {
  if (plan) return true;
  if (!angle) return (eye[axis] - boundary) * side <= 0;
  const yaw = MathUtils.degToRad(angle);
  const x = eye.x - (axis === 'x' ? boundary : pivot), z = eye.z - (axis === 'z' ? boundary : pivot);
  return (axis === 'x' ? x * Math.cos(yaw) - z * Math.sin(yaw) : x * Math.sin(yaw) + z * Math.cos(yaw)) * side <= 0;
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
  const position = snapMillimeters(meters * 1000, snap);
  if (axis === 'y') return MathUtils.clamp(position, 0, room.height);
  const half = (axis === 'x' ? room.width : room.depth) / 2;
  return MathUtils.clamp(position, -half, half);
}

export function snapMillimeters(value, mode, step = 50) {
  const nearest = Math.round(value / step) * step;
  if (mode === 'hard' || mode === true) return nearest;
  if (mode === 'soft' && Math.abs(value - nearest) <= step * 0.16) return nearest;
  return Math.round(value);
}

export function scaledMillimeters(size, delta, min, max, snap, step = 50) {
  return MathUtils.clamp(snapMillimeters(size + delta, snap, step), min, max);
}

export function normalizeRotation(degrees) {
  return MathUtils.euclideanModulo(Math.round(degrees), 360);
}

export function modelEuler(item) {
  return new Euler(
    MathUtils.degToRad(item.rotationX ?? 0),
    MathUtils.degToRad(item.rotation),
    MathUtils.degToRad(item.rotationZ ?? 0),
    'YXZ',
  );
}

export function rotateOnAxis(initial, axis, from, to, previous) {
  const cross = new Vector3().crossVectors(from, to);
  const angle = Math.atan2(axis.dot(cross), from.dot(to));
  const turned = new Quaternion().setFromAxisAngle(axis, angle).multiply(initial);
  const euler = new Euler().setFromQuaternion(turned, 'YXZ');
  if (previous) {
    // Both Euler solutions describe the same pose. Prefer the one closest to the last drag step.
    const alternate = new Euler(Math.PI - euler.x, euler.y + Math.PI, euler.z + Math.PI, 'YXZ');
    const distance = pose => ['x', 'y', 'z'].reduce((total, axis) => total
      + Math.abs(MathUtils.euclideanModulo(pose[axis] - previous[axis] + Math.PI, 2 * Math.PI) - Math.PI), 0);
    if (distance(alternate) < distance(euler)) euler.copy(alternate);
  }
  const degrees = radians => normalizeRotation(MathUtils.radToDeg(radians));
  return { rotationX: degrees(euler.x), rotation: degrees(euler.y), rotationZ: degrees(euler.z) };
}

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PerspectiveCamera, Ray, Vector3 } from 'three';
import { defaultRoom } from '../src/design.js';
import { axisProjection, dragCoordinate, normalizeRotation, perspectiveDirection, perspectiveFitDistance, wallIsVisible } from '../src/viewport-math.js';

test('a perspective fit keeps all room corners in the frame at narrow and wide aspect ratios', () => {
  const room = { width: 12000, height: 4200, depth: 3100 };
  const target = new Vector3(0, room.height * 0.00041, 0);
  for (const aspect of [0.7, 1.2, 2.5]) {
    const camera = new PerspectiveCamera(46, aspect, 0.05, 100);
    const distance = perspectiveFitDistance(room, perspectiveDirection, camera.fov, aspect);
    camera.position.copy(target).addScaledVector(perspectiveDirection, distance);
    camera.lookAt(target);
    camera.updateMatrixWorld();
    for (const x of [-6.12, 6.12]) {
      for (const y of [-0.15, 4.2]) {
        for (const z of [-1.67, 1.67]) {
          const point = new Vector3(x, y, z).project(camera);
          assert.ok(Math.abs(point.x) < 0.89 && Math.abs(point.y) < 0.89);
        }
      }
    }
  }
});

test('walls cut away on the camera side and return when viewing from inside or in plan', () => {
  const walls = [
    { axis: 'x', boundary: -2.6, side: -1 },
    { axis: 'x', boundary: 2.6, side: 1 },
    { axis: 'z', boundary: -2.05, side: -1 },
    { axis: 'z', boundary: 2.05, side: 1 },
  ];
  const visibility = (eye, plan) => walls.map(wall => wallIsVisible(wall, eye, plan));
  assert.deepEqual(visibility(new Vector3(8, 5, 9)), [true, false, true, false]);
  assert.deepEqual(visibility(new Vector3(-8, 5, -9)), [false, true, false, true]);
  assert.deepEqual(visibility(new Vector3(0, 4, 10)), [true, true, true, false]);
  assert.deepEqual(visibility(new Vector3(1, 2, 1)), [true, true, true, true]);
  assert.deepEqual(visibility(new Vector3(-8, 5, -9), true), [true, true, true, true]);
});

test('a pointer ray measures movement along the chosen axis and handles parallel rays', () => {
  const eye = new Vector3(5, 4, 8);
  const center = new Vector3(-1, 0.8, 0.3);
  for (const direction of [new Vector3(1, 0, 0), new Vector3(0, 1, 0), new Vector3(0, 0, 1)]) {
    const hit = center.clone().addScaledVector(direction, 0.65);
    const ray = new Ray(eye, hit.sub(eye).normalize());
    assert.ok(Math.abs(axisProjection(ray, center, direction) - 0.65) < 1e-9);
    assert.equal(axisProjection(new Ray(eye, direction), center, direction), null);
  }
});

test('movement snaps by axis and quick rotation wraps at 360 degrees', () => {
  assert.equal(dragCoordinate(0.271, 'y', defaultRoom, true), 250);
  assert.equal(dragCoordinate(0.271, 'y', defaultRoom, false), 271);
  assert.equal(dragCoordinate(-1, 'y', defaultRoom, true), 0);
  assert.equal(dragCoordinate(-4, 'x', defaultRoom, true), -2600);
  assert.equal(dragCoordinate(4, 'z', defaultRoom, true), 2050);
  assert.equal(normalizeRotation(350 + 45), 35);
  assert.equal(normalizeRotation(-15), 345);
});

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BoxGeometry, Group, LineBasicMaterial, Mesh, MeshBasicMaterial, PerspectiveCamera, Quaternion, Ray, Raycaster, Vector3 } from 'three';
import { defaultRoom } from '../src/design.js';
import { addMeshEdges, addModelEdges } from '../src/viewport-edges.js';
import { axisProjection, dragCoordinate, modelEuler, normalizeRotation, perspectiveDirection, perspectiveFitDistance, rotateOnAxis, wallIsVisible } from '../src/viewport-math.js';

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

test('each world rotation axis can turn a model through more than half a revolution', () => {
  const original = new Quaternion().setFromEuler(modelEuler({ rotation: 34, rotationX: 75, rotationZ: 19 }));
  const angle = 3.77;
  const axes = [new Vector3(1, 0, 0), new Vector3(0, 1, 0), new Vector3(0, 0, 1)];
  for (let i = 0; i < axes.length; i++) {
    const axis = axes[i], from = axes[(i + 1) % axes.length];
    const to = from.clone().applyAxisAngle(axis, angle);
    const options = rotateOnAxis(original, axis, from, to);
    const actual = new Quaternion().setFromEuler(modelEuler(options));
    const expected = new Quaternion().setFromAxisAngle(axis, angle).multiply(original);
    assert.ok(actual.angleTo(expected) < 0.025);
  }
});

test('continuous X rotation keeps tracking the angle past 90 degrees', () => {
  const axis = new Vector3(1, 0, 0), from = new Vector3(0, 0, 1);
  let previous = modelEuler({ rotationX: 85, rotation: 0 });
  for (const angle of [88, 94, 103, 130, 178, 200]) {
    const turn = from.clone().applyAxisAngle(axis, angle * Math.PI / 180);
    const rotation = rotateOnAxis(new Quaternion(), axis, from, turn, previous);
    assert.equal(rotation.rotationX, angle);
    assert.equal(rotation.rotation, 0);
    assert.equal(rotation.rotationZ, 0);
    previous = modelEuler(rotation);
  }
});
test('wireframe overlays follow their cabinet part and do not take pointer hits', () => {
  const model = new Group();
  const part = new Group();
  const geometry = new BoxGeometry();
  const material = new MeshBasicMaterial();
  const lines = new LineBasicMaterial();
  const mesh = new Mesh(geometry, material);
  part.position.x = 1;
  mesh.position.x = 0.3;
  part.add(mesh);
  model.add(part);
  const [overlay] = addModelEdges(model, lines);
  try {
    assert.equal(overlay.parent, part);
    assert.equal(overlay.geometry.getAttribute('position').count, 24);
    model.updateMatrixWorld(true);
    const ray = new Raycaster(new Vector3(1.3, 0, 2), new Vector3(0, 0, -1));
    const hits = ray.intersectObject(model, true);
    assert.ok(hits.length > 0 && hits.every(hit => hit.object === mesh));
    assert.equal(ray.intersectObject(overlay).length, 0);
  } finally {
    overlay.geometry.dispose();
    geometry.dispose();
    material.dispose();
    lines.dispose();
  }
});

test('room selection edges follow a stretched mesh without intercepting clicks', () => {
  const mesh = new Mesh(new BoxGeometry(), new MeshBasicMaterial());
  const edges = addMeshEdges(mesh, new LineBasicMaterial({ color: '#f47d29' }));
  try {
    mesh.position.set(1, 2, 3);
    mesh.scale.set(3, 1, 0.1);
    mesh.updateMatrixWorld(true);
    assert.deepEqual(edges.getWorldPosition(new Vector3()).toArray(), [1, 2, 3]);
    assert.deepEqual(edges.getWorldScale(new Vector3()).toArray(), [3, 1, 0.1]);
    const ray = new Raycaster(new Vector3(1, 2, 8), new Vector3(0, 0, -1));
    assert.equal(ray.intersectObject(edges).length, 0);
    assert.ok(ray.intersectObject(mesh).length > 0);
  } finally {
    for (const object of [edges, mesh]) {
      object.geometry.dispose();
      object.material.dispose();
    }
  }
});

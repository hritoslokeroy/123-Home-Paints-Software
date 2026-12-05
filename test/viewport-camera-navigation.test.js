import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PerspectiveCamera, Vector3 } from 'three';
import { bindCameraNavigation } from '../src/viewport-camera-navigation.js';

function viewport() {
  let time = 0;
  const window = new EventTarget();
  window.performance = { now: () => time };
  const document = Object.assign(new EventTarget(), { defaultView: window });
  const camera = new PerspectiveCamera();
  const target = new Vector3(0, 1, 0);
  camera.position.set(2, 5, 6);
  camera.lookAt(target);
  const controls = { domElement: { ownerDocument: document }, object: camera, target, enabled: true };
  const view = { active: true };
  const navigation = bindCameraNavigation(controls, () => view.active, () => {});
  return {
    camera, target, document, window, view, navigation,
    key(type, key, modifiers) {
      const event = Object.assign(new Event(type, { cancelable: true }), { key, ...modifiers });
      window.dispatchEvent(event);
      return event;
    },
    frame(milliseconds) {
      time += milliseconds;
      return navigation.update(time);
    },
  };
}

test('holding camera keys translates along its heading, then stops on release', () => {
  const { camera, target, key, frame, navigation } = viewport();
  try {
    const initialOffset = camera.position.clone().sub(target);
    const forward = initialOffset.clone().setY(0).negate().normalize();
    const right = forward.clone().cross(new Vector3(0, 1, 0));
    const up = new Vector3(0, 1, 0);
    for (const [letter, direction] of [['w', forward], ['s', forward.clone().negate()], ['a', right.clone().negate()],
      ['d', right], ['q', up], ['e', up.clone().negate()]]) {
      const start = camera.position.clone();
      assert.equal(key('keydown', letter).defaultPrevented, true);
      assert.ok(camera.position.clone().sub(start).dot(direction) > 0);
      assert.equal(frame(40), true);
      assert.equal(frame(60), true);
      const end = camera.position.clone();
      assert.ok(end.clone().sub(start).distanceTo(direction.clone().multiplyScalar(0.28)) < 1e-8);
      assert.ok(end.clone().sub(target).distanceTo(initialOffset) < 1e-8);
      key('keyup', letter);
      assert.equal(frame(100), false);
      assert.ok(camera.position.equals(end));
    }
  } finally {
    navigation.dispose();
  }
});

test('diagonal travel has the same speed and focus loss clears held keys', () => {
  const { camera, key, frame, window, document, view, navigation } = viewport();
  try {
    key('keydown', 'w');
    key('keydown', 'd');
    const start = camera.position.clone();
    assert.equal(frame(100), true);
    assert.ok(Math.abs(camera.position.distanceTo(start) - 0.24) < 1e-8);

    window.dispatchEvent(new Event('blur'));
    const afterBlur = camera.position.clone();
    key('keydown', 'w', { repeat: true });
    assert.equal(frame(100), false);
    assert.ok(camera.position.equals(afterBlur));
    assert.equal(key('keydown', 's', { ctrlKey: true }).defaultPrevented, false);
    document.activeElement = { closest: () => ({}) };
    assert.equal(key('keydown', 'e').defaultPrevented, false);
    document.activeElement = null;
    view.active = false;
    assert.equal(key('keydown', 'a').defaultPrevented, false);
    assert.ok(camera.position.equals(afterBlur));
  } finally {
    navigation.dispose();
  }
});

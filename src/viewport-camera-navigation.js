import { Vector3 } from 'three';

const movementKeys = new Set(['w', 'a', 's', 'd', 'q', 'e']);
const speed = 2.4;
const editingControl = 'input, select, textarea, dialog, [contenteditable]:not([contenteditable="false"])';

export function bindCameraNavigation(controls, isActive, invalidate) {
  const document = controls.domElement.ownerDocument;
  const window = document.defaultView;
  const held = new Set();
  const right = new Vector3(), offset = new Vector3();
  let lastFrame;

  function canMove() {
    return isActive() && controls.enabled && controls.object.isPerspectiveCamera && !document.hidden
      && !document.activeElement?.closest(editingControl);
  }

  function move(distance) {
    const lateral = Number(held.has('d')) - Number(held.has('a'));
    const forward = Number(held.has('w')) - Number(held.has('s'));
    const vertical = Number(held.has('q')) - Number(held.has('e'));
    if (!lateral && !forward && !vertical) return false;

    const camera = controls.object;
    right.set(1, 0, 0).applyQuaternion(camera.quaternion).setY(0).normalize();
    offset.set(right.x * lateral + right.z * forward, vertical, right.z * lateral - right.x * forward);
    offset.normalize().multiplyScalar(distance);
    camera.position.add(offset);
    controls.target.add(offset);
    return true;
  }

  function stop() {
    held.clear();
    lastFrame = undefined;
  }

  function keydown(event) {
    if (event.ctrlKey || event.metaKey || event.altKey) {
      stop();
      return;
    }
    const key = event.key.toLowerCase();
    if (!movementKeys.has(key) || event.isComposing || event.defaultPrevented || !canMove()) return;
    event.preventDefault();
    if (event.repeat || held.has(key)) return;
    const first = held.size === 0;
    held.add(key);
    if (first) {
      // A quick tap moves the camera even when the key is released before the next frame.
      move(speed / 60);
      lastFrame = window.performance.now();
    }
    invalidate();
  }

  function keyup(event) {
    if (!held.delete(event.key.toLowerCase())) return;
    if (held.size) invalidate();
    else lastFrame = undefined;
  }

  function focusin(event) {
    if (event.target.closest?.(editingControl)) stop();
  }

  window.addEventListener('keydown', keydown);
  window.addEventListener('keyup', keyup);
  window.addEventListener('blur', stop);
  document.addEventListener('visibilitychange', stop);
  document.addEventListener('focusin', focusin);

  return {
    update(time) {
      if (!held.size) return false;
      if (!canMove()) {
        stop();
        return false;
      }
      const elapsed = Math.min(100, Math.max(0, time - (lastFrame ?? time)));
      lastFrame = time;
      if (move(speed * elapsed / 1000)) return true;
      lastFrame = undefined;
      return false;
    },
    stop,
    dispose() {
      stop();
      window.removeEventListener('keydown', keydown);
      window.removeEventListener('keyup', keyup);
      window.removeEventListener('blur', stop);
      document.removeEventListener('visibilitychange', stop);
      document.removeEventListener('focusin', focusin);
    },
  };
}

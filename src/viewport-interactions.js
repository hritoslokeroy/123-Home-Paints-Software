import * as T from 'three';
import { axisProjection, dragCoordinate, normalizeRotation } from './viewport-math.js';

const up = new T.Vector3(0, 1, 0);
const itemTools = ['select', 'move', 'rotate'];

export function bindViewportInteractions(viewport, props) {
  const { renderer, controls, items, selection, gizmos, invalidate } = viewport;
  const canvas = renderer.domElement;
  const raycaster = new T.Raycaster();
  const coords = new T.Vector2();
  let press;
  let drag;

  function cast(event) {
    const rect = canvas.getBoundingClientRect();
    coords.set((event.clientX - rect.left) / rect.width * 2 - 1, -(event.clientY - rect.top) / rect.height * 2 + 1);
    viewport.camera.updateMatrixWorld();
    raycaster.setFromCamera(coords, viewport.camera);
  }

  function modelAtPointer() {
    const hit = raycaster.intersectObject(items, true)[0];
    if (!hit) return null;
    const walls = viewport.walls.filter(wall => wall.visible);
    const wallHit = raycaster.intersectObjects(walls, true)[0];
    if (wallHit && wallHit.distance < hit.distance) return null;
    let model = hit.object;
    while (model && !model.userData.itemId) model = model.parent;
    return model;
  }

  function planePoint(plane) {
    return raycaster.ray.intersectPlane(plane, new T.Vector3());
  }

  function angleAtPointer(plane, center) {
    const point = planePoint(plane);
    return point && Math.atan2(point.x - center.x, point.z - center.z);
  }

  function start(event) {
    if (event.button !== 0 || !event.isPrimary || press) return;
    canvas.focus({ preventScroll: true });
    const { tool, selected, onSelect } = props.current;
    if (!itemTools.includes(tool)) return;
    cast(event);
    viewport.layoutGizmos();
    gizmos.root.updateMatrixWorld(true);
    const handle = gizmos.selectHandle(raycaster);
    const target = handle ? viewport.selectedModel : modelAtPointer();
    press = { id: event.pointerId, x: event.clientX, y: event.clientY, target };
    if (!target || tool === 'select' || (tool === 'rotate' && !handle)) return;
    const initial = target.position.clone();
    const initialYaw = target.rotation.y;
    const center = gizmos.root.position.clone();
    const plane = new T.Plane(up, -(tool === 'rotate' ? center.y : initial.y));
    const anchor = tool === 'rotate' ? angleAtPointer(plane, center)
      : handle ? axisProjection(raycaster.ray, center, handle.direction) : planePoint(plane);
    if (anchor === null) return;
    drag = { target, initial, initialYaw, center, plane, anchor, tool, handle, changes: null };
    controls.enabled = false;
    if (target.userData.itemId !== selected) onSelect(target.userData.itemId);
  }

  function redraw(target) {
    if (viewport.selectedModel === target) {
      selection.position.copy(target.position);
      selection.rotation.y = target.rotation.y;
    }
    renderer.shadowMap.needsUpdate = true;
    invalidate();
  }

  function move(event) {
    if (event.pointerId !== press?.id || !drag) return;
    if (!drag.changes && Math.hypot(event.clientX - press.x, event.clientY - press.y) < 4) return;
    cast(event);
    const { target, initial, initialYaw, center, plane, anchor, tool, handle } = drag;
    const { project: { room }, snap } = props.current;
    if (tool === 'rotate') {
      const angle = angleAtPointer(plane, center);
      if (angle === null) return;
      const delta = T.MathUtils.radToDeg(angle - anchor);
      const step = snap ? 15 : 1;
      const rotation = normalizeRotation(T.MathUtils.radToDeg(initialYaw) + Math.round(delta / step) * step);
      target.rotation.y = T.MathUtils.degToRad(rotation);
      drag.changes = { rotation };
    } else if (handle) {
      const amount = axisProjection(raycaster.ray, center, handle.direction);
      if (amount === null) return;
      const value = dragCoordinate(initial[handle.axis] + amount - anchor, handle.axis, room, snap);
      target.position[handle.axis] = value / 1000;
      drag.changes = { [handle.field]: value };
    } else {
      const point = planePoint(plane);
      if (!point) return;
      const x = dragCoordinate(initial.x + point.x - anchor.x, 'x', room, snap);
      const z = dragCoordinate(initial.z + point.z - anchor.z, 'z', room, snap);
      target.position.set(x / 1000, initial.y, z / 1000);
      drag.changes = { x, z };
    }
    redraw(target);
  }

  function end(event) {
    if (event.pointerId !== press?.id) return;
    const { target, x, y } = press;
    const changes = drag?.changes;
    const id = target?.userData.itemId;
    press = drag = null;
    controls.enabled = true;
    if (changes) props.current.onTransform(id, changes);
    else if (Math.hypot(event.clientX - x, event.clientY - y) < 5) props.current.onSelect(id ?? null);
  }

  function cancel() {
    if (drag) {
      drag.target.position.copy(drag.initial);
      drag.target.rotation.y = drag.initialYaw;
      redraw(drag.target);
    }
    press = drag = null;
    controls.enabled = true;
  }

  function cancelPointer(event) {
    if (event.pointerId === press?.id) cancel();
  }

  const listeners = {
    pointerdown: start, pointermove: move, pointerup: end,
    pointercancel: cancelPointer, lostpointercapture: cancelPointer,
  };
  for (const [event, listener] of Object.entries(listeners)) canvas.addEventListener(event, listener);
  return {
    cancel,
    cancelIfSelectionChanged(id) {
      if (drag && drag.target.userData.itemId !== id) cancel();
    },
    dispose() {
      for (const [event, listener] of Object.entries(listeners)) canvas.removeEventListener(event, listener);
    },
  };
}

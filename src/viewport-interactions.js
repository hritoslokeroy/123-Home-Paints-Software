import * as T from 'three';
import { partOffsetLimit } from './cabinet-parts.js';
import { axisProjection, dragCoordinate, modelEuler, rotateOnAxis } from './viewport-math.js';

const up = new T.Vector3(0, 1, 0);
const itemTools = ['select', 'move', 'rotate'];

function snapPartDelta(meters, snap) {
  const step = snap ? 0.01 : 0.001;
  return Math.round(meters / step) * step;
}

function placePart(target, worldPosition) {
  const origin = target.userData.partOrigin;
  const offset = target.parent.worldToLocal(worldPosition).sub(origin);
  const millimeters = value => T.MathUtils.clamp(Math.round(value * 1000), -partOffsetLimit, partOffsetLimit);
  const x = millimeters(offset.x), y = millimeters(offset.y), z = millimeters(offset.z);
  target.position.set(origin.x + x / 1000, origin.y + y / 1000, origin.z + z / 1000);
  return { x, y, z };
}

export function bindViewportInteractions(viewport, props) {
  const { renderer, controls, items, gizmos, invalidate } = viewport;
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
    if (props.current.roomSetup) return null;
    const hit = raycaster.intersectObject(items, true)[0];
    if (!hit) return null;
    const walls = [...viewport.walls.filter(wall => wall.visible), ...viewport.partitions, ...viewport.pillars];
    const wallHit = raycaster.intersectObjects(walls, true)[0];
    if (wallHit && wallHit.distance < hit.distance) return null;
    let model = hit.object;
    while (model && !model.userData.itemId) model = model.parent;
    const { partMode, selected } = props.current;
    if (partMode && model?.userData.itemId === selected) return model;
    while (model?.userData.partId) model = model.parent;
    return model;
  }

  function planePoint(plane) {
    return raycaster.ray.intersectPlane(plane, new T.Vector3());
  }

  function ringDirection(plane, center) {
    const point = planePoint(plane);
    return point && point.sub(center).normalize();
  }

  function start(event) {
    if (event.button !== 0 || !event.isPrimary || press) return;
    canvas.focus({ preventScroll: true });
    const { tool, selected, selectedPart, partMode, onSelect } = props.current;
    if (!itemTools.includes(tool)) return;
    cast(event);
    viewport.layoutGizmos();
    gizmos.root.updateMatrixWorld(true);
    const handle = gizmos.selectHandle(raycaster);
    const target = handle ? viewport.selectedModel : modelAtPointer();
    press = { id: event.pointerId, x: event.clientX, y: event.clientY, target };
    if (!target || tool === 'select' || (tool === 'rotate' && !handle)) return;
    const { itemId, partId = null } = target.userData;
    if (partMode && itemId === selected && !partId) return;
    const initial = target.position.clone();
    const initialWorld = target.getWorldPosition(new T.Vector3());
    const initialOrientation = target.quaternion.clone();
    const center = gizmos.root.position.clone();
    const plane = tool === 'rotate' ? new T.Plane().setFromNormalAndCoplanarPoint(handle.direction, center)
      : new T.Plane(up, -initialWorld.y);
    const anchor = tool === 'rotate' ? ringDirection(plane, center)
      : handle ? axisProjection(raycaster.ray, center, handle.direction) : planePoint(plane);
    if (anchor === null) return;
    drag = { target, initial, initialWorld, initialOrientation, center, plane, anchor, tool, handle, changes: null };
    controls.enabled = false;
    if (itemId !== selected || partId !== selectedPart) onSelect(itemId, partId);
  }

  function redraw(target) {
    if (viewport.selectedModel === target) viewport.syncSelection(target);
    renderer.shadowMap.needsUpdate = true;
    invalidate();
  }

  function move(event) {
    if (event.pointerId !== press?.id || !drag) return;
    if (!drag.changes && Math.hypot(event.clientX - press.x, event.clientY - press.y) < 4) return;
    cast(event);
    const { target, initial, initialWorld, initialOrientation, center, plane, anchor, tool, handle } = drag;
    const { project: { room }, snap } = props.current;
    if (tool === 'rotate') {
      const direction = ringDirection(plane, center);
      if (!direction || direction.lengthSq() === 0) return;
      drag.changes = rotateOnAxis(initialOrientation, handle.direction, anchor, direction, target.rotation);
      target.rotation.copy(modelEuler(drag.changes));
    } else if (target.userData.partId) {
      const position = initialWorld.clone();
      if (handle) {
        const amount = axisProjection(raycaster.ray, center, handle.direction);
        if (amount === null) return;
        position.addScaledVector(handle.direction, snapPartDelta(amount - anchor, snap));
      } else {
        const point = planePoint(plane);
        if (!point) return;
        position.x += snapPartDelta(point.x - anchor.x, snap);
        position.z += snapPartDelta(point.z - anchor.z, snap);
      }
      drag.changes = placePart(target, position);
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
    const { itemId = null, partId = null } = target?.userData ?? {};
    press = drag = null;
    controls.enabled = true;
    if (changes && partId) props.current.onPartTransform(itemId, partId, changes);
    else if (changes) props.current.onTransform(itemId, changes);
    else if (Math.hypot(event.clientX - x, event.clientY - y) < 5) props.current.onSelect(itemId, partId);
  }

  function cancel() {
    if (drag) {
      drag.target.position.copy(drag.initial);
      drag.target.quaternion.copy(drag.initialOrientation);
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
    cancelIfSelectionChanged(id, partId, partMode) {
      if (!drag) return;
      const { itemId, partId: draggedPart = null } = drag.target.userData;
      if (itemId !== id || draggedPart !== partId || (partMode && !partId)) cancel();
    },
    dispose() {
      for (const [event, listener] of Object.entries(listeners)) canvas.removeEventListener(event, listener);
    },
  };
}

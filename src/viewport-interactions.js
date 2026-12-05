import * as T from 'three';
import { partOffsetLimit } from './cabinet-parts.js';
import { axisProjection, dragCoordinate, modelEuler, normalizeRotation, rotateOnAxis } from './viewport-math.js';
import { pickRoomElement } from './viewport-room-interactions.js';

const up = new T.Vector3(0, 1, 0);
export const cabinetActionTools = ['place-adjacent', 'finish-brush', 'handle-brush'];

export function nextTransformTool(tool, moveTool = 'move') {
  if (tool === 'select') return moveTool;
  if (tool === moveTool) return 'rotate';
  return 'select';
}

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

export function bindViewportInteractions(viewport, props, roomInteractions) {
  const { renderer, controls, items, shell, gizmos, invalidate } = viewport;
  const canvas = renderer.domElement;
  const raycaster = new T.Raycaster();
  const coords = new T.Vector2();
  const surfaces = [items, shell];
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
    let model = hit.object;
    while (model && !model.userData.itemId) model = model.parent;
    const frontId = model?.userData.frontId;
    const { partMode, selected } = props.current;
    if (partMode && model?.userData.itemId === selected) return { model, frontId, distance: hit.distance };
    while (model?.userData.partId) model = model.parent;
    return { model, frontId, distance: hit.distance };
  }

  function cabinetHit() {
    const model = modelAtPointer();
    if (!model) return null;
    const room = props.current.onRoomSelect ? pickRoomElement(viewport, raycaster, props.current.roomSelection) : null;
    return room && room.distance < model.distance ? null : { id: model.model?.userData.itemId, frontId: model.frontId };
  }

  function brushPreview(event, tool) {
    let appearance;
    if (tool === 'finish-brush') {
      const hit = raycaster.intersectObjects(surfaces, true).find(({ object }) => {
        if (!object.isMesh) return false;
        for (let part = object; part; part = part.parent) if (!part.visible) return false;
        return true;
      });
      const material = hit && (Array.isArray(hit.object.material) ? hit.object.material[hit.face?.materialIndex] : hit.object.material);
      if (material) appearance = material.userData.finishId ?? material.userData.previewColor
        ?? (material.color && `#${material.color.getHexString()}`);
    }
    props.current.onBrushHover(event, appearance);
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
    const { tool, selected, selectedPart, partMode, roomSelection } = props.current;
    cast(event);
    if (cabinetActionTools.includes(tool)) {
      if (tool !== 'place-adjacent') brushPreview(event, tool);
      press = { id: event.pointerId, x: event.clientX, y: event.clientY, mode: tool, cabinet: cabinetHit() };
      return;
    }
    viewport.layoutGizmos();
    gizmos.root.updateMatrixWorld(true);
    const handle = gizmos.selectHandle(raycaster);
    if (handle && viewport.rotatingRoom && roomInteractions.beginRotation(event, viewport.rotatingRoom, gizmos.root.position.clone())) return;
    const modelHit = handle ? null : modelAtPointer();
    const roomHit = handle || !props.current.onRoomSelect ? null : pickRoomElement(viewport, raycaster, roomSelection);
    const room = roomHit && (roomHit.endpoint || !modelHit || roomHit.distance < modelHit.distance) ? roomHit : null;
    const confirmedRoom = room && roomSelection?.kind === room.selection.kind && roomSelection.id === room.selection.id;
    if (confirmedRoom && (room.endpoint || tool === 'structure' || tool === 'move') && roomInteractions.begin(event, room)) return;
    const target = handle ? viewport.selectedModel : room ? null : modelHit?.model;
    press = { id: event.pointerId, x: event.clientX, y: event.clientY, target, room };
    if (!target || (tool !== 'move' && !(tool === 'rotate' && handle))) return;
    const { itemId, partId = null } = target.userData;
    if (itemId !== selected || (partMode && (!partId || partId !== selectedPart))) return;
    const initial = target.position.clone();
    const initialWorld = target.getWorldPosition(new T.Vector3());
    const initialOrientation = target.quaternion.clone();
    const center = gizmos.root.position.clone();
    const plane = tool === 'rotate' ? new T.Plane().setFromNormalAndCoplanarPoint(handle.direction, center)
      : new T.Plane(up, -initialWorld.y);
    const anchor = tool === 'rotate' ? ringDirection(plane, center)
      : handle ? axisProjection(raycaster.ray, center, handle.direction) : planePoint(plane);
    if (anchor === null) return;
    const parentRotation = target.parent.getWorldQuaternion(new T.Quaternion()).invert();
    drag = { target, initial, initialWorld, initialOrientation, parentRotation, center, plane, anchor, tool, handle, changes: null };
    event.stopImmediatePropagation();
    canvas.setPointerCapture(event.pointerId);
    controls.enabled = false;
  }

  function move(event) {
    const mode = props.current.tool;
    if (!press && event.buttons === 0) {
      if (mode === 'place-adjacent') {
        cast(event);
        const cabinet = cabinetHit();
        if (cabinet?.id) props.current.onHoverCabinet(cabinet.id);
      } else if (mode === 'finish-brush' || mode === 'handle-brush') {
        if (mode === 'finish-brush') cast(event);
        brushPreview(event, mode);
      }
    }
    if (event.pointerId !== press?.id) return;
    if (!press.moved && Math.hypot(event.clientX - press.x, event.clientY - press.y) >= 4) {
      press.moved = true;
      if (press.mode === 'finish-brush' || press.mode === 'handle-brush') props.current.onBrushHover(null);
    }
    if (!drag || !press.moved) return;
    event.stopImmediatePropagation();
    cast(event);
    const { target, initial, initialWorld, initialOrientation, parentRotation, center, plane, anchor, tool, handle } = drag;
    const { project: { room }, snap } = props.current;
    if (tool === 'rotate') {
      const direction = ringDirection(plane, center);
      if (!direction || direction.lengthSq() === 0) return;
      const local = vector => vector.clone().applyQuaternion(parentRotation);
      const pose = rotateOnAxis(initialOrientation, local(handle.direction), local(anchor), local(direction), target.rotation);
      target.rotation.copy(modelEuler(pose));
      drag.changes = target.userData.partId ? { ...pose, rotation: normalizeRotation(pose.rotation - target.userData.baseYaw) } : pose;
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
    invalidate();
  }

  function end(event) {
    if (event.pointerId !== press?.id) return;
    const { target, room, x, y, moved, mode, cabinet } = press;
    const changes = drag?.changes;
    const captured = Boolean(drag);
    const { itemId = null, partId = null } = target?.userData ?? {};
    press = drag = null;
    if (captured) controls.enabled = true;
    if (captured && canvas.hasPointerCapture(event.pointerId)) canvas.releasePointerCapture(event.pointerId);
    if (changes && partId) props.current.onPartTransform(itemId, partId, changes);
    else if (changes) props.current.onTransform(itemId, changes);
    else if (!moved && Math.hypot(event.clientX - x, event.clientY - y) < 5) {
      if (mode === 'place-adjacent') {
        if (cabinet?.id) props.current.onHoverCabinet(cabinet.id);
      } else if (mode) {
        if (cabinet?.frontId) props.current.onApplyFront?.(cabinet.id, cabinet.frontId);
      } else if (room) props.current.onRoomSelect(room.selection);
      else props.current.onSelect(itemId, partId);
    }
  }

  function cancel() {
    const captured = drag ? press?.id : undefined;
    if (drag) {
      drag.target.position.copy(drag.initial);
      drag.target.quaternion.copy(drag.initialOrientation);
      invalidate();
    }
    press = drag = null;
    if (captured !== undefined) controls.enabled = true;
    if (captured !== undefined && canvas.hasPointerCapture(captured)) canvas.releasePointerCapture(captured);
  }

  function cancelPointer(event) {
    if (event.pointerId === press?.id) cancel();
  }

  function leave() {
    props.current.onBrushHover(null);
  }

  const listeners = {
    pointerdown: start, pointermove: move, pointerup: end,
    pointercancel: cancelPointer, lostpointercapture: cancelPointer, pointerleave: leave,
  };
  for (const [event, listener] of Object.entries(listeners)) canvas.addEventListener(event, listener, true);
  return {
    cancel,
    cancelModelDrag() {
      if (!press?.mode) cancel();
    },
    cancelIfSelectionChanged(id, partId, partMode) {
      if (!drag) return;
      const { itemId, partId: draggedPart = null } = drag.target.userData;
      if (itemId !== id || draggedPart !== partId || (partMode && !partId)) cancel();
    },
    dispose() {
      for (const [event, listener] of Object.entries(listeners)) canvas.removeEventListener(event, listener, true);
    },
  };
}

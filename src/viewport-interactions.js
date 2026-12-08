import * as T from 'three';
import { partOffsetLimit } from './cabinet-parts.js';
import { axisProjection, dragCoordinate, modelEuler, normalizeRotation, rotateOnAxis, scaledMillimeters, snapMillimeters } from './viewport-math.js';
import { pickRoomElement } from './viewport-room-interactions.js';

const up = new T.Vector3(0, 1, 0);
const faceNormals = { left: ['x', -1], right: ['x', 1], bottom: ['y', -1], top: ['y', 1], back: ['z', -1], front: ['z', 1] };
export const cabinetActionTools = ['place-adjacent', 'finish-brush', 'handle-brush'];

export function nextTransformTool(tool, moveTool = 'move') {
  if (tool === 'select') return moveTool;
  if (tool === moveTool) return 'rotate';
  return 'select';
}

const snapPartDelta = (meters, snap) => snapMillimeters(meters * 1000, snap, 10) / 1000;

function isVisible(object) {
  for (let current = object; current; current = current.parent) if (!current.visible) return false;
  return true;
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
    const hits = raycaster.intersectObject(items, true);
    const hit = props.current.tool === 'interior' ? hits.find(({ object }) => object.isMesh && isVisible(object)) : hits[0];
    if (!hit) return null;
    let model = hit.object;
    while (model && !model.userData.itemId) model = model.parent;
    const frontId = model?.userData.frontId;
    const { partMode, selected } = props.current;
    if (partMode && model?.userData.itemId === selected) return { model, frontId, distance: hit.distance, point: hit.point };
    while (model?.userData.partId) model = model.parent;
    return { model, frontId, distance: hit.distance };
  }

  function cabinetHit() {
    const model = modelAtPointer();
    if (!model) return null;
    const room = props.current.onRoomSelect ? pickRoomElement(viewport, raycaster, props.current.roomSelection) : null;
    return room && room.distance < model.distance ? null : { id: model.model?.userData.itemId, frontId: model.frontId };
  }

  function hoverInterior(event) {
    const { onInteriorHover, roomSetup, view, roomSelection } = props.current;
    if (!onInteriorHover) return;
    cast(event);
    const hit = !roomSetup && view === '3D' && raycaster.intersectObject(items, true).find(({ object }) => object.isMesh && isVisible(object));
    const faces = hit?.object.userData.interiorFace;
    const marked = hit?.object.userData.interior || (Array.isArray(faces) ? faces : [faces]).some(face => {
      const [axis, sign] = faceNormals[face] ?? [];
      return sign * hit?.face?.normal?.[axis] > 0.9;
    });
    let model = marked ? hit.object : null;
    while (model && (!model.userData.itemId || model.userData.partId)) model = model.parent;
    const room = model && props.current.onRoomSelect ? pickRoomElement(viewport, raycaster, roomSelection) : null;
    if (!model || (room && room.distance < hit.distance - 0.001)) {
      viewport.highlightInterior(null);
      onInteriorHover(null);
      return;
    }
    const { x, y } = model.worldToLocal(hit.point.clone());
    viewport.highlightInterior(hit.object);
    onInteriorHover(model.userData.itemId, { x: x * 1000, y: y * 1000 }, event);
  }

  function clearInteriorHover() {
    viewport.highlightInterior(null);
    props.current.onInteriorHover?.(null);
  }

  function brushPreview(event, tool) {
    let appearance;
    if (tool === 'finish-brush') {
      const hit = raycaster.intersectObjects(surfaces, true).find(({ object }) => {
        if (!object.isMesh) return false;
        return isVisible(object);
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
    if (!event.isPrimary || press) return;
    clearInteriorHover();
    if (event.button !== 0) return;
    canvas.focus({ preventScroll: true });
    const { tool, selected, selectedPart, partMode, roomSelection, interiorDrag } = props.current;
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
    const scale = tool === 'scale' && handle ? viewport.scaleTarget : null;
    const target = handle ? (scale?.target ?? viewport.selectedModel) : room ? null : modelHit?.model;
    press = { id: event.pointerId, x: event.clientX, y: event.clientY, target, room, handle, point: modelHit?.point };
    if (!target) return;
    const { itemId, partId = null } = target.userData;
    const panel = tool === 'interior' && partId && partId === selectedPart && interiorDrag;
    const transform = !target.userData.scalePart?.parametric && (tool === 'move' || (tool === 'rotate' && handle) || scale);
    if (!panel && !transform) return;
    if (!scale?.selection && (itemId !== selected || (partMode && (!partId || partId !== selectedPart)))) return;
    const initial = target.position.clone();
    const initialScale = target.scale.clone();
    const initialWorld = target.getWorldPosition(new T.Vector3());
    const initialOrientation = target.quaternion.clone();
    const center = panel ? modelHit.point : gizmos.root.position.clone();
    const plane = tool === 'rotate' ? new T.Plane().setFromNormalAndCoplanarPoint(handle.direction, center)
      : new T.Plane(up, -initialWorld.y);
    const dimension = scale?.dimensions[handle.axis];
    let direction = handle?.direction;
    if (panel) direction = panel.axis === 'x' ? new T.Vector3(1, 0, 0) : up;
    else if (dimension) direction = direction.clone().applyQuaternion(target.getWorldQuaternion(new T.Quaternion())).multiplyScalar(dimension.sign ?? 1);
    const anchor = tool === 'rotate' ? ringDirection(plane, center)
      : direction ? axisProjection(raycaster.ray, center, direction) : planePoint(plane);
    if (anchor === null) return;
    const parentRotation = target.parent.getWorldQuaternion(new T.Quaternion()).invert();
    drag = { target, initial, initialScale, initialWorld, initialOrientation, parentRotation, center, plane, anchor, tool, handle,
      scale, panel, direction, dimension, changes: null };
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
      } else if (mode !== 'pan' && mode !== 'orbit') hoverInterior(event);
    }
    if (event.pointerId !== press?.id) return;
    if (!press.moved && Math.hypot(event.clientX - press.x, event.clientY - press.y) >= 4) {
      press.moved = true;
      if (press.mode === 'finish-brush' || press.mode === 'handle-brush') props.current.onBrushHover(null);
    }
    if (!drag || !press.moved) return;
    event.stopImmediatePropagation();
    cast(event);
    const { target, initial, initialScale, initialWorld, initialOrientation, parentRotation, center, plane, anchor, tool, handle,
      scale, panel, direction, dimension } = drag;
    const { project: { room } } = props.current;
    const snap = event.shiftKey ? 'off' : props.current.snap;
    if (panel) {
      const amount = axisProjection(raycaster.ray, center, direction);
      if (amount === null) return;
      const { axis, gap } = panel;
      const delta = snapMillimeters((amount - anchor) * 1000, snap, 10);
      const value = T.MathUtils.clamp(gap.value + delta, gap.min, gap.max);
      target.position[axis] = initial[axis] + (value - gap.value) / 1000;
      drag.changes = value === gap.value ? null : { [gap.side]: value };
    } else if (tool === 'scale') {
      const amount = axisProjection(raycaster.ray, center, direction);
      if (amount === null) return;
      const { field, size, limits, fixedEdge } = dimension;
      const step = target.userData.partId ? 10 : 50;
      const next = scaledMillimeters(size, (amount - anchor) * (fixedEdge ? 1000 : 2000), ...limits, snap, step);
      target.scale[handle.axis] = initialScale[handle.axis] * next / size;
      if (next === size) {
        target.position.copy(initial);
        drag.changes = null;
      } else drag.changes = scale.preview?.(field, next, initial) ?? { [field]: next };
    } else if (tool === 'rotate') {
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
    if (drag?.scale || drag?.panel) move(event);
    const { target, room, x, y, moved, mode, cabinet, handle, point } = press;
    const changes = drag?.changes;
    const scaledRoom = drag?.scale?.selection;
    const captured = Boolean(drag);
    const { itemId = null, partId = null } = target?.userData ?? {};
    if (drag?.scale || drag?.panel) {
      target.position.copy(drag.initial);
      target.scale.copy(drag.initialScale);
      invalidate();
    }
    press = drag = null;
    if (captured) controls.enabled = true;
    if (captured && canvas.hasPointerCapture(event.pointerId)) canvas.releasePointerCapture(event.pointerId);
    if (changes && scaledRoom) props.current.onRoomTransform(scaledRoom, changes);
    else if (changes && partId) props.current.onPartTransform(itemId, partId, changes);
    else if (changes) props.current.onTransform(itemId, changes);
    else if (!moved && Math.hypot(event.clientX - x, event.clientY - y) < 5) {
      if (mode === 'place-adjacent') {
        if (cabinet?.id) props.current.onHoverCabinet(cabinet.id);
      } else if (mode) {
        if (cabinet?.frontId) props.current.onApplyFront?.(cabinet.id, cabinet.frontId);
      } else if (room) props.current.onRoomSelect(room.selection);
      else if (!handle) props.current.onSelect(itemId, partId, point);
    }
  }

  function cancel() {
    const captured = drag ? press?.id : undefined;
    if (drag) {
      drag.target.position.copy(drag.initial);
      drag.target.quaternion.copy(drag.initialOrientation);
      drag.target.scale.copy(drag.initialScale);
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
    clearInteriorHover();
  }

  const listeners = {
    pointerdown: start, pointermove: move, pointerup: end,
    pointercancel: cancelPointer, lostpointercapture: cancelPointer, pointerleave: leave,
  };
  for (const [event, listener] of Object.entries(listeners)) canvas.addEventListener(event, listener, true);
  window.addEventListener('blur', cancel);
  return {
    cancel,
    cancelModelDrag() {
      if (!press?.mode) cancel();
    },
    cancelIfSelectionChanged(id, partId, partMode) {
      if (!drag || drag.scale?.selection) return;
      const { itemId, partId: draggedPart = null } = drag.target.userData;
      if (itemId !== id || draggedPart !== partId || (partMode && !partId)) cancel();
    },
    dispose() {
      for (const [event, listener] of Object.entries(listeners)) canvas.removeEventListener(event, listener, true);
      window.removeEventListener('blur', cancel);
    },
  };
}

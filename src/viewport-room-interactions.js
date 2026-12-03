import * as T from 'three';
import { beamFootprint, fittedWindow, perimeterMove, roomPositionLimit, roomStructure, roomWindows } from './room-structure.js';

const up = new T.Vector3(0, 1, 0);

function perimeterDrag(viewport, room, target) {
  const wall = target.userData.wall;
  const { axis, dimension } = perimeterMove(room, wall, 0);
  const beams = roomStructure(room).beams;
  const acrossWalls = viewport.walls.filter(mesh => mesh.userData.wall.axis !== axis);
  const acrossBeams = viewport.beams.filter(mesh => beams.find(beam => beam.id === mesh.userData.structure.id)?.axis === axis);
  const stretched = [...acrossWalls, ...acrossBeams, ...viewport.roomSlabs, viewport.ceilingOutline].map(object => ({
    object, position: object.position[axis], scale: object.scale[axis],
  }));
  const parallel = viewport.beams.filter(mesh => !acrossBeams.includes(mesh)).map(object => ({
    object, position: object.position[axis], beam: beams.find(beam => beam.id === object.userData.structure.id),
  }));
  const start = target.position[axis];
  return {
    preview(movement) {
      const change = perimeterMove(room, wall, movement[axis]);
      const shift = change.delta / 2000;
      const scaleFactor = change.size / room[dimension];
      target.position[axis] = start + change.delta / 1000;
      for (const { object, position, scale } of stretched) {
        object.scale[axis] = scale * scaleFactor;
        object.position[axis] = position * scaleFactor + shift;
      }
      for (const { object, position, beam } of parallel) {
        const span = beamFootprint({ ...room, [dimension]: change.size }, { ...beam, offset: (position - shift) * 1000 });
        object.position[axis] = span[axis] / 1000 + shift;
      }
      return change.delta ? change : null;
    },
    reset() {
      target.position[axis] = start;
      for (const { object, position, scale } of stretched) {
        object.position[axis] = position;
        object.scale[axis] = scale;
      }
      for (const { object, position } of parallel) object.position[axis] = position;
    },
  };
}

function partDrag(viewport, project, target, { kind, id }) {
  const { room, staged } = project;
  if (kind === 'perimeter') return perimeterDrag(viewport, room, target);
  if (kind === 'windows') {
    const existing = roomWindows(room, staged)[id];
    if (!existing) return null;
    const initial = fittedWindow(room, id, existing);
    const along = target.parent.userData.wall.axis === 'x' ? 'z' : 'x';
    return {
      preview(movement) {
        const { offset, sill } = fittedWindow(room, id, { ...initial, offset: initial.offset + movement[along], sill: initial.sill + movement.y });
        target.userData.placeWindow({ offset, sill });
        return offset !== initial.offset || sill !== initial.sill ? { offset, sill } : null;
      },
      reset() { target.userData.placeWindow(initial); },
    };
  }
  const part = room.structure?.[kind]?.find(entry => entry.id === id);
  if (!part) return null;
  const initial = target.position.clone();
  const beamAxis = part.axis === 'x' ? 'z' : 'x';
  const xLimit = roomPositionLimit(room, 'x', kind === 'pillars' ? part.width : 0);
  const zLimit = roomPositionLimit(room, 'z', kind === 'pillars' ? part.depth : 0);
  return {
    preview(movement) {
      if (kind === 'beams') {
        const start = initial[beamAxis] * 1000;
        const offset = beamFootprint(room, { ...part, offset: start + movement[beamAxis] })[beamAxis];
        target.position[beamAxis] = offset / 1000;
        return offset !== start ? { offset } : null;
      }
      const x = T.MathUtils.clamp(part.x + movement.x, -xLimit, xLimit);
      const z = T.MathUtils.clamp(part.z + movement.z, -zLimit, zLimit);
      target.position.set(x / 1000, initial.y, z / 1000);
      return x !== part.x || z !== part.z ? { x, z } : null;
    },
    reset() { target.position.copy(initial); },
  };
}

export function bindRoomInteractions(viewport, props) {
  const { renderer, controls } = viewport;
  const canvas = renderer.domElement;
  const raycaster = new T.Raycaster();
  const coords = new T.Vector2(), point = new T.Vector3();
  let active;

  function cast(event) {
    const rect = canvas.getBoundingClientRect();
    coords.set((event.clientX - rect.left) * 2 / rect.width - 1, 1 - (event.clientY - rect.top) * 2 / rect.height);
    viewport.camera.updateMatrixWorld();
    raycaster.setFromCamera(coords, viewport.camera);
  }

  function pick() {
    const candidates = viewport.roomParts.filter(object => object.visible);
    const hits = raycaster.intersectObjects(candidates, true).flatMap(hit => {
      let target = hit.object;
      while (target?.visible && !target.userData.structure) target = target.parent;
      return target?.visible ? [{ target, point: hit.point, selection: target.userData.structure, marker: hit.object.name === 'plan-window' }] : [];
    });
    if (!viewport.camera.isOrthographicCamera || hits.length < 2) return hits[0];
    // In plan the beam is overhead. Prefer the selected element or the structure beneath it.
    const selected = props.current.roomSelection;
    const chosen = hits.find(({ selection }) => selection.id === selected?.id && selection.kind === selected.kind);
    return hits.find(hit => hit.marker) ?? chosen ?? hits.find(({ selection }) => selection.kind !== 'beams') ?? hits[0];
  }

  function updateScene() {
    renderer.shadowMap.needsUpdate = true;
    viewport.invalidate();
  }

  function start(event) {
    if (event.button !== 0 || !event.isPrimary || active || props.current.tool !== 'structure') return;
    if (!props.current.roomSetup) return;
    cast(event);
    const hit = pick();
    const update = hit && partDrag(viewport, props.current.project, hit.target, hit.selection);
    props.current.onRoomSelect(hit?.selection ?? null);
    if (!update) return;

    event.stopImmediatePropagation();
    canvas.focus({ preventScroll: true });
    canvas.setPointerCapture(event.pointerId);
    controls.enabled = false;
    canvas.style.cursor = 'grabbing';
    let normal = up;
    if (hit.selection.kind === 'windows' && viewport.camera.isPerspectiveCamera) {
      const axis = hit.target.parent.userData.wall.axis;
      normal = new T.Vector3(axis === 'x' ? 1 : 0, 0, axis === 'z' ? 1 : 0);
    }
    if (Math.abs(raycaster.ray.direction.dot(normal)) < 0.025) normal = viewport.camera.getWorldDirection(new T.Vector3());
    const plane = new T.Plane().setFromNormalAndCoplanarPoint(normal, hit.point);
    active = { id: event.pointerId, x: event.clientX, y: event.clientY, selection: hit.selection, update, plane, anchor: hit.point, change: null };
  }

  function move(event) {
    if (!active) {
      if (props.current.roomSetup && props.current.tool === 'structure' && !event.buttons) {
        cast(event);
        canvas.style.cursor = pick() ? 'grab' : '';
      }
      return;
    }
    if (event.pointerId !== active.id) return;
    event.stopImmediatePropagation();
    if (!active.moved && Math.hypot(event.clientX - active.x, event.clientY - active.y) < 4) return;
    cast(event);
    if (!raycaster.ray.intersectPlane(active.plane, point)) return;
    const step = props.current.snap && !event.shiftKey ? 50 : 1;
    const distance = axis => Math.round((point[axis] - active.anchor[axis]) * 1000 / step) * step;
    active.change = active.update.preview({ x: distance('x'), y: distance('y'), z: distance('z') });
    active.moved = true;
    updateScene();
  }

  function cancel() {
    const drag = active;
    active = null;
    canvas.style.cursor = '';
    if (!drag) return;
    drag.update.reset();
    controls.enabled = true;
    if (canvas.hasPointerCapture(drag.id)) canvas.releasePointerCapture(drag.id);
    updateScene();
  }

  function end(event) {
    if (event.pointerId !== active?.id) return;
    move(event);
    const { change, selection } = active;
    cancel();
    if (!change) return;
    if (selection.kind === 'perimeter') viewport.recenterAfterResize(change.axis, change.delta / 2000);
    props.current.onRoomTransform(selection, change);
  }

  function interrupted(event) {
    if (event.pointerId === active?.id) cancel();
  }

  function leave() {
    if (!active) canvas.style.cursor = '';
  }

  const listeners = {
    pointerdown: start, pointermove: move, pointerup: end,
    pointercancel: interrupted, lostpointercapture: interrupted, pointerleave: leave,
  };
  for (const [event, listener] of Object.entries(listeners)) canvas.addEventListener(event, listener, true);
  window.addEventListener('blur', cancel);
  return {
    get dragging() { return Boolean(active); },
    cancel,
    dispose() {
      cancel();
      for (const [event, listener] of Object.entries(listeners)) canvas.removeEventListener(event, listener, true);
      window.removeEventListener('blur', cancel);
    },
  };
}

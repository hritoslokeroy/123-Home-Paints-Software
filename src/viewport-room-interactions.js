import * as T from 'three';
import { beamFootprint, beamOffsetLimit, fittedWindow, isWallKind, partitionEndChange, perimeterMove, perimeterRun, roomPositionLimit,
  roomStructure, roomWindows, structureLimits, wallEndChange } from './room-structure.js';
import { normalizeRotation, snapMillimeters } from './viewport-math.js';

const up = new T.Vector3(0, 1, 0);

export function roomScaleTarget(room, selection, target) {
  if (!selection || !target) return null;
  const { kind, id } = selection;
  if (kind !== 'partitions' && kind !== 'pillars' && kind !== 'beams') return null;
  const element = roomStructure(room)[kind]?.find(entry => entry.id === id);
  if (!element) return null;
  const dimension = (field, limits, sign = 1) => ({ field, size: element[field], limits, sign, fixedEdge: field === 'drop' });
  let dimensions;
  if (kind === 'partitions') dimensions = {
    x: dimension('length', structureLimits.wallLength), z: dimension('thickness', structureLimits.thickness),
  };
  else if (kind === 'pillars') dimensions = {
    x: dimension('width', structureLimits.pillarSpan), z: dimension('depth', structureLimits.pillarSpan),
  };
  else dimensions = {
    [element.axis === 'x' ? 'z' : 'x']: dimension('width', structureLimits.beamWidth),
    y: dimension('drop', structureLimits.beamDrop, -1),
  };

  function preview(field, size, initial) {
    const changes = { [field]: size };
    if (kind === 'pillars') {
      const limitX = roomPositionLimit(room, 'x', changes.width ?? element.width);
      const limitZ = roomPositionLimit(room, 'z', changes.depth ?? element.depth);
      changes.x = T.MathUtils.clamp(element.x, -limitX, limitX);
      changes.z = T.MathUtils.clamp(element.z, -limitZ, limitZ);
      target.position.set(changes.x / 1000, initial.y, changes.z / 1000);
    } else if (kind === 'beams') {
      const beam = { ...element, ...changes };
      const limit = beamOffsetLimit(room, beam);
      changes.offset = T.MathUtils.clamp(beam.offset, -limit, limit);
      const span = beamFootprint(room, { ...beam, offset: changes.offset });
      target.position.set(span.x / 1000, (room.height - beam.drop / 2) / 1000, span.z / 1000);
    }
    return changes;
  }
  return { target, dimensions, selection, preview };
}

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

function wallEndDrag(room, target, { kind, id }, endpoint) {
  const partition = kind === 'partitions' && roomStructure(room).partitions.find(wall => wall.id === id);
  if (kind === 'partitions' && !partition) return null;
  const run = partition || perimeterRun(room, id);
  const initial = target.position.clone(), length = target.scale.x;
  const direction = new T.Vector3(run.along === 'z' ? 0 : 1, 0, run.along === 'z' ? 1 : 0).applyAxisAngle(up, T.MathUtils.degToRad(run.angle));
  return {
    preview(movement) {
      const amount = Math.round(direction.x * movement.x + direction.z * movement.z);
      if (partition) {
        const change = partitionEndChange(partition, endpoint, amount);
        target.position.set(change.x / 1000, initial.y, change.z / 1000);
        target.scale.x = change.length / 1000;
        return change.length !== partition.length ? change : null;
      }
      const change = wallEndChange(room, id, endpoint, run[endpoint] + amount);
      target.userData.setWallBounds(change.start / 1000, change.end / 1000);
      return change[endpoint] !== run[endpoint] ? change : null;
    },
    reset() {
      if (partition) {
        target.position.copy(initial);
        target.scale.x = length;
      } else target.userData.setWallBounds(run.start / 1000, run.end / 1000);
    },
  };
}

function roomRotation(viewport, room, target, { kind, id }, center, anchor) {
  const initial = target.rotation.y;
  const wall = target.userData.wall;
  const related = kind === 'floor' ? viewport.roomSlabs.find(mesh => mesh.name === 'room-base')
    : kind === 'ceiling' ? viewport.ceilingOutline : null;
  const beam = kind === 'beams' && roomStructure(room).beams.find(entry => entry.id === id);
  const pivot = wall && (room.structure?.wallRuns?.[id]?.pivot ?? perimeterRun(room, id).center) / 1000;
  const direction = anchor.clone().sub(center), cross = new T.Vector3();
  const initialAngle = normalizeRotation(T.MathUtils.radToDeg(initial));

  function place(angle, wallPivot = pivot) {
    if (wall) target.userData.setWallAngle(angle, wallPivot);
    else target.rotation.y = T.MathUtils.degToRad(angle);
    if (related) related.rotation.y = target.rotation.y;
    if (beam) {
      const { x, z, width, depth } = beamFootprint(room, { ...beam, angle });
      target.position.x = x / 1000;
      target.position.z = z / 1000;
      target.scale.x = width / 1000;
      target.scale.z = depth / 1000;
    }
  }

  const initialPivot = wall?.pivot;
  return {
    preview(_movement, point) {
      const next = point.clone().sub(center);
      if (next.lengthSq() < 0.000001) return null;
      const turn = Math.atan2(cross.crossVectors(direction, next).y, direction.dot(next));
      const angle = normalizeRotation(initialAngle + T.MathUtils.radToDeg(turn));
      place(angle);
      return angle === initialAngle ? null : { angle };
    },
    reset() { place(initialAngle, initialPivot); },
  };
}

function partDrag(viewport, project, target, { kind, id }, endpoint) {
  const { room, staged } = project;
  if (endpoint) return wallEndDrag(room, target, { kind, id }, endpoint);
  if (kind === 'perimeter') return perimeterDrag(viewport, room, target);
  if (kind === 'windows') {
    const existing = roomWindows(room, staged)[id];
    if (!existing) return null;
    const initial = fittedWindow(room, id, existing);
    const along = target.parent.userData.wall.along;
    const direction = new T.Vector3(along === 'z' ? 0 : 1, 0, along === 'z' ? 1 : 0)
      .applyQuaternion(target.parent.getWorldQuaternion(new T.Quaternion()));
    return {
      preview(movement) {
        const delta = Math.round(direction.x * movement.x + direction.z * movement.z);
        const { offset, sill } = fittedWindow(room, id, { ...initial, offset: initial.offset + delta, sill: initial.sill + movement.y });
        target.userData.placeWindow({ offset, sill });
        return offset !== initial.offset || sill !== initial.sill ? { offset, sill } : null;
      },
      reset() { target.userData.placeWindow(initial); },
    };
  }
  const part = room.structure?.[kind]?.find(entry => entry.id === id);
  if (!part) return null;
  const initial = target.position.clone();
  const scale = target.scale.clone();
  const beamAxis = part.axis === 'x' ? 'z' : 'x';
  const xLimit = roomPositionLimit(room, 'x', kind === 'pillars' ? part.width : 0);
  const zLimit = roomPositionLimit(room, 'z', kind === 'pillars' ? part.depth : 0);
  return {
    preview(movement) {
      if (kind === 'beams') {
        const limit = roomPositionLimit(room, beamAxis, part.width);
        const offset = T.MathUtils.clamp(part.offset + movement[beamAxis], -limit, limit);
        const span = beamFootprint(room, { ...part, offset });
        target.position.set(span.x / 1000, initial.y, span.z / 1000);
        target.scale.set(span.width / 1000, scale.y, span.depth / 1000);
        return offset !== part.offset ? { offset } : null;
      }
      const x = T.MathUtils.clamp(part.x + movement.x, -xLimit, xLimit);
      const z = T.MathUtils.clamp(part.z + movement.z, -zLimit, zLimit);
      target.position.set(x / 1000, initial.y, z / 1000);
      return x !== part.x || z !== part.z ? { x, z } : null;
    },
    reset() { target.position.copy(initial); target.scale.copy(scale); },
  };
}

export function pickRoomElement(viewport, raycaster, selected) {
  const ends = raycaster.intersectObjects(viewport.wallEnds.filter(mesh => mesh.visible), false);
  if (ends.length) {
    const { point, distance, object: { userData: { endpoint, target } } } = ends[0];
    return { point, distance, target, endpoint, selection: target.userData.structure };
  }
  const candidates = viewport.roomParts.filter(object => object.visible);
  const hits = raycaster.intersectObjects(candidates, true).flatMap(hit => {
    let target = hit.object;
    while (target && !target.userData.structure) target = target.parent;
    let ancestor = hit.object;
    while (ancestor?.visible && ancestor !== target) ancestor = ancestor.parent;
    if (ancestor !== target || !target?.visible) return [];
    if (target.userData.structure.kind === 'windows' && !target.parent.visible) return [];
    return [{ target, point: hit.point, distance: hit.distance, selection: target.userData.structure, marker: hit.object.name === 'plan-window' }];
  });
  if (!viewport.camera.isOrthographicCamera || hits.length < 2) return hits[0];
  // Plan symbols sit above the wall. Beams and slabs stay selectable behind other room elements.
  const chosen = hits.find(({ selection }) => selection.id === selected?.id && selection.kind === selected.kind);
  return hits.find(hit => hit.marker) ?? chosen ?? hits.find(({ selection }) => !['beams', 'floor', 'ceiling'].includes(selection.kind)) ?? hits[0];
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

  function updateScene() {
    viewport.invalidate();
  }

  function begin(event, hit) {
    if (active || (props.current.wallsLocked && isWallKind(hit.selection.kind))) return false;
    const update = partDrag(viewport, props.current.project, hit.target, hit.selection, hit.endpoint);
    if (!update) return false;
    cast(event);
    let normal = up;
    if (hit.selection.kind === 'windows' && viewport.camera.isPerspectiveCamera) {
      const axis = hit.target.parent.userData.wall.axis;
      normal = new T.Vector3(axis === 'x' ? 1 : 0, 0, axis === 'z' ? 1 : 0)
        .applyQuaternion(hit.target.parent.getWorldQuaternion(new T.Quaternion()));
    }
    if (Math.abs(raycaster.ray.direction.dot(normal)) < 0.025) normal = viewport.camera.getWorldDirection(new T.Vector3());
    const plane = new T.Plane().setFromNormalAndCoplanarPoint(normal, hit.point);
    return capture(event, hit.selection, update, plane, hit.point);
  }

  function beginRotation(event, target, center) {
    cast(event);
    const plane = new T.Plane().setFromNormalAndCoplanarPoint(up, center);
    const anchor = raycaster.ray.intersectPlane(plane, new T.Vector3());
    if (!anchor || active) return false;
    const { project: { room }, roomSelection } = props.current;
    return capture(event, roomSelection, roomRotation(viewport, room, target, roomSelection, center, anchor), plane, anchor);
  }

  function capture(event, selection, update, plane, anchor) {
    event.stopImmediatePropagation();
    canvas.focus({ preventScroll: true });
    canvas.setPointerCapture(event.pointerId);
    controls.enabled = false;
    canvas.style.cursor = 'grabbing';
    active = { id: event.pointerId, x: event.clientX, y: event.clientY, selection, update, plane, anchor, change: null };
    return true;
  }

  function move(event) {
    if (!active) return;
    if (event.pointerId !== active.id) return;
    event.stopImmediatePropagation();
    if (!active.moved && Math.hypot(event.clientX - active.x, event.clientY - active.y) < 4) return;
    cast(event);
    if (!raycaster.ray.intersectPlane(active.plane, point)) return;
    const snap = event.shiftKey ? 'off' : props.current.snap;
    const distance = axis => snapMillimeters((point[axis] - active.anchor[axis]) * 1000, snap);
    active.change = active.update.preview({ x: distance('x'), y: distance('y'), z: distance('z') }, point);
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
    if (change.dimension) viewport.recenterAfterResize(change.axis, change.delta / 2000);
    props.current.onRoomTransform(selection, change);
  }

  function interrupted(event) {
    if (event.pointerId === active?.id) cancel();
  }

  function leave() {
    if (!active) canvas.style.cursor = '';
  }

  const listeners = {
    pointermove: move, pointerup: end,
    pointercancel: interrupted, lostpointercapture: interrupted, pointerleave: leave,
  };
  for (const [event, listener] of Object.entries(listeners)) canvas.addEventListener(event, listener, true);
  window.addEventListener('blur', cancel);
  return {
    begin,
    beginRotation,
    cancel,
    dispose() {
      cancel();
      for (const [event, listener] of Object.entries(listeners)) canvas.removeEventListener(event, listener, true);
      window.removeEventListener('blur', cancel);
    },
  };
}

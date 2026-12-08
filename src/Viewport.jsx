import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import * as T from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { catalogById } from './design';
import { partDimensionLimits } from './cabinet-parts';
import { isCabinet } from './cabinet-placement';
import { fittedGranite } from './granite-build';
import { instantiateModel } from './model-library';
import { modelDimensionLimits } from './model-dimensions';
import { buildModel, buildRoom, disposeModel, prepareLaminateTextures } from './models';
import { isWallKind } from './room-structure';
import { addMeshEdges, addModelEdges } from './viewport-edges';
import { bindCameraNavigation } from './viewport-camera-navigation';
import { createGizmos } from './viewport-gizmos';
import { bindViewportInteractions } from './viewport-interactions';
import { bindRoomInteractions, roomScaleTarget } from './viewport-room-interactions';
import { positionCabinetTools, ViewportBrushPreview, ViewportCabinetTools } from './ViewportCabinetTools';
import { insideRoom, perspectiveDirection, perspectiveFitDistance, wallIsVisible } from './viewport-math';

const minZoom = 0.45;
const maxZoom = 5;
const noGaps = [];
const scaleDimensions = [['x', 'width'], ['y', 'height'], ['z', 'depth']];
const up = new T.Vector3(0, 1, 0);

function scalableModelDimensions(item, part) {
  const template = catalogById[item.type];
  if (template.built || part?.parametric) return null;
  const dimensions = {};
  for (const [index, [axis, field]] of scaleDimensions.entries()) {
    const size = part ? (part.size?.[index] ?? (axis === 'x' ? part.length : undefined)) : item[field];
    if (size > 0) {
      const hingeSide = axis === 'x' ? part?.center : 0;
      dimensions[axis] = { field, size,
        sign: Math.sign(hingeSide || 1),
        fixedEdge: Boolean(hingeSide || (!part && axis === 'y')),
        limits: part ? partDimensionLimits(item, part, field) : modelDimensionLimits(template, field) };
    }
  }
  return Object.keys(dimensions).length ? dimensions : null;
}

function localBounds(model) {
  model.updateWorldMatrix(true, true);
  const bounds = new T.Box3(), meshBounds = new T.Box3();
  const inverse = model.matrixWorld.clone().invert();
  const transform = new T.Matrix4();
  model.traverse(mesh => {
    if (!mesh.isMesh) return;
    if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
    transform.multiplyMatrices(inverse, mesh.matrixWorld);
    bounds.union(meshBounds.copy(mesh.geometry.boundingBox).applyMatrix4(transform));
  });
  return bounds;
}

function lightRig(scene) {
  const hemi = new T.HemisphereLight('#fff5e2', '#898064', 2.0);
  const sun = new T.DirectionalLight('#fff2d8', 2.65);
  sun.position.set(3.8, 8, 5.2);
  const fill = new T.DirectionalLight('#e8edff', 0.64);
  fill.position.set(-2, 4, 0.8);
  scene.add(hemi, sun, fill);
}

function rendererOptions(renderer) {
  renderer.outputColorSpace = T.SRGBColorSpace;
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.98;
}

export async function createThumbnails(entries) {
  const models = entries.map(entry => instantiateModel(entry, { elevation: 0, open: Boolean(entry.baseSection) }));
  await prepareLaminateTextures(models);
  const renderer = new T.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  rendererOptions(renderer);
  renderer.setSize(200, 156, false);
  const scene = new T.Scene();
  lightRig(scene);
  const camera = new T.OrthographicCamera(-1, 1, 0.78, -0.78, 0.01, 25);
  try {
    return Object.fromEntries(entries.map((entry, index) => {
      const item = models[index];
      const model = buildModel(item);
      scene.add(model);
      const center = new T.Vector3(0, item.height / 2000, 0);
      const size = new T.Vector3(item.width, item.height, item.depth).multiplyScalar(0.001);
      if (item.open || entry.item) {
        const bounds = new T.Box3().setFromObject(model);
        if (!bounds.isEmpty()) {
          bounds.getCenter(center);
          bounds.getSize(size);
        }
      }
      const span = Math.max(size.x * 1.15, size.y * 1.2, size.z * 1.05);
      camera.zoom = 1.35 / span;
      camera.position.copy(center).add(new T.Vector3(2.55, 1.62, 3.3));
      camera.lookAt(center);
      camera.updateProjectionMatrix();
      renderer.render(scene, camera);
      const url = renderer.domElement.toDataURL('image/png');
      scene.remove(model);
      disposeModel(model);
      return [entry.id, url];
    }));
  } finally {
    renderer.dispose();
    renderer.forceContextLoss();
  }
}

export const Viewport = forwardRef(function Viewport({
  project, selected, partMode, selectedPart, view, wireframe, tool, snap, roomSetup, roomSelection, onRoomSelect, onRoomTransform,
  onSelect, onTransform, onPartTransform, onZoom, keyboardNavigation, gaps = noGaps, onGapChange, onPlace, onApplyFront, brushSample, onInteriorHover,
  interiorDrag, wallsLocked = false, selectionHighlight = true, ariaLabel = `${view} room design viewport`,
}, ref) {
  const holder = useRef(null);
  const graphics = useRef(null);
  const props = useRef(null);
  const cabinetOverlay = useRef(null);
  const brushCursor = useRef(null);
  const [error, setError] = useState(false);
  const [restartFailed, setRestartFailed] = useState(false);
  const [placementTarget, setPlacementTarget] = useState(null);
  const [brushSurface, setBrushSurface] = useState(null);
  const target = tool === 'place-adjacent' && placementTarget !== selected ? project.items.find(item => item.id === placementTarget) : null;
  const brush = tool === 'finish-brush' || tool === 'handle-brush';
  props.current = { project, selected, partMode, selectedPart, view, wireframe, tool, snap, roomSetup, roomSelection, onRoomSelect, onRoomTransform,
    onSelect, onTransform, onPartTransform, onZoom, keyboardNavigation, gaps, onApplyFront, onInteriorHover, interiorDrag, wallsLocked, selectionHighlight,
    onHoverCabinet: id => { if (id !== selected && isCabinet(project.items.find(item => item.id === id))) setPlacementTarget(id); },
    onBrushHover: (event, surface) => {
      const preview = brushCursor.current;
      if (!preview) return;
      if (tool === 'finish-brush') setBrushSurface(surface ?? null);
      preview.style.visibility = event ? 'visible' : 'hidden';
      if (!event) return;
      const rect = holder.current.getBoundingClientRect();
      const x = event.clientX - rect.left, y = event.clientY - rect.top;
      const alignRight = x + 106 >= rect.width, alignBottom = y + 54 >= rect.height;
      const left = Math.max(4, x + (alignRight ? -12 : 16)), top = Math.max(4, y + (alignBottom ? -12 : 12));
      preview.style.transform = `translate(${left}px, ${top}px) translate(${alignRight ? '-100%' : '0'}, ${alignBottom ? '-100%' : '0'})`;
    },
  };
  const softwareGraphics = window.visualizerDesktop?.softwareGraphics;

  useImperativeHandle(ref, () => ({
    focus() { graphics.current?.renderer.domElement.focus({ preventScroll: true }); },
    zoom(factor) { graphics.current?.zoom(factor); },
    reset() { graphics.current?.frame(); },
    frameSelection(angled = false) { graphics.current?.frameSelection(angled); },
    getCamera() { return graphics.current?.camera; },
    cancelInteraction() { graphics.current?.cancelInteraction(); },
  }), []);

  useEffect(() => {
    const host = holder.current;
    let renderer;
    try {
      renderer = new T.WebGLRenderer({ antialias: !softwareGraphics, alpha: true });
    } catch {
      setError(true);
      return;
    }
    rendererOptions(renderer);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, softwareGraphics ? 1 : 1.65));
    const canvas = renderer.domElement;
    canvas.tabIndex = 0;
    host.appendChild(canvas);
    const scene = new T.Scene();
    const perspective = new T.PerspectiveCamera(46, 1, 0.05, 100);
    const plan = new T.OrthographicCamera(-1, 1, 1, -1, 0.05, 100);
    const controls = new OrbitControls(perspective, canvas);
    controls.enableDamping = false;
    controls.minZoom = minZoom;
    controls.maxZoom = maxZoom;
    controls.mouseButtons.MIDDLE = T.MOUSE.PAN;
    controls.mouseButtons.RIGHT = T.MOUSE.PAN;

    lightRig(scene);

    const shell = new T.Group();
    const items = new T.Group();
    const itemModels = new Map();
    const edgeMaterial = new T.LineBasicMaterial({
      color: '#3b352c', transparent: true, opacity: 0.72, depthWrite: false, toneMapped: false,
    });
    edgeMaterial.onBeforeCompile = shader => {
      // Bias line depth by 1 mm toward the camera at the same screen position.
      shader.vertexShader = shader.vertexShader.replace('#include <project_vertex>', `
        #include <project_vertex>
        vec4 edgeDepth = projectionMatrix * (mvPosition + vec4(0.0, 0.0, 0.001, 0.0));
        gl_Position.z = edgeDepth.z * gl_Position.w / edgeDepth.w;
      `);
    };
    const selectionColor = '#f47d29';
    const selectedEdges = new T.LineBasicMaterial({ color: selectionColor, depthWrite: false, toneMapped: false });
    selectedEdges.onBeforeCompile = edgeMaterial.onBeforeCompile;
    const interiorMaterial = new T.MeshBasicMaterial({ color: selectionColor, transparent: true, opacity: 0.2,
      depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, toneMapped: false });
    const interiorPlaceholder = new T.BufferGeometry();
    const interiorOverlay = new T.Mesh(interiorPlaceholder, interiorMaterial);
    interiorOverlay.raycast = () => {};
    interiorOverlay.renderOrder = 2;
    const flashDuration = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 440;
    let flashEnds = 0;
    const gizmos = createGizmos();
    const ceilingGuide = new T.LineBasicMaterial({ color: '#a67b5f', transparent: true, opacity: 0.6 });
    const ceilingOutline = new T.LineLoop(new T.BufferGeometry(), ceilingGuide);
    ceilingOutline.name = 'ceiling-outline';
    ceilingOutline.visible = false;
    const roomCenter = new T.Vector3();
    let highlightedRoom = null, roomEdges = [];
    const planBeam = new T.MeshBasicMaterial({ color: '#a77250', transparent: true, opacity: 0.26, depthWrite: false });
    const endpointGeometry = new T.SphereGeometry(1, 12, 8);
    const endpointMaterial = new T.MeshBasicMaterial({ color: '#b05936', depthTest: false, toneMapped: false });
    const wallEnds = ['start', 'end'].map(endpoint => {
      const mesh = new T.Mesh(endpointGeometry, endpointMaterial);
      mesh.userData.endpoint = endpoint;
      mesh.visible = false;
      mesh.renderOrder = 15;
      return mesh;
    });
    scene.add(shell, items, gizmos.root, ceilingOutline, ...wallEnds);
    const g = {
      renderer, camera: perspective, controls, items, shell, gizmos, ceilingOutline, wallEnds, roomParts: [], roomSlabs: [],
      walls: [], partitions: [], pillars: [], planWindows: [], staging: [], pendants: [], beams: [],
      selectedModel: null, selectedItem: null, partCenter: null, invalidate, layoutGizmos, zoom, frame, frameSelection,
      updateSettings, rebuildRoom, rebuildItems, updateWireframe, updateSelection, recenterAfterResize, highlightInterior,
    };

    let drawFrame = 0;
    let fittedDistance = 0;
    let enclosedHeight = props.current.project.room.height;
    const keyboard = bindCameraNavigation(controls, () => props.current.keyboardNavigation, invalidate);
    function invalidate() {
      if (!drawFrame) drawFrame = requestAnimationFrame(draw);
    }
    function highlightInterior(target) {
      if (target === interiorOverlay.parent) return;
      interiorOverlay.removeFromParent();
      interiorOverlay.geometry = target?.geometry ?? interiorPlaceholder;
      if (target) target.add(interiorOverlay);
      flashEnds = target ? performance.now() + flashDuration : 0;
      invalidate();
    }
    function draw(time) {
      drawFrame = 0;
      const movingCamera = keyboard.update(time);
      if (controls.enabled) controls.update();
      applyRoomVisibility(g.camera);
      g.camera.updateMatrixWorld();
      layoutRoomSelection();
      layoutGizmos();
      positionCabinetTools(cabinetOverlay.current, g.camera, host.clientWidth, host.clientHeight, props.current.gaps, controls.enabled);
      const flashing = flashEnds > time;
      interiorMaterial.opacity = flashing ? 0.19 + 0.28 * (flashEnds - time) / flashDuration : 0.19;
      renderer.render(scene, g.camera);
      if (movingCamera || flashing) invalidate();
    }
    function applyRoomVisibility(camera) {
      const isPlan = camera.isOrthographicCamera === true;
      const { project: { room }, roomSetup, roomSelection } = props.current;
      const ceilingVisible = !isPlan && insideRoom(room, camera.position);
      items.visible = !roomSetup;
      for (const group of g.staging) group.visible = !roomSetup;
      ceilingOutline.visible = Boolean(g.ceiling && !isPlan && !ceilingVisible && (roomSetup || roomSelection?.kind === 'ceiling'));
      ceilingOutline.material = roomSelection?.kind === 'ceiling' ? selectedEdges : ceilingGuide;
      if (g.ceiling) g.ceiling.visible = ceilingVisible;
      for (const beam of g.beams) {
        beam.visible = !isPlan || roomSetup || roomSelection?.kind === 'beams';
        beam.material = isPlan ? planBeam : g.beamMaterial;
      }
      for (const window of g.planWindows) window.visible = isPlan;
      for (const fixture of g.pendants) fixture.visible = !isPlan && !roomSetup;
      for (const wall of g.walls) {
        wall.visible = wallIsVisible(wall.userData.wall, camera.position, isPlan);
      }
    }
    function roomTarget(onlyVisible = true) {
      const { roomSelection } = props.current;
      if (roomSelection?.kind === 'windows') {
        const wall = g.walls.find(object => (!onlyVisible || object.visible) && object.userData.wall.id === roomSelection.id);
        const frame = wall?.getObjectByName('window-frame');
        if (frame?.visible || !onlyVisible) return g.camera.isOrthographicCamera ? frame?.getObjectByName('plan-window') : frame;
      }
      return g.roomParts.find(object => {
        const { kind, id } = object.userData.structure;
        return (!onlyVisible || object.visible) && kind === roomSelection?.kind && id === roomSelection.id;
      });
    }
    function highlightRoom(target) {
      if (target === highlightedRoom) return;
      for (const edge of roomEdges) {
        edge.removeFromParent();
        edge.geometry.dispose();
      }
      roomEdges = [];
      highlightedRoom = target;
      target?.traverse(mesh => {
        if (mesh.isMesh && mesh.name !== 'window-view' && (!target.userData.wall || mesh.parent === target)) {
          const edge = addMeshEdges(mesh, selectedEdges);
          edge.renderOrder = 1;
          roomEdges.push(edge);
        }
      });
    }
    function layoutRoomSelection() {
      const { tool, roomSelection, wallsLocked, project: { room } } = props.current;
      const target = roomTarget();
      highlightRoom(target);
      for (const endpoint of wallEnds) endpoint.visible = false;
      if (!target || (wallsLocked && isWallKind(roomSelection?.kind))) return;
      if (target.userData.wall) {
        const { axis, boundary, side, center: across, thickness } = target.userData.wall;
        const center = boundary + thickness * side / 2;
        roomCenter.set(axis === 'x' ? center : across, room.height / 2000, axis === 'z' ? center : across);
        target.localToWorld(roomCenter);
      } else target.getWorldPosition(roomCenter);
      if (!['perimeter', 'partitions'].includes(roomSelection.kind) || !['select', 'structure', 'move'].includes(tool)) return;
      const top = g.camera.isOrthographicCamera;
      for (const endpoint of wallEnds) {
        const end = endpoint.userData.endpoint;
        const details = target.userData.wall;
        if (details) {
          const face = details.boundary - details.side * 0.018;
          const height = room.height / 1000 * (top ? 1 : 0.57) + 0.02;
          endpoint.position.set(details.axis === 'x' ? face : details[end], height, details.axis === 'z' ? face : details[end]);
        } else endpoint.position.set(end === 'start' ? -0.5 : 0.5, top ? 0.51 : 0.07, 0);
        target.localToWorld(endpoint.position);
        const distance = -endpoint.position.clone().applyMatrix4(g.camera.matrixWorldInverse).z;
        const height = top ? (g.camera.top - g.camera.bottom) / g.camera.zoom
          : 2 * distance * Math.tan(T.MathUtils.degToRad(g.camera.getEffectiveFOV() / 2));
        endpoint.scale.setScalar(height * 7 / Math.max(1, host.clientHeight));
        endpoint.visible = distance > g.camera.near;
        endpoint.userData.target = target;
        endpoint.updateMatrixWorld(true);
      }
    }
    function layoutGizmos() {
      const { selectedModel, selectedItem, partCenter, camera } = g;
      const { tool, roomSetup, roomSelection, wallsLocked, project: { room } } = props.current;
      const canTransformRoom = roomSelection && !(wallsLocked && isWallKind(roomSelection.kind));
      const roomTargetForRotation = tool === 'rotate' && canTransformRoom && roomSelection.kind !== 'windows'
        ? roomTarget(roomSelection.kind !== 'ceiling') : null;
      const scaleTarget = tool === 'scale' ? (canTransformRoom ? roomScaleTarget(room, roomSelection, roomTarget()) : null)
        ?? (!roomSetup && selectedModel && g.modelDimensions && { target: selectedModel, dimensions: g.modelDimensions }) : null;
      g.rotatingRoom = roomTargetForRotation;
      g.scaleTarget = scaleTarget;
      const modelTransform = selectedModel && !selectedModel.userData.scalePart?.parametric
        && !roomSetup && (tool === 'move' || tool === 'rotate');
      gizmos.root.visible = Boolean(scaleTarget || roomTargetForRotation || modelTransform);
      if (!gizmos.root.visible) return;
      if (scaleTarget) {
        const target = scaleTarget.target;
        if (scaleTarget.selection) target.getWorldPosition(gizmos.root.position);
        else target.localToWorld(gizmos.root.position.copy(partCenter ?? new T.Vector3(0, selectedItem.height / 2000, 0)));
      } else if (roomTargetForRotation) {
        if (roomTargetForRotation === highlightedRoom) gizmos.root.position.copy(roomCenter);
        else roomTargetForRotation.getWorldPosition(gizmos.root.position);
      } else if (partCenter) {
        selectedModel.localToWorld(gizmos.root.position.copy(partCenter));
      } else {
        gizmos.root.position.copy(selectedModel.position);
        gizmos.root.position.y += selectedItem.height / 2000;
      }
      const isPlan = camera.isOrthographicCamera;
      const depth = -gizmos.root.position.clone().applyMatrix4(camera.matrixWorldInverse).z;
      if (depth <= camera.near) {
        gizmos.root.visible = false;
        return;
      }
      const height = isPlan ? (camera.top - camera.bottom) / camera.zoom
        : 2 * depth * Math.tan(T.MathUtils.degToRad(camera.getEffectiveFOV() / 2));
      const metersPerPixel = height / Math.max(1, host.clientHeight);
      gizmos.move.visible = tool === 'move';
      gizmos.rotate.visible = tool === 'rotate';
      gizmos.scale.visible = Boolean(scaleTarget);
      if (scaleTarget) {
        const { target, dimensions, selection } = scaleTarget;
        target.getWorldQuaternion(gizmos.scale.quaternion);
        for (const handle of gizmos.grips) {
          const spec = dimensions[handle.axis];
          handle.group.visible = Boolean(spec && (!isPlan || handle.axis !== 'y'));
          if (!handle.group.visible) continue;
          const extent = target.scale[handle.axis] * (selection ? 1 : spec.size / 1000);
          const distance = Math.max(extent / 2 + 16 * metersPerPixel, 38 * metersPerPixel);
          handle.group.quaternion.setFromUnitVectors(up, handle.direction.clone().multiplyScalar(spec.sign ?? 1));
          handle.shaft.scale.set(1.5 * metersPerPixel, distance, 1.5 * metersPerPixel);
          handle.shaft.position.y = distance / 2;
          handle.grip.scale.setScalar(10 * metersPerPixel);
          handle.hit.scale.setScalar(20 * metersPerPixel);
          handle.grip.position.y = handle.hit.position.y = distance;
        }
        return;
      }
      gizmos.move.scale.setScalar(83 * metersPerPixel);
      const radius = roomTargetForRotation ? 59 * metersPerPixel
        : partCenter ? g.partRadius : Math.hypot(selectedItem.width, selectedItem.depth) / 2000 + 0.14;
      gizmos.rotate.scale.setScalar(Math.max(radius, 51 * metersPerPixel));
      for (const arrow of gizmos.arrows) arrow.group.visible = arrow.label.visible = !isPlan || arrow.axis !== 'y';
      for (const ring of gizmos.rings) ring.group.visible = (!roomTargetForRotation && !isPlan) || ring.axis === 'y';
    }
    function reportZoom() {
      const ratio = g.camera.isPerspectiveCamera ? fittedDistance / controls.getDistance() : g.camera.zoom;
      if (ratio > 0) props.current.onZoom?.(Math.round(ratio * 100));
    }
    function fit() {
      const { clientWidth: width, clientHeight: height } = host;
      if (!width || !height) return;
      const { camera } = g;
      const { room } = props.current.project;
      const aspect = width / height;
      if (camera.isPerspectiveCamera) {
        const distance = perspectiveFitDistance(room, perspectiveDirection, camera.fov, aspect);
        const offset = camera.position.clone().sub(controls.target);
        camera.position.copy(controls.target).addScaledVector(offset, distance / (fittedDistance || offset.length()));
        fittedDistance = distance;
        controls.minDistance = distance / maxZoom;
        controls.maxDistance = distance / minZoom;
        camera.aspect = aspect;
      } else {
        const vertical = Math.max(room.depth * 0.00065, room.width * 0.00060 / aspect);
        Object.assign(camera, { left: -vertical * aspect, right: vertical * aspect, top: vertical, bottom: -vertical });
      }
      camera.updateProjectionMatrix();
      renderer.setSize(width, height, false);
      invalidate();
    }
    function zoom(factor) {
      const { camera } = g;
      if (camera.isPerspectiveCamera) {
        const offset = camera.position.clone().sub(controls.target);
        const distance = T.MathUtils.clamp(offset.length() / factor, controls.minDistance, controls.maxDistance);
        camera.position.copy(controls.target).add(offset.setLength(distance));
      } else {
        camera.zoom = T.MathUtils.clamp(camera.zoom * factor, minZoom, maxZoom);
        camera.updateProjectionMatrix();
      }
      reportZoom();
      invalidate();
    }
    function updateSettings() {
      const isPlan = g.camera.isOrthographicCamera;
      const { tool } = props.current;
      controls.enableRotate = !isPlan;
      controls.minPolarAngle = isPlan ? 0 : 0.12;
      controls.maxPolarAngle = isPlan ? 0 : tool === 'interior' ? Math.PI - 0.12 : Math.PI * 0.49;
      const pans = tool === 'pan' || isPlan;
      controls.mouseButtons.LEFT = pans ? T.MOUSE.PAN : T.MOUSE.ROTATE;
      controls.touches.ONE = pans ? T.TOUCH.PAN : T.TOUCH.ROTATE;
      invalidate();
    }
    const roomInteractions = bindRoomInteractions(g, props);
    const interactions = bindViewportInteractions(g, props, roomInteractions);
    function cancelInteraction() {
      keyboard.stop();
      interactions.cancel();
      roomInteractions.cancel();
      highlightInterior(null);
    }
    g.cancelInteraction = cancelInteraction;

    function recenterAfterResize(axis, shift) {
      g.camera.position[axis] -= shift;
      controls.target[axis] -= shift;
    }

    function frame() {
      cancelInteraction();
      controls.enableDamping = false;
      controls.update();
      const { project: { room }, view } = props.current;
      g.camera = controls.object = view === '2D' ? plan : perspective;
      if (g.camera.isPerspectiveCamera) {
        controls.target.set(0, room.height * 0.00041, 0);
        perspective.position.copy(controls.target).add(perspectiveDirection);
        fittedDistance = 0;
      } else {
        controls.target.set(0, 0, 0);
        plan.position.set(0, 14, 0.00001);
        controls.minDistance = 0;
        controls.maxDistance = 100;
        plan.zoom = 1;
      }
      updateSettings();
      fit();
      controls.update();
      reportZoom();
    }
    function frameSelection(angled = false) {
      const room = roomTarget(false);
      const model = room ?? itemModels.get(props.current.selected)?.model;
      if (!model) {
        frame();
        return;
      }
      const { camera } = g;
      const bounds = camera.isPerspectiveCamera && !room ? localBounds(model) : new T.Box3().setFromObject(model);
      if (bounds.isEmpty()) return;
      const center = bounds.getCenter(new T.Vector3()), size = bounds.getSize(new T.Vector3());
      interactions.cancel();
      controls.enableDamping = false;
      controls.update();
      if (camera.isPerspectiveCamera) {
        const roomDirection = camera.position.clone().sub(controls.target).normalize();
        controls.target.copy(room ? center : model.localToWorld(center));
        const halfAngle = Math.tan(T.MathUtils.degToRad(camera.fov / 2));
        const distance = Math.max(size.x / camera.aspect, size.y) * 0.66 / halfAngle + size.z * 0.46 + (angled ? size.x * 0.26 : 0);
        const direction = room ? roomDirection : (angled ? new T.Vector3(0.66, 0.38, 1) : new T.Vector3(0.11, 0.15, 1))
          .applyAxisAngle(new T.Vector3(0, 1, 0), model.rotation.y).normalize();
        camera.position.copy(controls.target).addScaledVector(direction, T.MathUtils.clamp(distance, controls.minDistance, controls.maxDistance));
      } else {
        controls.target.set(center.x, 0, center.z);
        camera.position.set(center.x, 14, center.z + 0.00001);
        const zoom = Math.min((camera.right - camera.left) / size.x, (camera.top - camera.bottom) / size.z) / 1.25;
        camera.zoom = T.MathUtils.clamp(zoom, minZoom, maxZoom);
        camera.updateProjectionMatrix();
      }
      controls.update();
      reportZoom();
      invalidate();
    }
    function rebuildRoom() {
      cancelInteraction();
      highlightRoom(null);
      disposeModel(shell);
      shell.clear();
      const { room, staged } = props.current.project;
      const model = buildRoom(room, staged);
      g.walls = model.getObjectsByProperty('name', 'room-wall');
      g.partitions = model.getObjectsByProperty('name', 'partition-wall');
      g.pillars = model.getObjectsByProperty('name', 'room-pillar');
      g.planWindows = model.getObjectsByProperty('name', 'plan-window');
      g.staging = model.getObjectsByProperty('name', 'staging');
      g.pendants = model.getObjectsByProperty('name', 'pendant');
      g.beams = model.getObjectsByProperty('name', 'ceiling-beam');
      g.ceiling = model.getObjectByName('room-ceiling');
      g.beamMaterial = g.beams[0]?.material;
      g.roomSlabs = model.children.filter(mesh => ['room-base', 'room-floor', 'room-ceiling'].includes(mesh.name));
      g.roomParts = [...g.walls, ...g.partitions, ...g.pillars, ...g.beams, ...g.roomSlabs.filter(mesh => mesh.userData.structure)];
      const x = room.width / 2000, y = room.height / 1000, z = room.depth / 2000;
      ceilingOutline.geometry.dispose();
      ceilingOutline.geometry = new T.BufferGeometry().setFromPoints([
        new T.Vector3(-x, y, -z), new T.Vector3(x, y, -z),
        new T.Vector3(x, y, z), new T.Vector3(-x, y, z),
      ]);
      ceilingOutline.rotation.y = g.ceiling?.rotation.y ?? 0;
      shell.add(model);
      model.updateMatrixWorld(true);
      if (g.camera.isPerspectiveCamera) {
        const offset = (room.height - enclosedHeight) * 0.00041;
        controls.target.y += offset;
        g.camera.position.y += offset;
      }
      enclosedHeight = room.height;
      fit();
    }
    function rebuildItems() {
      interactions.cancelModelDrag();
      highlightInterior(null);
      const current = props.current.project.items;
      const { covers, holes } = fittedGranite(current, catalogById);
      const next = new Map(current.map(item => {
        const slab = covers.get(item.id), cutouts = holes.get(item.id);
        const layout = slab ? `${slab.height}/${slab.granite}` : cutouts ? JSON.stringify(cutouts) : '';
        return [item.id, { item, slab, cutouts, layout }];
      }));
      for (const [id, entry] of itemModels) {
        const replacement = next.get(id);
        if (replacement?.item === entry.item && replacement.layout === entry.layout) continue;
        items.remove(entry.model);
        disposeModel(entry.model);
        itemModels.delete(id);
      }
      for (const { item, layout, slab, cutouts } of next.values()) {
        if (itemModels.has(item.id)) continue;
        const model = buildModel(item, { slab, holes: cutouts });
        itemModels.set(item.id, { item, model, layout });
        items.add(model);
        model.updateMatrixWorld(true);
      }
      prepareLaminateTextures(current).then(() => {
        if (graphics.current === g) invalidate();
      }).catch(error => console.warn(error.message));
      updateWireframe();
    }
    function updateWireframe() {
      const { view, wireframe, roomSetup, selected, partMode, selectedPart, tool, selectionHighlight } = props.current;
      const showEdges = view === '3D' && wireframe && !roomSetup;
      for (const entry of itemModels.values()) {
        const selectedObject = selectionHighlight && !roomSetup && entry.item.id === selected
          ? (partMode && (selectedPart || tool === 'interior') ? entry.model.getObjectByName(selectedPart) : entry.model) : null;
        if ((showEdges || selectedObject) && !entry.edges) entry.edges = addModelEdges(entry.model, edgeMaterial);
        for (const edge of entry.edges ?? []) {
          let group = edge.parent;
          while (selectedObject && group && group !== selectedObject) group = group.parent;
          const highlighted = selectedObject && group === selectedObject;
          edge.visible = showEdges || Boolean(highlighted);
          edge.material = highlighted ? selectedEdges : edgeMaterial;
          edge.renderOrder = highlighted ? 1 : 0;
        }
      }
      invalidate();
    }

    function updateSelection() {
      const { selected, partMode, selectedPart } = props.current;
      interactions.cancelIfSelectionChanged(selected, selectedPart, partMode);
      const { item, model } = itemModels.get(selected) ?? {};
      const part = partMode && selectedPart ? model?.getObjectByName(selectedPart) : null;
      g.selectedItem = item;
      g.selectedModel = partMode ? part : model;
      const scalePart = part?.userData.scalePart;
      g.modelDimensions = item && (!partMode || scalePart) ? scalableModelDimensions(item, scalePart) : null;
      g.partCenter = null;
      if (part) {
        const bounds = localBounds(part);
        g.partCenter = bounds.getCenter(new T.Vector3());
        const size = bounds.getSize(new T.Vector3());
        g.partRadius = Math.max(size.x, size.y, size.z) / 2 + 0.03;
      }
      updateWireframe();
    }

    controls.addEventListener('change', () => {
      reportZoom();
      invalidate();
    });
    const observer = new ResizeObserver(fit);
    observer.observe(host);
    graphics.current = g;
    frame();
    return () => {
      graphics.current = null;
      observer.disconnect();
      keyboard.dispose();
      interactions.dispose();
      roomInteractions.dispose();
      cancelAnimationFrame(drawFrame);
      controls.dispose();
      interiorOverlay.removeFromParent();
      interiorPlaceholder.dispose();
      interiorMaterial.dispose();
      highlightRoom(null);
      for (const object of [shell, items]) disposeModel(object);
      gizmos.dispose();
      edgeMaterial.dispose();
      selectedEdges.dispose();
      ceilingOutline.geometry.dispose();
      ceilingGuide.dispose();
      planBeam.dispose();
      endpointGeometry.dispose();
      endpointMaterial.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      host.removeChild(canvas);
    };
  }, []);

  useEffect(() => graphics.current?.rebuildRoom(), [project.room, project.staged]);
  useEffect(() => graphics.current?.rebuildItems(), [project.items]);
  useEffect(() => graphics.current?.updateSelection(), [project.items, selected, partMode, selectedPart]);
  useEffect(() => graphics.current?.invalidate(), [roomSelection]);
  useEffect(() => graphics.current?.frame(), [view, project.id]);
  useEffect(() => graphics.current?.updateWireframe(), [view, wireframe, roomSetup, selectionHighlight]);
  useEffect(() => { setPlacementTarget(null); }, [tool, selected, project.id]);
  useEffect(() => { setBrushSurface(null); }, [tool, project.id]);
  useEffect(() => graphics.current?.invalidate(), [gaps, target]);
  useEffect(() => {
    const g = graphics.current;
    g?.cancelInteraction();
    g?.updateSettings();
  }, [tool, roomSetup, wallsLocked]);

  return <div ref={holder} className={`scene-canvas tool-${tool}`} aria-label={ariaLabel}>
    {!error && (gaps.length > 0 || target) && <ViewportCabinetTools overlay={cabinetOverlay} gaps={gaps} target={target}
      onGapChange={onGapChange} onPlace={onPlace} />}
    {!error && brush && <ViewportBrushPreview key={tool} cursor={brushCursor} mode={tool} surface={brushSurface} sample={brushSample} />}
    {error && <div className="scene-error">
      <p>{tool === 'interior' ? 'WebGL is unavailable. Switch to Front elevation to edit the cabinet.'
        : 'WebGL is unavailable. You can still render with the CPU, edit through the Inspector, and export cut lists.'}</p>
      {window.visualizerDesktop && !softwareGraphics && <button className="button secondary" onClick={() => {
        window.visualizerDesktop.enableSoftwareGraphics().catch(() => setRestartFailed(true));
      }}>Restart with software 3D</button>}
      {restartFailed && <p role="alert">Software 3D could not be enabled.</p>}
    </div>}
  </div>;
});

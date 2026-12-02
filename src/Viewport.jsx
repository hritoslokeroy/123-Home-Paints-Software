import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import * as T from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { catalog, makeItem } from './design';
import { buildModel, buildRoom, disposeModel } from './models';
import { createGizmos } from './viewport-gizmos';
import { bindViewportInteractions } from './viewport-interactions';
import { perspectiveDirection, perspectiveFitDistance, wallIsVisible } from './viewport-math';

const minZoom = 0.45;
const maxZoom = 5;

function lightRig(scene, shadows = true) {
  const hemi = new T.HemisphereLight('#fff5e2', '#898064', 2.0);
  const sun = new T.DirectionalLight('#fff2d8', 2.65);
  sun.position.set(3.8, 8, 5.2);
  sun.castShadow = shadows;
  if (shadows) {
    sun.shadow.mapSize.set(1536, 1536);
    sun.shadow.camera.left = -6.5;
    sun.shadow.camera.right = 6.5;
    sun.shadow.camera.top = 6.5;
    sun.shadow.camera.bottom = -6.5;
    sun.shadow.camera.far = 24;
    sun.shadow.normalBias = 0.019;
    sun.shadow.bias = -0.00025;
    sun.shadow.radius = 3;
  }
  const fill = new T.DirectionalLight('#e8edff', 0.64);
  fill.position.set(-2, 4, 0.8);
  scene.add(hemi, sun, fill);
  return sun;
}

function rendererOptions(renderer) {
  renderer.outputColorSpace = T.SRGBColorSpace;
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.98;
}

export function createThumbnails() {
  const renderer = new T.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  rendererOptions(renderer);
  renderer.setSize(200, 156, false);
  const scene = new T.Scene();
  lightRig(scene, false);
  const camera = new T.OrthographicCamera(-1, 1, 0.78, -0.78, 0.01, 25);
  try {
    return Object.fromEntries(catalog.map(template => {
      const item = makeItem(template.id, { elevation: 0 });
      const model = buildModel(item);
      scene.add(model);
      const center = new T.Vector3(0, item.height / 2000, 0);
      const span = Math.max(item.width * 1.15, item.height * 1.2, item.depth * 1.05) / 1000;
      camera.zoom = 1.35 / span;
      camera.position.copy(center).add(new T.Vector3(2.55, 1.62, 3.3));
      camera.lookAt(center);
      camera.updateProjectionMatrix();
      renderer.render(scene, camera);
      const url = renderer.domElement.toDataURL('image/png');
      scene.remove(model);
      disposeModel(model);
      return [template.id, url];
    }));
  } finally {
    renderer.dispose();
    renderer.forceContextLoss();
  }
}

export const Viewport = forwardRef(function Viewport({ project, selected, view, tool, snap, onSelect, onTransform, onZoom }, ref) {
  const holder = useRef(null);
  const graphics = useRef(null);
  const props = useRef(null);
  const [error, setError] = useState(false);
  props.current = { project, selected, view, tool, snap, onSelect, onTransform, onZoom };

  useImperativeHandle(ref, () => ({
    focus() { graphics.current?.renderer.domElement.focus({ preventScroll: true }); },
    zoom(factor) { graphics.current?.zoom(factor); },
    reset() { graphics.current?.frame(); },
    capture(width, height, lighting, angle) {
      const g = graphics.current;
      if (!g) throw new Error('The 3D renderer is unavailable.');
      const { renderer, scene, camera, selection, gizmos, applyRoomVisibility, invalidate } = g;
      const interior = angle === 'Interior';
      const renderCamera = interior ? new T.PerspectiveCamera(55, width / height, 0.05, 100) : camera.clone();
      if (interior) {
        const room = props.current.project.room;
        renderCamera.position.set(room.width * 0.00043, 1.63, room.depth * 0.00045);
        renderCamera.lookAt(-room.width * 0.00012, 1.15, -room.depth * 0.00034);
      } else if (renderCamera.isPerspectiveCamera) {
        if (width / height < camera.aspect) {
          const halfFov = Math.tan(T.MathUtils.degToRad(camera.fov / 2));
          renderCamera.fov = T.MathUtils.radToDeg(2 * Math.atan(halfFov * camera.aspect * height / width));
        }
        renderCamera.aspect = width / height;
      } else {
        const vertical = Math.max(camera.top, camera.right * height / width);
        Object.assign(renderCamera, { top: vertical, bottom: -vertical, left: -vertical * width / height, right: vertical * width / height });
      }
      renderCamera.updateProjectionMatrix();
      const size = renderer.getSize(new T.Vector2());
      const pixelRatio = renderer.getPixelRatio();
      const exposure = renderer.toneMappingExposure;
      const gizmosVisible = gizmos.root.visible;
      try {
        selection.visible = gizmos.root.visible = false;
        applyRoomVisibility(renderCamera);
        scene.background = new T.Color(lighting === 'Soft evening' ? '#c6b8a8' : '#e7e2d8');
        renderer.toneMappingExposure = lighting === 'Soft evening' ? 0.74 : 1.03;
        renderer.setPixelRatio(1);
        renderer.setSize(width, height, false);
        renderer.render(scene, renderCamera);
        return renderer.domElement.toDataURL('image/png');
      } finally {
        scene.background = null;
        renderer.toneMappingExposure = exposure;
        selection.visible = true;
        gizmos.root.visible = gizmosVisible;
        applyRoomVisibility(camera);
        renderer.setPixelRatio(pixelRatio);
        renderer.setSize(size.x, size.y, false);
        invalidate();
      }
    },
  }), []);

  useEffect(() => {
    const host = holder.current;
    let renderer;
    try {
      renderer = new T.WebGLRenderer({ antialias: true, alpha: true });
    } catch {
      setError(true);
      return;
    }
    rendererOptions(renderer);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.65));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = T.PCFShadowMap;
    renderer.shadowMap.autoUpdate = false;
    const canvas = renderer.domElement;
    canvas.tabIndex = 0;
    host.appendChild(canvas);
    const scene = new T.Scene();
    const perspective = new T.PerspectiveCamera(46, 1, 0.05, 100);
    const plan = new T.OrthographicCamera(-1, 1, 1, -1, 0.05, 100);
    const controls = new OrbitControls(perspective, canvas);
    controls.enableDamping = true;
    controls.dampingFactor = 0.16;
    controls.minZoom = minZoom;
    controls.maxZoom = maxZoom;
    controls.mouseButtons.MIDDLE = T.MOUSE.PAN;
    controls.mouseButtons.RIGHT = T.MOUSE.ROTATE;

    const sun = lightRig(scene);
    const ground = new T.Mesh(new T.PlaneGeometry(200, 200), new T.ShadowMaterial({ color: '#675745', opacity: 0.18 }));
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -0.147;
    ground.receiveShadow = true;

    const shell = new T.Group();
    const items = new T.Group();
    const selection = new T.Group();
    const gizmos = createGizmos();
    scene.add(ground, shell, items, selection, gizmos.root);
    const g = {
      renderer, scene, camera: perspective, controls, items, selection, gizmos, walls: [], pendants: [],
      selectedModel: null, selectedItem: null, applyRoomVisibility, invalidate, layoutGizmos, fit, zoom, frame,
      updateSettings, rebuildRoom, rebuildItems, updateSelection,
    };

    let drawFrame = 0;
    let fittedDistance = 0;
    let enclosedHeight = props.current.project.room.height;
    function invalidate() {
      if (!drawFrame) drawFrame = requestAnimationFrame(draw);
    }
    function draw() {
      drawFrame = 0;
      controls.update();
      applyRoomVisibility(g.camera);
      g.camera.updateMatrixWorld();
      layoutGizmos();
      renderer.render(scene, g.camera);
    }
    function applyRoomVisibility(camera) {
      const isPlan = camera.isOrthographicCamera;
      ground.visible = !isPlan;
      for (const fixture of g.pendants) fixture.visible = !isPlan;
      if (sun.castShadow === isPlan) {
        sun.castShadow = !isPlan;
        renderer.shadowMap.needsUpdate = !isPlan;
      }
      for (const wall of g.walls) {
        const visible = wallIsVisible(wall.userData.wall, camera.position, isPlan);
        if (wall.visible === visible) continue;
        wall.visible = visible;
        if (!isPlan) renderer.shadowMap.needsUpdate = true;
      }
    }
    function layoutGizmos() {
      const { selectedModel, selectedItem, camera } = g;
      const { tool } = props.current;
      gizmos.root.visible = Boolean(selectedModel) && (tool === 'move' || tool === 'rotate');
      if (!gizmos.root.visible) return;
      gizmos.root.position.copy(selectedModel.position);
      gizmos.root.position.y += selectedItem.height / 2000;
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
      gizmos.move.scale.setScalar(83 * metersPerPixel);
      const radius = Math.hypot(selectedItem.width, selectedItem.depth) / 2000 + 0.14;
      gizmos.rotate.scale.setScalar(Math.max(radius, 51 * metersPerPixel));
      for (const arrow of gizmos.arrows) arrow.group.visible = arrow.label.visible = !isPlan || arrow.axis !== 'y';
    }
    function reportZoom() {
      const ratio = g.camera.isPerspectiveCamera ? fittedDistance / controls.getDistance() : g.camera.zoom;
      if (ratio > 0) props.current.onZoom(Math.round(ratio * 100));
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
      controls.enableRotate = !isPlan;
      controls.minPolarAngle = isPlan ? 0 : 0.12;
      controls.maxPolarAngle = isPlan ? 0 : Math.PI * 0.49;
      const { tool } = props.current;
      controls.mouseButtons.LEFT = tool === 'pan' ? T.MOUSE.PAN : tool === 'orbit' && !isPlan ? T.MOUSE.ROTATE : null;
      controls.touches.ONE = tool === 'pan' ? T.TOUCH.PAN : tool === 'orbit' && !isPlan ? T.TOUCH.ROTATE : null;
      invalidate();
    }
    const interactions = bindViewportInteractions(g, props);
    g.cancelInteraction = interactions.cancel;

    function frame() {
      interactions.cancel();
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
      controls.enableDamping = true;
      reportZoom();
    }
    function rebuildRoom() {
      interactions.cancel();
      disposeModel(shell);
      shell.clear();
      const { room, staged } = props.current.project;
      const model = buildRoom(room, staged);
      g.walls = model.getObjectsByProperty('name', 'room-wall');
      g.pendants = model.getObjectsByProperty('name', 'pendant');
      shell.add(model);
      renderer.shadowMap.needsUpdate = true;
      if (g.camera.isPerspectiveCamera) {
        const offset = (room.height - enclosedHeight) * 0.00041;
        controls.target.y += offset;
        g.camera.position.y += offset;
      }
      enclosedHeight = room.height;
      fit();
    }
    function rebuildItems() {
      interactions.cancel();
      disposeModel(items);
      items.clear();
      for (const item of props.current.project.items) items.add(buildModel(item));
      renderer.shadowMap.needsUpdate = true;
      invalidate();
    }
    function clearSelection() {
      for (const line of selection.children) {
        line.geometry.dispose();
        line.material.dispose();
      }
      selection.clear();
    }
    function updateSelection() {
      const { project, selected } = props.current;
      interactions.cancelIfSelectionChanged(selected);
      clearSelection();
      const item = project.items.find(item => item.id === selected);
      const model = items.children.find(model => model.userData.itemId === selected);
      g.selectedItem = item;
      g.selectedModel = model;
      if (item && model) {
        const width = (item.width + (item.type === 'island' ? 125 : 26)) / 1000;
        const height = (item.height + 12) / 1000;
        const depth = (item.depth + (item.type === 'island' ? 160 : 35)) / 1000;
        const bounds = new T.BoxGeometry(width, height, depth);
        const outline = new T.LineSegments(new T.EdgesGeometry(bounds), new T.LineBasicMaterial({ color: '#c77546', transparent: true, opacity: 0.8 }));
        bounds.dispose();
        outline.position.set(0, height / 2, item.type === 'island' ? 0.024 : 0);
        selection.add(outline);
        selection.position.copy(model.position);
        selection.rotation.y = model.rotation.y;
      }
      invalidate();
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
      cancelAnimationFrame(drawFrame);
      interactions.dispose();
      controls.dispose();
      for (const object of [shell, items]) disposeModel(object);
      clearSelection();
      gizmos.dispose();
      ground.geometry.dispose();
      ground.material.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      host.removeChild(canvas);
    };
  }, []);

  useEffect(() => graphics.current?.rebuildRoom(), [project.room, project.staged]);
  useEffect(() => graphics.current?.rebuildItems(), [project.items]);
  useEffect(() => graphics.current?.updateSelection(), [project.items, selected]);
  useEffect(() => graphics.current?.frame(), [view, project.id]);
  useEffect(() => {
    const g = graphics.current;
    g?.cancelInteraction();
    g?.updateSettings();
  }, [tool]);

  return <div ref={holder} className={`scene-canvas tool-${tool}`} aria-label={`${view} room design viewport`}>
    {error && <div className="scene-error">WebGL is unavailable in this browser. You can still edit the project and export its cut list.</div>}
  </div>;
});

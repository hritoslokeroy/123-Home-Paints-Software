import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import * as T from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { catalog, makeItem } from './design';
import { buildModel, buildRoom, disposeModel } from './models';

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

export const Viewport = forwardRef(function Viewport({ project, selected, view, tool, snap, onSelect, onMove, onZoom }, ref) {
  const holder = useRef(null);
  const graphics = useRef(null);
  const props = useRef(null);
  const [error, setError] = useState(false);
  props.current = { project, selected, view, tool, snap, onSelect, onMove, onZoom };

  useImperativeHandle(ref, () => ({
    zoom(factor) {
      const g = graphics.current;
      if (!g) return;
      g.camera.zoom = T.MathUtils.clamp(g.camera.zoom * factor, 0.45, 3.2);
      g.camera.updateProjectionMatrix();
      g.invalidate();
      props.current.onZoom(Math.round(g.camera.zoom * 100));
    },
    reset() { graphics.current?.frame(); },
    capture(width, height, lighting, angle) {
      const g = graphics.current;
      if (!g) throw new Error('The 3D renderer is unavailable.');
      const { renderer, scene, camera, selection, invalidate } = g;
      const interior = angle === 'Interior';
      const renderCamera = interior ? new T.PerspectiveCamera(55, width / height, 0.05, 100) : camera.clone();
      if (interior) {
        const room = props.current.project.room;
        renderCamera.position.set(room.width * 0.00043, 1.63, room.depth * 0.00045);
        renderCamera.lookAt(-room.width * 0.00012, 1.15, -room.depth * 0.00034);
      } else {
        const vertical = (camera.top - camera.bottom) / 2;
        renderCamera.left = -vertical * width / height;
        renderCamera.right = vertical * width / height;
      }
      renderCamera.updateProjectionMatrix();
      const size = renderer.getSize(new T.Vector2());
      const pixelRatio = renderer.getPixelRatio();
      const exposure = renderer.toneMappingExposure;
      const pendants = g.shell.getObjectsByProperty('name', 'pendant');
      const showPendants = interior || props.current.view === '3D';
      const previousShadowSetting = g.sun.castShadow;
      try {
        selection.visible = false;
        for (const fixture of pendants) fixture.visible = showPendants;
        g.sun.castShadow = showPendants;
        renderer.shadowMap.needsUpdate = showPendants;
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
        for (const fixture of pendants) fixture.visible = props.current.view === '3D';
        g.sun.castShadow = previousShadowSetting;
        renderer.shadowMap.needsUpdate = previousShadowSetting;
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
    host.appendChild(renderer.domElement);
    const scene = new T.Scene();
    const camera = new T.OrthographicCamera(-1, 1, 1, -1, 0.05, 100);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.16;
    controls.minZoom = 0.45;
    controls.maxZoom = 3.2;
    controls.maxPolarAngle = Math.PI * 0.49;
    controls.minPolarAngle = 0.12;
    controls.mouseButtons = { LEFT: null, MIDDLE: T.MOUSE.PAN, RIGHT: T.MOUSE.ROTATE };
    const sun = lightRig(scene);
    const ground = new T.Mesh(new T.PlaneGeometry(200, 200), new T.ShadowMaterial({ color: '#675745', opacity: 0.18 }));
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -0.147;
    ground.receiveShadow = true;
    scene.add(ground);
    const shell = new T.Group();
    const items = new T.Group();
    const selection = new T.Group();
    scene.add(shell, items, selection);
    let drawFrame = 0;
    const draw = () => {
      drawFrame = 0;
      controls.update();
      renderer.render(scene, camera);
    };
    const invalidate = () => {
      if (!drawFrame) drawFrame = requestAnimationFrame(draw);
    };
    const fit = () => {
      const { clientWidth: w, clientHeight: h } = host;
      if (!w || !h) return;
      const room = props.current.project.room;
      const maxSpan = Math.max(room.width / 5200, room.depth / 4100, room.height / 2670);
      const aspect = w / h;
      const base = props.current.view === '2D' ? Math.max(2.6, 3.15 / aspect) : Math.max(2.69, 3.71 / aspect);
      const vertical = base * maxSpan;
      Object.assign(camera, { left: -vertical * aspect, right: vertical * aspect, top: vertical, bottom: -vertical });
      camera.updateProjectionMatrix();
      renderer.setSize(w, h, false);
      invalidate();
    };
    const frame = () => {
      const plan = props.current.view === '2D';
      camera.zoom = 1;
      camera.up.set(0, 1, 0);
      if (plan) {
        camera.position.set(0, 14, 0.00001);
        controls.target.set(0, 0, 0);
      } else {
        camera.position.set(7.9, 5.75, 9.15);
        controls.target.set(0, 1.0, 0.0);
      }
      controls.update();
      fit();
      props.current.onZoom(100);
    };
    const updateSettings = () => {
      const plan = props.current.view === '2D';
      controls.enableRotate = !plan;
      controls.minPolarAngle = plan ? 0 : 0.12;
      controls.maxPolarAngle = plan ? 0 : Math.PI * 0.49;
      const tool = props.current.tool;
      controls.mouseButtons.LEFT = tool === 'pan' ? T.MOUSE.PAN : tool === 'orbit' && !plan ? T.MOUSE.ROTATE : null;
    };
    const raycaster = new T.Raycaster();
    const coords = new T.Vector2();
    let drag;
    let pointerStart;
    function cast(event) {
      const rect = renderer.domElement.getBoundingClientRect();
      coords.set((event.clientX - rect.left) / rect.width * 2 - 1, -(event.clientY - rect.top) / rect.height * 2 + 1);
      raycaster.setFromCamera(coords, camera);
    }
    const findItem = () => {
      const hit = raycaster.intersectObject(items, true)[0];
      let object = hit?.object;
      while (object && !object.userData.itemId) object = object.parent;
      return object;
    };
    function start(event) {
      if (event.button !== 0 || !['select', 'move'].includes(props.current.tool)) return;
      cast(event);
      const target = findItem();
      pointerStart = { x: event.clientX, y: event.clientY, id: target?.userData.itemId };
      if (props.current.tool !== 'move' || !target) return;
      const point = new T.Vector3();
      const plane = new T.Plane(new T.Vector3(0, 1, 0), -target.position.y);
      if (!raycaster.ray.intersectPlane(plane, point)) return;
      drag = { target, plane, offset: target.position.clone().sub(point), last: target.position.clone(), moved: false };
      renderer.domElement.setPointerCapture(event.pointerId);
      if (props.current.selected !== pointerStart.id) props.current.onSelect(pointerStart.id);
    }
    function move(event) {
      if (!drag) return;
      if (!drag.moved && Math.hypot(event.clientX - pointerStart.x, event.clientY - pointerStart.y) < 4) return;
      cast(event);
      const point = new T.Vector3();
      if (!raycaster.ray.intersectPlane(drag.plane, point)) return;
      const step = props.current.snap ? 0.05 : 0.001;
      const next = point.add(drag.offset);
      const room = props.current.project.room;
      const snapTo = value => Math.round(value / step) * step;
      next.x = T.MathUtils.clamp(snapTo(next.x), -room.width / 2000, room.width / 2000);
      next.z = T.MathUtils.clamp(snapTo(next.z), -room.depth / 2000, room.depth / 2000);
      drag.last = next;
      drag.target.position.copy(next);
      selection.position.copy(next);
      drag.moved = true;
      renderer.shadowMap.needsUpdate = true;
      invalidate();
    }
    function end(event) {
      if (drag?.moved) {
        props.current.onMove(drag.target.userData.itemId, Math.round(drag.last.x * 1000), Math.round(drag.last.z * 1000));
      } else if (pointerStart && Math.hypot(event.clientX - pointerStart.x, event.clientY - pointerStart.y) < 5) {
        props.current.onSelect(pointerStart.id ?? null);
      }
      pointerStart = drag = null;
    }
    function cancel() {
      if (drag) {
        const item = props.current.project.items.find(item => item.id === drag.target.userData.itemId);
        if (item) {
          drag.target.position.set(item.x / 1000, item.elevation / 1000, item.z / 1000);
          selection.position.copy(drag.target.position);
        }
        renderer.shadowMap.needsUpdate = true;
        invalidate();
      }
      pointerStart = drag = null;
    }
    controls.addEventListener('change', () => {
      props.current.onZoom(Math.round(camera.zoom * 100));
      invalidate();
    });
    renderer.domElement.addEventListener('pointerdown', start);
    renderer.domElement.addEventListener('pointermove', move);
    renderer.domElement.addEventListener('pointerup', end);
    renderer.domElement.addEventListener('pointercancel', cancel);
    const observer = new ResizeObserver(fit);
    observer.observe(host);
    graphics.current = { renderer, scene, camera, controls, shell, items, selection, frame, fit, invalidate, updateSettings, ground, sun };
    updateSettings();
    frame();
    return () => {
      graphics.current = null;
      observer.disconnect();
      cancelAnimationFrame(drawFrame);
      controls.dispose();
      for (const object of [shell, items]) disposeModel(object);
      selection.traverse(object => { object.geometry?.dispose(); object.material?.dispose(); });
      ground.geometry.dispose();
      ground.material.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      host.removeChild(renderer.domElement);
    };
  }, []);

  useEffect(() => {
    const g = graphics.current;
    if (!g) return;
    disposeModel(g.shell);
    g.shell.clear();
    g.shell.add(buildRoom(project.room, project.staged));
    for (const fixture of g.shell.getObjectsByProperty('name', 'pendant')) fixture.visible = props.current.view === '3D';
    g.renderer.shadowMap.needsUpdate = true;
    g.fit();
  }, [project.room, project.staged]);

  useEffect(() => {
    const g = graphics.current;
    if (!g) return;
    disposeModel(g.items);
    g.items.clear();
    for (const item of project.items) g.items.add(buildModel(item));
    g.renderer.shadowMap.needsUpdate = true;
    g.invalidate();
  }, [project.items]);

  useEffect(() => {
    const g = graphics.current;
    if (!g) return;
    for (const line of g.selection.children) {
      line.geometry.dispose();
      line.material.dispose();
    }
    g.selection.clear();
    const item = project.items.find(item => item.id === selected);
    if (item) {
      const width = (item.width + (item.type === 'island' ? 125 : 26)) / 1000;
      const height = (item.height + 12) / 1000;
      const depth = (item.depth + (item.type === 'island' ? 160 : 35)) / 1000;
      const bounds = new T.BoxGeometry(width, height, depth);
      const outline = new T.LineSegments(new T.EdgesGeometry(bounds), new T.LineBasicMaterial({ color: '#c77546', transparent: true, opacity: 0.8 }));
      bounds.dispose();
      outline.position.y = height / 2;
      outline.position.z = item.type === 'island' ? 0.024 : 0;
      g.selection.add(outline);
      g.selection.position.set(item.x / 1000, item.elevation / 1000, item.z / 1000);
      g.selection.rotation.y = T.MathUtils.degToRad(item.rotation);
    }
    g.invalidate();
  }, [project.items, selected]);

  useEffect(() => {
    const g = graphics.current;
    if (!g) return;
    g.updateSettings();
    g.frame();
    g.ground.visible = view === '3D';
    g.sun.castShadow = view === '3D';
    g.renderer.shadowMap.needsUpdate = view === '3D';
    for (const fixture of g.shell.getObjectsByProperty('name', 'pendant')) fixture.visible = view === '3D';
    g.invalidate();
  }, [view, project.id]);

  useEffect(() => graphics.current?.updateSettings(), [tool]);

  return <div ref={holder} className={`scene-canvas tool-${tool}`} aria-label={`${view} room design viewport`}>
    {error && <div className="scene-error">WebGL is unavailable in this browser. You can still edit the project and export its cut list.</div>}
  </div>;
});

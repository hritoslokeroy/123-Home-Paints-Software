import * as T from 'three';
import { perspectiveDirection, perspectiveFitDistance } from '../viewport-math.js';

export function prepareRenderCamera(room, width, height, angle, view, viewportCamera) {
  const aspect = width / height;
  let camera;
  if (angle === 'Interior') {
    camera = new T.PerspectiveCamera(55, aspect);
    camera.position.set(room.width * 0.00043, Math.min(1.63, room.height * 0.00078), room.depth * 0.00045);
    camera.lookAt(-room.width * 0.00012, 1.15, -room.depth * 0.00034);
  } else if (viewportCamera) {
    camera = viewportCamera.clone();
    if (camera.isPerspectiveCamera) {
      if (aspect < camera.aspect) {
        const vertical = Math.tan(T.MathUtils.degToRad(camera.fov / 2));
        camera.fov = T.MathUtils.radToDeg(2 * Math.atan(vertical * camera.aspect / aspect));
      }
      camera.aspect = aspect;
    } else {
      const vertical = Math.max(camera.top, camera.right / aspect);
      Object.assign(camera, { top: vertical, bottom: -vertical, left: -vertical * aspect, right: vertical * aspect });
    }
  } else if (view === '2D') {
    const vertical = Math.max(room.depth * 0.00065, room.width * 0.00060 / aspect);
    camera = new T.OrthographicCamera(-vertical * aspect, vertical * aspect, vertical, -vertical);
    camera.position.set(0, 14, 0.00001);
    camera.lookAt(0, 0, 0);
  } else {
    camera = new T.PerspectiveCamera(46, aspect);
    const target = new T.Vector3(0, room.height * 0.00041, 0);
    const distance = perspectiveFitDistance(room, perspectiveDirection, camera.fov, aspect);
    camera.position.copy(target).addScaledVector(perspectiveDirection, distance);
    camera.lookAt(target);
  }
  camera.updateMatrixWorld();
  const matrix = camera.matrixWorld.elements;
  const vertical = camera.isOrthographicCamera ? camera.top / camera.zoom
    : Math.tan(T.MathUtils.degToRad(camera.getEffectiveFOV() / 2));
  return {
    plan: Boolean(camera.isOrthographicCamera),
    eye: camera.position.toArray(),
    right: matrix.slice(0, 3),
    up: matrix.slice(4, 7),
    forward: matrix.slice(8, 11).map(value => -value),
    halfWidth: vertical * aspect,
    halfHeight: vertical,
  };
}

import * as T from 'three';

const up = new T.Vector3(0, 1, 0);
const axes = [
  { axis: 'x', field: 'x', direction: new T.Vector3(1, 0, 0), color: '#d74745' },
  { axis: 'y', field: 'elevation', direction: up, color: '#328746' },
  { axis: 'z', field: 'z', direction: new T.Vector3(0, 0, 1), color: '#2b72cf' },
];

function overlay(mesh) {
  mesh.renderOrder = 10;
  return mesh;
}

function axisLabel(axis, color) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const context = canvas.getContext('2d');
  context.beginPath();
  context.arc(32, 32, 27, 0, 2 * Math.PI);
  context.fillStyle = '#fffdf8';
  context.fill();
  context.lineWidth = 4;
  context.strokeStyle = color;
  context.stroke();
  context.fillStyle = color;
  context.font = 'bold 34px Arial, sans-serif';
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.fillText(axis.toUpperCase(), 32, 34);
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  const sprite = overlay(new T.Sprite(new T.SpriteMaterial({ map, depthTest: false, depthWrite: false, toneMapped: false })));
  sprite.scale.set(0.23, 0.23, 1);
  return sprite;
}

export function createGizmos() {
  const root = new T.Group();
  const move = new T.Group();
  const rotate = new T.Group();
  root.add(move, rotate);
  const hitMaterial = new T.MeshBasicMaterial({ visible: false });
  const arrows = axes.map(axis => {
    const group = new T.Group();
    group.quaternion.setFromUnitVectors(up, axis.direction);
    const material = new T.MeshBasicMaterial({ color: axis.color, depthTest: false, depthWrite: false, toneMapped: false });
    const shaft = overlay(new T.Mesh(new T.CylinderGeometry(0.021, 0.021, 0.73, 12), material));
    shaft.position.y = 0.385;
    const tip = overlay(new T.Mesh(new T.ConeGeometry(0.077, 0.23, 20), material));
    tip.position.y = 0.86;
    const hit = new T.Mesh(new T.CylinderGeometry(0.115, 0.115, 1.13, 12), hitMaterial);
    hit.position.y = 0.69;
    hit.userData.handle = axis;
    group.add(shaft, tip, hit);
    const label = axisLabel(axis.axis, axis.color);
    label.position.copy(axis.direction).multiplyScalar(1.15);
    group.name = 'move-' + axis.axis;
    move.add(group, label);
    return { group, label, hit, ...axis };
  });
  const ringColor = '#328746';
  const material = new T.MeshBasicMaterial({ color: ringColor, depthTest: false, depthWrite: false, toneMapped: false });
  const ring = overlay(new T.Mesh(new T.TorusGeometry(1, 0.018, 10, 96), material));
  const ringHit = new T.Mesh(new T.TorusGeometry(1, 0.075, 8, 96), hitMaterial);
  ring.rotation.x = ringHit.rotation.x = Math.PI / 2;
  ringHit.userData.handle = { axis: 'rotate' };
  const grip = overlay(new T.Mesh(new T.SphereGeometry(0.06, 16, 12), material));
  grip.position.z = 1;
  rotate.add(ring, ringHit, grip);

  function selectHandle(raycaster) {
    if (!root.visible) return null;
    const targets = move.visible ? arrows.filter(arrow => arrow.group.visible).map(arrow => arrow.hit)
      : rotate.visible ? [ringHit] : [];
    return raycaster.intersectObjects(targets)[0]?.object.userData.handle ?? null;
  }

  function dispose() {
    const materials = new Set();
    root.traverse(object => {
      object.geometry?.dispose();
      if (object.material) materials.add(object.material);
    });
    for (const material of materials) {
      material.map?.dispose();
      material.dispose();
    }
  }

  return { root, move, rotate, arrows, selectHandle, dispose };
}

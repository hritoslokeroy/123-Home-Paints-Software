import { BufferGeometry, EdgesGeometry, Float32BufferAttribute, LineSegments, Vector3 } from 'three';

const sourceEdges = new WeakMap();

function edgePositions(geometry) {
  if (!sourceEdges.has(geometry)) {
    const edges = new EdgesGeometry(geometry, 25);
    sourceEdges.set(geometry, edges.getAttribute('position'));
  }
  return sourceEdges.get(geometry);
}

export function addMeshEdges(mesh, material) {
  const geometry = new BufferGeometry().setAttribute('position', edgePositions(mesh.geometry));
  const overlay = new LineSegments(geometry, material);
  overlay.raycast = () => {};
  mesh.add(overlay);
  return overlay;
}

export function addModelEdges(model, material) {
  const overlays = [];
  const point = new Vector3();
  model.traverse(group => {
    if (!group.isGroup) return;
    const vertices = [];
    for (const mesh of group.children) {
      if (!mesh.isMesh || !mesh.visible) continue;
      const positions = edgePositions(mesh.geometry);
      mesh.updateMatrix();
      for (let i = 0; i < positions.count; i++) {
        point.fromBufferAttribute(positions, i).applyMatrix4(mesh.matrix);
        vertices.push(point.x, point.y, point.z);
      }
    }
    if (!vertices.length) return;
    const geometry = new BufferGeometry().setAttribute('position', new Float32BufferAttribute(vertices, 3));
    const overlay = new LineSegments(geometry, material);
    overlay.raycast = () => {};
    group.add(overlay);
    overlays.push(overlay);
  });
  return overlays;
}

import * as T from 'three';
import { buildModel, buildRoom, disposeModel, renderGeometry, roomWindow } from '../models.js';
import { wallIsVisible } from '../viewport-math.js';

function areaLight(center, across, along, normal, radiance) {
  return { center, across, along, normal, radiance, area: 4 * Math.hypot(...across) * Math.hypot(...along) };
}

function sceneLighting(room, opening, inside, evening, plan) {
  const w = room.width / 1000, d = room.depth / 1000, h = room.height / 1000;
  const down = [0, -1, 0];
  const mainHeight = inside ? h - 0.12 : h + 0.65;
  const lights = [
    areaLight([w * 0.23, mainHeight, d * 0.27], [w * 0.32, 0, 0], [0, 0, d * 0.24], down,
      evening ? [0.85, 0.64, 0.47] : [2.8, 2.60, 2.35]),
    areaLight([-w * 0.20, mainHeight - 0.08, -d * 0.22], [w * 0.24, 0, 0], [0, 0, d * 0.19], down,
      evening ? [0.47, 0.56, 0.82] : [1.08, 1.25, 1.58]),
  ];
  if (opening) {
    lights.push(areaLight([opening.x, opening.y, opening.z + 0.007], [opening.width * 0.47, 0, 0],
      [0, opening.height * 0.47, 0], [0, 0, 1], evening ? [0.75, 0.94, 1.5] : [7.4, 7.9, 8.7]));
    if (evening && !plan) for (const x of [-0.40, 0.81]) {
      lights.push(areaLight([x, h - 0.594, -0.065], [0.14, 0, 0], [0, 0, 0.14], down, [49, 30, 14]));
    }
  }
  return {
    lights,
    sky: evening ? [0.30, 0.39, 0.56] : [0.78, 0.88, 1.03],
    ground: evening ? [0.19, 0.15, 0.13] : [0.26, 0.24, 0.21],
    backdrop: evening ? [0.32, 0.30, 0.28] : [0.58, 0.53, 0.46],
    halfRoomWidth: w / 2,
    halfRoomDepth: d / 2,
    exposure: inside ? 1.07 : 0.88,
  };
}

function packMeshes(group, evening) {
  const meshes = [];
  let vertexCount = 0, triangleCount = 0;
  group.traverseVisible(mesh => {
    if (!mesh.isMesh) return;
    const geometry = renderGeometry(mesh);
    const positions = geometry.getAttribute('position');
    meshes.push({ mesh, geometry });
    vertexCount += positions.count;
    triangleCount += (geometry.index?.count ?? positions.count) / 3;
  });
  if (triangleCount > 1_200_000) throw new Error('This project has too much geometry for the CPU renderer.');

  const positions = new Float32Array(vertexCount * 3);
  const normals = new Float32Array(vertexCount * 3);
  const uv = new Float32Array(vertexCount * 2);
  const triangles = new Uint32Array(triangleCount * 3);
  const materialIndices = new Uint16Array(triangleCount);
  const materials = [];
  const textures = new Map();
  const materialIds = new Map();
  const vertex = new T.Vector3(), normalMatrix = new T.Matrix3();
  let vertexOffset = 0, triangleOffset = 0;

  for (const { mesh, geometry } of meshes) {
    const material = mesh.material;
    if (!materialIds.has(material)) {
      const map = material.map;
      if (map && !textures.has(map)) {
        const canvas = map.image;
        const pixels = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
        textures.set(map, {
          pixels, width: canvas.width, height: canvas.height, repeat: map.repeat.toArray(),
          wrapX: map.wrapS === T.RepeatWrapping, wrapY: map.wrapT === T.RepeatWrapping,
        });
      }
      materialIds.set(material, materials.length);
      materials.push({
        color: material.color.toArray(),
        roughness: Math.max(0.19, material.roughness ?? 1),
        metalness: material.metalness ?? 0,
        emission: material.isMeshBasicMaterial ? (evening ? 0.48 : 1.48) : 0,
        map: textures.get(map),
        studioFloor: Boolean(mesh.userData.studioFloor),
      });
    }
    const localPositions = geometry.getAttribute('position');
    const localNormals = geometry.getAttribute('normal');
    const texcoords = geometry.getAttribute('uv');
    normalMatrix.getNormalMatrix(mesh.matrixWorld);
    for (let i = 0; i < localPositions.count; i++) {
      const index = vertexOffset + i;
      vertex.fromBufferAttribute(localPositions, i).applyMatrix4(mesh.matrixWorld).toArray(positions, index * 3);
      vertex.fromBufferAttribute(localNormals, i).applyMatrix3(normalMatrix).normalize().toArray(normals, index * 3);
      uv[index * 2] = texcoords?.getX(i) ?? 0;
      uv[index * 2 + 1] = texcoords?.getY(i) ?? 0;
    }
    const index = geometry.index;
    const count = (index?.count ?? localPositions.count) / 3;
    const materialId = materialIds.get(material);
    for (let i = 0; i < count; i++) {
      const start = (triangleOffset + i) * 3;
      for (let c = 0; c < 3; c++) triangles[start + c] = vertexOffset + (index ? index.getX(i * 3 + c) : i * 3 + c);
      materialIndices[triangleOffset + i] = materialId;
    }
    triangleOffset += count;
    vertexOffset += localPositions.count;
  }
  return { positions, normals, uv, triangles, materialIndices, materials };
}

export function buildRenderScene(project, camera, lighting) {
  const { room, staged, items } = project;
  const studio = new T.Group();
  const shell = buildRoom(room, staged);
  const eye = { x: camera.eye[0], z: camera.eye[2] };
  const inside = !camera.plan && Math.abs(eye.x) < room.width / 2000 && Math.abs(eye.z) < room.depth / 2000
    && camera.eye[1] < room.height / 1000;
  for (const wall of shell.getObjectsByProperty('name', 'room-wall')) {
    wall.visible = wallIsVisible(wall.userData.wall, eye, camera.plan);
  }
  for (const pendant of shell.getObjectsByProperty('name', 'pendant')) pendant.visible = !camera.plan;
  studio.add(shell);
  for (const item of items) studio.add(buildModel(item));
  const ground = new T.Mesh(new T.PlaneGeometry(100, 100), new T.MeshStandardMaterial({ color: '#bdb4a6', roughness: 1 }));
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.148;
  ground.userData.studioFloor = true;
  studio.add(ground);
  let ceiling;
  if (inside) {
    ceiling = new T.Mesh(new T.BoxGeometry(room.width / 1000, 0.06, room.depth / 1000),
      new T.MeshStandardMaterial({ color: '#efeadf', roughness: 0.91 }));
    ceiling.position.y = room.height / 1000 + 0.03;
    studio.add(ceiling);
  }
  studio.updateMatrixWorld(true);
  const evening = lighting === 'Soft evening';
  try {
    const packed = packMeshes(studio, evening);
    return { ...packed, lighting: sceneLighting(room, roomWindow(room, staged), inside, evening, camera.plan) };
  } finally {
    disposeModel(studio);
    ground.material.dispose();
    ceiling?.material.dispose();
  }
}

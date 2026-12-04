import * as T from 'three';
import { catalogById } from '../design.js';
import { fittedGranite } from '../granite-build.js';
import { buildModel, buildRoom, disposeModel, prepareLaminateTextures, renderGeometry } from '../models.js';
import { insideRoom, wallIsVisible } from '../viewport-math.js';
import { addArchitecturalFixtures, areaLight, litSurface, underCabinetLights } from './fixtures.js';
import { surfaceDetails } from './materials.js';
import gardenImage from './garden.webp?inline';

async function gardenTexture() {
  // Decode the bundled image in the worker without making a network request.
  const bytes = Uint8Array.from(atob(gardenImage.slice(gardenImage.indexOf(',') + 1)), character => character.charCodeAt(0));
  const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/webp' }));
  const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
  canvas.getContext('2d').drawImage(bitmap, 0, 0);
  bitmap.close();
  const texture = new T.CanvasTexture(canvas);
  texture.colorSpace = T.SRGBColorSpace;
  return texture;
}

function sceneLighting(room, windowViews, inside, evening, architectural) {
  const w = room.width / 1000, d = room.depth / 1000, h = room.height / 1000;
  const down = [0, -1, 0];
  const mainHeight = inside ? h - (architectural ? 0.17 : 0.12) : h + 0.65;
  const lights = [
    areaLight([w * 0.23, mainHeight, d * 0.27], [w * 0.32, 0, 0], [0, 0, d * 0.24], down,
      evening ? [0.85, 0.64, 0.47] : architectural ? [2.36, 2.24, 2.1] : [2.8, 2.60, 2.35]),
    areaLight([-w * 0.20, mainHeight - 0.08, -d * 0.22], [w * 0.24, 0, 0], [0, 0, d * 0.19], down,
      evening ? [0.47, 0.56, 0.82] : [1.08, 1.25, 1.58]),
  ];
  for (const { parent: frame, userData: { opening } } of windowViews) {
    const normal = frame.getWorldDirection(new T.Vector3());
    const center = frame.getWorldPosition(new T.Vector3()).addScaledVector(normal, 0.007);
    const across = new T.Vector3(normal.z, 0, -normal.x).multiplyScalar(opening.width * 0.47);
    const window = areaLight(center.toArray(), across.toArray(), [0, opening.height * 0.47, 0], normal.toArray(),
      evening ? [0.75, 0.94, 1.5] : [7.4, 7.9, 8.7]);
    lights.push({ ...window, paired: true });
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

  function registerMaterial(material, studioFloor) {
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
        emission: material.isMeshBasicMaterial ? (evening ? 0.48 : 1.48)
          : material.userData.reflectedEmission ? material.emissiveIntensity : 0,
        reflectedEmission: material.isMeshBasicMaterial ? (evening ? 1.12 : 6.1) : material.userData.reflectedEmission,
        coveReceiver: material.userData.coveReceiver,
        surface: surfaceDetails[material.userData.renderSurface],
        map: textures.get(map),
        studioFloor,
      });
    }
    return materialIds.get(material);
  }

  for (const { mesh, geometry } of meshes) {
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
    const split = Array.isArray(mesh.material);
    const segments = split ? geometry.groups : [{ start: 0, count: index?.count ?? localPositions.count }];
    for (const { start, count, materialIndex } of segments) {
      const material = split ? mesh.material[materialIndex] : mesh.material;
      const materialId = registerMaterial(material, Boolean(mesh.userData.studioFloor));
      for (let i = start; i < start + count; i += 3) {
        for (let c = 0; c < 3; c++) triangles[triangleOffset * 3 + c] = vertexOffset + (index ? index.getX(i + c) : i + c);
        materialIndices[triangleOffset++] = materialId;
      }
    }
    vertexOffset += localPositions.count;
  }
  return { positions, normals, uv, triangles, materialIndices, materials };
}

export async function buildRenderScene(project, camera, lighting) {
  const { room, staged, items } = project;
  await prepareLaminateTextures(items);
  const evening = lighting === 'Soft evening';
  const architectural = lighting === 'Architectural' && !camera.plan;
  const studio = new T.Group();
  const shell = buildRoom(room, staged);
  const eye = { x: camera.eye[0], y: camera.eye[1], z: camera.eye[2] };
  const inside = !camera.plan && insideRoom(room, eye);
  for (const wall of shell.getObjectsByProperty('name', 'room-wall')) {
    wall.visible = wallIsVisible(wall.userData.wall, eye, camera.plan);
  }
  for (const pendant of shell.getObjectsByProperty('name', 'pendant')) pendant.visible = !camera.plan;
  for (const beam of shell.getObjectsByProperty('name', 'ceiling-beam')) beam.visible = !camera.plan;
  studio.add(shell);
  const { covers, holes } = fittedGranite(items, catalogById);
  for (const item of items) studio.add(buildModel(item, { slab: covers.get(item.id), holes: holes.get(item.id) }));
  const ground = new T.Mesh(new T.PlaneGeometry(100, 100), new T.MeshStandardMaterial({ color: '#bdb4a6', roughness: 1 }));
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.148;
  ground.userData.studioFloor = true;
  studio.add(ground);
  const ceiling = shell.getObjectByName('room-ceiling');
  if (ceiling) {
    ceiling.visible = inside;
    if (inside) ceiling.material = ceiling.material.clone();
  }
  try {
    const windowViews = shell.getObjectsByProperty('name', 'window-view');
    if (!camera.plan && windowViews.some(view => view.parent.parent.visible)) windowViews[0].material.map = await gardenTexture();
    const illumination = sceneLighting(room, windowViews, inside, evening, architectural);
    if (architectural) {
      const { lights, cove } = addArchitecturalFixtures(studio, project, inside, ceiling);
      illumination.lights.push(...lights);
      illumination.cove = cove;
    }
    if ((architectural || evening) && !camera.plan) {
      const diffusers = shell.getObjectsByProperty('name', 'pendant-diffuser');
      if (diffusers.length) {
        const color = evening ? [49, 30, 14] : [15, 10.2, 5.2];
        const material = litSurface(color, evening ? 5 : 3.1);
        for (const diffuser of diffusers) {
          diffuser.material = material;
          const { x, y, z } = diffuser.position;
          const light = areaLight([x, y - 0.0064, z], [0.144, 0, 0], [0, 0, 0.144], [0, -1, 0], color);
          illumination.lights.push({ ...light, paired: true });
        }
      }
    }
    studio.updateMatrixWorld(true);
    illumination.lights.push(...underCabinetLights(studio, camera.plan));
    const packed = packMeshes(studio, evening);
    return { ...packed, lighting: illumination };
  } finally {
    disposeModel(studio);
    const fixtures = new Set();
    studio.traverse(mesh => {
      if (mesh.material?.userData?.renderFixture) fixtures.add(mesh.material);
    });
    for (const material of fixtures) material.dispose();
    ground.material.dispose();
    if (inside) ceiling?.material.dispose();
  }
}

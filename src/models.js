import * as T from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { catalogById, finishById } from './design.js';
import { cabinetBelowSlab, graniteOutline } from './granite-build.js';
import { cabinetParts, partOffset } from './cabinet-parts.js';
import { laminateAssetUrl, laminateTileSize } from './laminates.js';
import { beamFootprint, perimeterRun, roomStructure, roomWindows, visibleRoomWindow, windowMargin, windowTemplates } from './room-structure.js';
import { countertopMaterials, floorMaterials, wallTileLayouts, wallTilesFor, wallTileTextures } from './surface-options.js';
import { modelEuler } from './viewport-math.js';

const materials = new Map();
const textures = new Map();
const laminateAtlases = new Map();
const laminateLoads = new Map();
const tilePreviews = new Map();
const granitePreviews = new Map();
const up = new T.Vector3(0, 1, 0);
const unitBox = new T.BoxGeometry();
const finishedBoxes = new Map();
const roundedBox = new RoundedBoxGeometry(1, 1, 1, 2, 0.025);
const renderRoundedBox = new RoundedBoxGeometry(1, 1, 1, 1, 0.025);
// The open channel faces out from the fascia, and the tabs wrap the top edge.
const handleSection = new T.Shape([
  [-8, 0], [-8, 1.8], [12, 1.8], [15, 0], [15, -4.5], [11.5, -4.5],
  [11.5, -1.7], [2.2, -1.7], [2.2, -19], [11.5, -19], [11.5, -14], [15, -14],
  [15, -21], [12, -23], [-6, -23], [-6, -20], [-0.5, -20], [-0.5, 0],
].map(([depth, height]) => new T.Vector2(depth / 1000, height / 1000)));
const gProfileGeometry = new T.ExtrudeGeometry(handleSection, { depth: 1, bevelEnabled: false })
  .rotateY(-Math.PI / 2)
  .translate(0.5, 0, 0);
const standard = (color, roughness = 0.78, metalness = 0) => {
  const key = [color, roughness, metalness].join(':');
  if (!materials.has(key)) materials.set(key, new T.MeshStandardMaterial({ color, roughness, metalness }));
  return materials.get(key);
};

function textureCanvas(width, height) {
  if (typeof document === 'undefined') return new OffscreenCanvas(width, height);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

function grain(light, dark, plank = false) {
  const key = [light, dark, plank].join(':');
  if (textures.has(key)) return textures.get(key);
  const canvas = textureCanvas(512, 512);
  const ctx = canvas.getContext('2d');
  let seed = 171;
  const rand = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
  ctx.fillStyle = light;
  ctx.fillRect(0, 0, 512, 512);
  if (plank) {
    for (let x = 0; x < 512; x += 64) {
      ctx.globalAlpha = rand() * 0.22 + 0.03;
      ctx.fillStyle = dark;
      ctx.fillRect(x, 0, 64, 512);
      ctx.globalAlpha = 0.4;
      ctx.fillRect(x, 0, 1, 512);
      ctx.fillRect(x, (x * 5 + 89) % 512, 64, 1);
    }
  }
  for (let i = 0; i < 1200; i++) {
    ctx.globalAlpha = rand() * (plank ? 0.13 : 0.20);
    ctx.strokeStyle = i % 4 ? dark : '#f8dfb8';
    ctx.lineWidth = rand() * 0.95 + 0.25;
    const x = rand() * 512;
    const y = rand() * 620 - 90;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.bezierCurveTo(x + rand() * 6 - 3, y + 34, x + rand() * 5 - 2, y + 71, x + rand() * 5 - 2, y + 135);
    ctx.stroke();
  }
  const texture = new T.CanvasTexture(canvas);
  texture.colorSpace = T.SRGBColorSpace;
  texture.wrapS = texture.wrapT = T.RepeatWrapping;
  texture.anisotropy = 8;
  textures.set(key, texture);
  return texture;
}

function wood(finish) {
  if (!materials.has(finish)) {
    const [light, dark] = {
      walnut: ['#815538', '#422713'], plywood: ['#d9ba93', '#987452'],
    }[finish] ?? ['#ba8d61', '#755137'];
    const material = new T.MeshStandardMaterial({ map: grain(light, dark), roughness: 0.79 });
    material.userData.previewColor = light;
    materials.set(finish, material);
  }
  return materials.get(finish);
}

function finishMaterial(id) {
  const finish = finishById[id];
  let material;
  if (finish.kind === 'laminate') {
    if (!materials.has(id)) materials.set(id, new T.MeshStandardMaterial({ color: finish.color, roughness: finish.roughness }));
    material = materials.get(id);
  } else if (finish.kind === 'wood') {
    material = wood(id);
  } else {
    material = standard(finish.color, 0.59);
    material.userData.renderSurface = 'satin';
  }
  material.userData.finishId = id;
  return material;
}

function loadLaminateAtlas(file) {
  if (!laminateAtlases.has(file)) {
    const request = fetch(new URL(laminateAssetUrl(file), globalThis.location.href)).then(async response => {
      if (!response.ok) throw new Error('A bundled laminate image could not be opened.');
      return createImageBitmap(await response.blob());
    }).catch(error => {
      laminateAtlases.delete(file);
      throw error;
    });
    laminateAtlases.set(file, request);
  }
  return laminateAtlases.get(file);
}

export async function prepareLaminateTextures(items) {
  const ids = new Set();
  for (const item of items) {
    ids.add(item.finish);
    ids.add(item.cabinetOptions?.internalFinish);
    ids.add(item.cabinetOptions?.externalFinish);
    for (const part of Object.values(item.partEdits ?? {})) ids.add(part.externalFinish);
  }
  const pending = [];
  for (const id of ids) {
    const preview = finishById[id]?.preview;
    if (!preview) continue;
    if (!laminateLoads.has(id)) {
      const task = loadLaminateAtlas(preview.file).then(atlas => {
        const size = laminateTileSize;
        const canvas = textureCanvas(size, size);
        canvas.getContext('2d').drawImage(atlas, preview.column * size, preview.row * size, size, size, 0, 0, size, size);
        const map = new T.CanvasTexture(canvas);
        map.colorSpace = T.SRGBColorSpace;
        map.anisotropy = 4;
        const material = finishMaterial(id);
        material.color.set(0xffffff);
        material.map = map;
        material.needsUpdate = true;
      }).catch(error => {
        laminateLoads.delete(id);
        throw error;
      });
      laminateLoads.set(id, task);
    }
    pending.push(laminateLoads.get(id));
  }
  await Promise.all(pending);
}

function finishedBox(exteriorFace) {
  if (!finishedBoxes.has(exteriorFace)) {
    const faces = ['right', 'left', 'top', 'bottom', 'front', 'back'];
    const inside = [], outside = [];
    for (const { start, count, materialIndex } of unitBox.groups) {
      const face = faces[materialIndex];
      const exterior = exteriorFace === 'fascia' ? face !== 'back' : face === exteriorFace;
      const indices = exterior ? outside : inside;
      for (let i = start; i < start + count; i++) indices.push(unitBox.index.getX(i));
    }
    const geometry = unitBox.clone();
    geometry.setIndex([...inside, ...outside]);
    geometry.clearGroups();
    geometry.addGroup(0, inside.length, 0);
    geometry.addGroup(inside.length, outside.length, 1);
    finishedBoxes.set(exteriorFace, geometry);
  }
  return finishedBoxes.get(exteriorFace);
}

function countertopMaterial(id) {
  if (!materials.has(id)) {
    const { color, grains } = countertopMaterials[id];
    const granite = id !== 'quartz';
    const size = granite ? 384 : 256;
    const canvas = textureCanvas(size, size);
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, size, size);
    for (let i = 0; i < (granite ? 9200 : 3100); i++) {
      ctx.fillStyle = grains[(i % 7 ? i : 0) % grains.length];
      ctx.fillRect((i * 111.31) % size, (i * 73.17) % size, i % (granite ? 5 : 2) + 0.4, i % 3 + 0.3);
    }
    const map = new T.CanvasTexture(canvas);
    map.colorSpace = T.SRGBColorSpace;
    const material = new T.MeshStandardMaterial({ map, roughness: granite ? 0.23 : 0.36 });
    material.userData.renderSurface = granite ? 'granite' : 'quartz';
    material.userData.previewColor = color;
    materials.set(id, material);
  }
  return materials.get(id);
}

export function granitePreview(id) {
  if (!granitePreviews.has(id)) granitePreviews.set(id, countertopMaterial(id).map.image.toDataURL());
  return granitePreviews.get(id);
}

function box(group, w, h, d, x, y, z, mat, soft = false) {
  const mesh = new T.Mesh(soft ? roundedBox : unitBox, mat);
  mesh.scale.set(w, h, d);
  mesh.position.set(x, y, z);
  mesh.castShadow = mesh.receiveShadow = true;
  group.add(mesh);
  return mesh;
}

function radial(group, top, bottom, h, x, y, z, mat, edges = 24) {
  const mesh = new T.Mesh(new T.CylinderGeometry(top, bottom, h, edges), mat);
  mesh.position.set(x, y, z);
  mesh.castShadow = mesh.receiveShadow = true;
  group.add(mesh);
  return mesh;
}

function tube(group, points, radius, mat) {
  const curve = new T.CatmullRomCurve3(points.map(point => new T.Vector3(...point)));
  const mesh = new T.Mesh(new T.TubeGeometry(curve, points.length === 2 ? 1 : 20, radius, 8, false), mat);
  mesh.castShadow = true;
  group.add(mesh);
  return mesh;
}

const m = value => value / 1000;

function cutoutPanel(group, size, cutout, material) {
  const [w, h, d] = size.map(m);
  const [sinkW, sinkD, x, z] = cutout.map(m);
  const left = x - sinkW / 2, right = x + sinkW / 2;
  const back = z - sinkD / 2, front = z + sinkD / 2;
  box(group, w / 2 + left, h, d, (left - w / 2) / 2, 0, 0, material);
  box(group, w / 2 - right, h, d, (right + w / 2) / 2, 0, 0, material);
  box(group, sinkW, h, d / 2 + back, x, 0, (back - d / 2) / 2, material);
  box(group, sinkW, h, d / 2 - front, x, 0, (front + d / 2) / 2, material);
}

function addUnderCabinetStrip(bottom, part) {
  const [w, h, d] = part.size.map(m);
  const width = w * 0.88, depth = Math.min(0.032, d * 0.75);
  const radiance = [44, 24, 10.5];
  if (!materials.has('cabinet-strip')) {
    const color = new T.Color(...radiance.map(value => value / radiance[0]));
    const led = new T.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 5.5 });
    led.userData.reflectedEmission = radiance[0];
    materials.set('cabinet-strip', led);
  }
  const z = d / 2 - Math.min(0.045, d * 0.22);
  box(bottom, width + 0.008, 0.006, depth + 0.006, 0, -h / 2 - 0.002, z, standard('#b7aaa0', 0.46, 0.4));
  const strip = new T.Mesh(new T.PlaneGeometry(width, depth), materials.get('cabinet-strip'));
  strip.name = 'under-cabinet-strip';
  strip.userData.emitter = { width, depth, radiance };
  strip.position.set(0, -h / 2 - 0.0054, z);
  strip.rotation.x = Math.PI / 2;
  bottom.add(strip);
}

const cabinetInsideFaces = {
  'side-left': 'right', 'side-right': 'left', back: 'front', top: 'bottom', bottom: 'top',
  'top-rail-front': ['bottom', 'back'], 'top-rail-back': ['bottom', 'front'],
};

function cabinetInsideFace(part) {
  if (part.interiorFace) return part.interiorFace;
  if (part.id.startsWith('shelf-')) return ['top', 'bottom'];
  if (part.id.startsWith('divider-')) return ['left', 'right'];
  if (part.id.startsWith('drawer-')) {
    if (part.id.endsWith('-bottom')) return 'top';
    if (part.id.endsWith('-left')) return 'right';
    if (part.id.endsWith('-right')) return 'left';
    if (part.id.endsWith('-back')) return 'front';
    if (part.id.endsWith('-front')) return 'back';
  }
  return cabinetInsideFaces[part.id];
}

function buildCabinet(root, item, template, body, covered) {
  const groups = new Map();
  const casework = template.caseFinish ? standard(finishById[template.caseFinish].color, 0.59) : body;
  const plywood = standard('#b8a487', 0.70);
  const dark = standard('#2a2b23');
  const brass = standard('#ab8150', 0.38, 0.55);
  const metal = standard('#9b9990', 0.31, 0.58);
  const partMaterials = { plywood, dark, metal, skirting: template.skirtingFinish ? wood(template.skirtingFinish) : undefined };
  const { externalFinish, internalFinish } = item.cabinetOptions ?? {};
  const exterior = externalFinish ? finishMaterial(externalFinish) : null;
  const interior = internalFinish ? finishMaterial(internalFinish) : null;

  function buildBoard(group, part, baseMaterial) {
    const inner = part.cut && interior ? interior : baseMaterial;
    const outer = part.externalFinish ? finishMaterial(part.externalFinish) : exterior ?? baseMaterial;
    if (part.cutout) {
      cutoutPanel(group, part.size, part.cutout, inner);
      return;
    }
    const split = part.exteriorFace && part.exteriorFace !== 'all' && inner !== outer;
    const material = part.exteriorFace === 'all' ? outer : split ? [inner, outer] : inner;
    const mesh = box(group, ...part.size.map(m), m(part.center ?? 0), 0, m(part.centerZ ?? 0), material);
    const interiorFace = cabinetInsideFace(part);
    if (interiorFace) mesh.userData.interiorFace = interiorFace;
    if (split) mesh.geometry = finishedBox(part.exteriorFace);
  }

  for (const part of cabinetParts(item, template)) {
    const group = new T.Group();
    group.name = part.id;
    const origin = new T.Vector3(...part.position.map(m));
    const offset = part.parametric ? { x: 0, y: 0, z: 0 } : partOffset(item, part.id);
    const baseYaw = part.yaw ?? 0;
    const edit = part.parametric ? undefined : item.partEdits?.[part.id];
    group.userData = { itemId: item.id, partId: part.id, partOrigin: origin, baseYaw, scalePart: part,
      frontId: part.style === 'slab' ? part.id : part.frontId };
    group.position.set(origin.x + m(offset.x), origin.y + m(offset.y), origin.z + m(offset.z));
    group.rotation.copy(modelEuler({ ...edit, rotation: baseYaw + (edit?.rotation ?? 0) }));
    (groups.get(part.parent) ?? root).add(group);
    groups.set(part.id, group);

    switch (part.style) {
      case 'slab':
        buildBoard(group, part, body);
        break;
      case 'g-profile': {
        const profile = new T.Mesh(gProfileGeometry, standard(part.color, 0.34, 0.72));
        profile.scale.x = m(part.length);
        if (part.inverted) profile.rotation.z = Math.PI;
        profile.castShadow = profile.receiveShadow = true;
        group.add(profile);
        break;
      }
      case 'handle': {
        const length = m(part.length);
        const material = standard(part.color, 0.38, 0.55);
        box(group, length, 0.011, 0.012, 0, 0, 0.022, material, true);
        for (const sign of [-1, 1]) box(group, 0.007, 0.007, 0.022, sign * length * 0.34, 0, 0.012, material);
        break;
      }
      case 'countertop': {
        if (covered) break;
        const material = countertopMaterial(part.material);
        if (part.cutout) cutoutPanel(group, part.size, part.cutout, material);
        else box(group, ...part.size.map(m), 0, 0, 0, material);
        break;
      }
      case 'sink-bowl': {
        const w = m(part.sinkW), d = m(part.sinkD);
        for (const sign of [-1, 1]) {
          box(group, 0.015, 0.1, d, sign * w / 2, 0, 0, metal);
          box(group, w, 0.10, 0.015, 0, 0, sign * d / 2, metal);
        }
        box(group, w, 0.015, d, 0, -0.056, 0, metal);
        radial(group, 0.035, 0.035, 0.01, 0, -0.047, 0, dark);
        break;
      }
      case 'faucet': {
        const reach = m(part.sinkD) * 0.31;
        tube(group, [[0, 0, 0], [0, 0.23, 0], [0, 0.25, reach], [0, 0.17, reach * 1.35]], 0.011, brass);
        break;
      }
      case 'fruit':
        radial(group, 0.118, 0.084, 0.041, 0, 0, 0, standard('#a7794f'));
        for (let i = 0; i < 5; i++) {
          const fruit = new T.Mesh(new T.SphereGeometry(0.038, 12, 8), standard(['#a5a050', '#899048', '#c2a25b'][i % 3]));
          fruit.position.set(Math.cos(i * 2.4) * 0.062, 0.026 + (i % 2) * 0.017, Math.sin(i * 2.4) * 0.058);
          fruit.castShadow = true;
          group.add(fruit);
        }
        break;
      case 'cup':
        radial(group, 0.055 - part.index * 0.003, 0.045 - part.index * 0.003, m(part.height), 0, 0, 0,
          standard(['#b58c62', '#dbcfb4', '#a99b7d', '#e0d7bc'][part.index]));
        break;
      default:
        if (part.size) buildBoard(group, part, partMaterials[part.material] ?? casework);
    }
    if (part.id === 'bottom' && (item.type === 'wall' || item.type === 'shelf')) addUnderCabinetStrip(group, part);
  }
}

function buildGranite(group, item, holes) {
  function trace(path, ring) {
    ring.forEach(([x, z], index) => path[index ? 'lineTo' : 'moveTo'](m(x), -m(z)));
    return path;
  }
  const material = countertopMaterial(item.granite);
  for (const [outside, ...inside] of graniteOutline(item, holes)) {
    const shape = trace(new T.Shape(), outside);
    shape.holes = inside.map(ring => trace(new T.Path(), ring));
    const geometry = new T.ExtrudeGeometry(shape, { depth: m(item.height), bevelEnabled: false }).rotateX(-Math.PI / 2);
    const positions = geometry.getAttribute('position'), uv = geometry.getAttribute('uv');
    for (let i = 0; i < uv.count; i++) uv.setXY(i, positions.getX(i) / m(item.width) + 0.5, positions.getZ(i) / m(item.depth) + 0.5);
    const mesh = new T.Mesh(geometry, material);
    mesh.castShadow = mesh.receiveShadow = true;
    group.add(mesh);
  }
}

export function buildModel(source, { slab, holes } = {}) {
  const item = cabinetBelowSlab(source, slab);
  const group = new T.Group();
  group.userData.itemId = item.id;
  const model = catalogById[item.type];
  const w = m(item.width), h = m(item.height), d = m(item.depth);
  const body = finishMaterial(item.finish);
  const gap = standard('#2a2b23');
  const metal = standard('#9b9990', 0.31, 0.58);
  const black = standard('#262823', 0.34);
  if (model.built) {
    buildGranite(group, item, holes);
  } else if (model.panelCutAxes) {
    const exterior = item.cabinetOptions?.externalFinish;
    const material = model.granite ? countertopMaterial(item.granite ?? model.granite) : exterior ? finishMaterial(exterior) : wood('plywood');
    box(group, w, h, d, 0, h / 2, 0, material);
  } else if (item.type === 'stool') {
    const seat = radial(group, w * 0.49, w * 0.46, 0.065, 0, h - 0.035, 0, body);
    seat.scale.z = d / w;
    radial(group, w * 0.38, w * 0.38, 0.037, 0, h - 0.08, 0, black);
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        tube(group, [[sx * w * 0.42, 0.02, sz * d * 0.42], [sx * w * 0.28, h - 0.07, sz * d * 0.28]], 0.015, black);
      }
    }
    const ring = new T.Mesh(new T.TorusGeometry(w * 0.42, 0.012, 8, 36), black);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = h * 0.37;
    group.add(ring);
  } else if (item.type === 'oven') {
    box(group, w, h - 0.036, d, 0, (h - 0.036) / 2, 0, black, true);
    box(group, w - 0.01, 0.108, 0.025, 0, h - 0.086, d / 2, metal);
    box(group, w * 0.87, h * 0.54, 0.034, 0, h * 0.38, d / 2 + 0.014, standard('#181c1c', 0.21), true);
    box(group, w * 0.76, h * 0.33, 0.005, 0, h * 0.35, d / 2 + 0.033, standard('#333630', 0.19));
    box(group, w * 0.80, 0.023, 0.024, 0, h * 0.62, d / 2 + 0.053, metal, true);
    for (let i = 0; i < 5; i++) {
      const knob = radial(group, 0.021, 0.021, 0.019, w * (i - 2) / 6.5, h - 0.082, d / 2 + 0.026, black);
      knob.rotation.x = Math.PI / 2;
    }
    box(group, w - 0.012, 0.033, d, 0, h - 0.021, 0, black);
    for (const x of [-1, 1]) for (const z of [-1, 1]) {
      radial(group, 0.075, 0.075, 0.014, x * w * 0.23, h, z * d * 0.24, metal);
      radial(group, 0.058, 0.061, 0.015, x * w * 0.23, h + 0.005, z * d * 0.24, black);
    }
  } else if (item.type === 'fridge') {
    box(group, w, h, d, 0, h / 2, 0, gap, true);
    for (const [height, at] of [[h * 0.68, h * 0.66], [h * 0.31, h * 0.156]]) {
      box(group, w - 0.012, height - 0.009, 0.045, 0, at, d / 2, body, true);
      box(group, 0.018, height * 0.34, 0.026, w * 0.34, at, d / 2 + 0.03, metal, true);
    }
  } else {
    buildCabinet(group, item, model, body, Boolean(slab));
  }
  group.position.set(m(item.x), m(item.elevation), m(item.z));
  group.rotation.copy(modelEuler(item));
  return group;
}

function tileTexture(texture, staggered = false) {
  const key = ['tiles', texture, staggered].join(':');
  if (textures.has(key)) return textures.get(key);
  const tile = 160, size = tile * 2;
  const canvas = textureCanvas(size, size);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#a49d91';
  ctx.fillRect(0, 0, size, size);
  for (let row = 0; row < 2; row++) {
    for (let col = staggered && row ? -1 : 0; col < 2; col++) {
      let seed = 171 + row * 39 + (col + 2) % 2 * 61;
      const rand = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
      const x = col * tile + (staggered ? row * tile / 2 : 0), y = row * tile;
      const shade = 238 + Math.round(rand() * 16);
      ctx.save();
      ctx.beginPath();
      ctx.rect(x + 1.5, y + 1.5, tile - 3, tile - 3);
      ctx.clip();
      ctx.fillStyle = `rgb(${shade} ${shade} ${shade})`;
      ctx.fillRect(x, y, tile, tile);
      if (texture === 'marble') {
        for (let i = 0; i < 5; i++) {
          const across = 20 + i * 32 + rand() * 24;
          ctx.strokeStyle = i % 2 ? '#b5ada339' : '#9e9c956e';
          ctx.lineWidth = 0.45 + rand() * 2;
          ctx.beginPath();
          ctx.moveTo(x + across - 58, y);
          ctx.bezierCurveTo(x + across - 24, y + 84, x + across + 40, y + 46, x + across + 48, y + tile);
          ctx.stroke();
        }
      } else if (texture === 'travertine') {
        for (let line = 0; line < 98; line++) {
          ctx.fillStyle = line % 3 ? '#897f6d16' : '#ffffff64';
          ctx.fillRect(x + rand() * tile / 4, y + rand() * tile, tile * (0.48 + rand() * 0.54), 0.35 + rand() * 1.9);
        }
      } else if (texture === 'terrazzo') {
        const colors = ['#786d5a78', '#af977d64', '#97857771', '#faf8e9b5'];
        for (let chip = 0; chip < 205; chip++) {
          ctx.fillStyle = colors[chip % colors.length];
          const across = x + rand() * tile, down = y + rand() * tile, width = 0.8 + rand() * 6.2;
          ctx.beginPath();
          ctx.moveTo(across, down);
          ctx.lineTo(across + width, down - width * rand());
          ctx.lineTo(across + width * rand(), down + width * rand());
          ctx.fill();
        }
      } else {
        const count = texture === 'textured' || texture === 'concrete' ? 780 : 180;
        for (let i = 0; i < count; i++) {
          ctx.fillStyle = texture === 'concrete' ? '#423e3722' : i % 3 ? '#716a5f18' : '#ffffff61';
          const width = 0.5 + rand() * (texture === 'textured' ? 4 : 1.4);
          ctx.fillRect(x + rand() * tile, y + rand() * tile, width, 0.75 + rand() * width);
        }
      }
      ctx.restore();
    }
  }
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  map.wrapS = map.wrapT = T.RepeatWrapping;
  map.anisotropy = 4;
  textures.set(key, map);
  return map;
}

export function tilePreview(texture, staggered = false) {
  const key = `${texture}/${staggered}`;
  if (!tilePreviews.has(key)) tilePreviews.set(key, tileTexture(texture, staggered).image.toDataURL());
  return tilePreviews.get(key);
}

function floorMaterial(width, depth, room) {
  const floor = floorMaterials[room.flooring] ?? floorMaterials.oak;
  const map = floor.wood
    ? grain(room.floorColor ? '#eee5d8' : floor.color, room.flooring === 'walnut' ? '#473022' : '#7c5b36', true).clone()
    : tileTexture(floor.texture).clone();
  map.repeat.set(width / (floor.wood ? 1.45 : 1.20), depth / (floor.wood ? 2.3 : 1.20));
  map.needsUpdate = true;
  const material = new T.MeshStandardMaterial({
    map, roughness: floor.roughness ?? 0.89, color: room.floorColor ?? (floor.wood ? '#ffffff' : floor.color),
  });
  material.userData.previewColor = room.floorColor ?? floor.color;
  if (!floor.wood) material.userData.renderSurface = floor.texture === 'textured' ? 'texturedTile' : 'glazedTile';
  return material;
}

function fitWallPanels(panels, start, end, bottom, top, opening) {
  if (!opening) {
    panels[0](start, end, bottom, top);
    for (const panel of panels.slice(1)) panel(start, start, bottom, bottom);
    return;
  }
  const low = T.MathUtils.clamp(opening.y - opening.height / 2, bottom, top);
  const high = T.MathUtils.clamp(opening.y + opening.height / 2, bottom, top);
  const from = T.MathUtils.clamp(opening.across - opening.width / 2, start, end);
  const to = T.MathUtils.clamp(opening.across + opening.width / 2, start, end);
  panels[0](start, end, bottom, low);
  panels[1](start, end, high, top);
  panels[2](start, from, low, high);
  panels[3](to, end, low, high);
}

function addBacksplash(wall, { axis, boundary, side }, tiles, opening) {
  if (tiles.layout === 'none') return null;
  const texture = wallTileTextures[tiles.texture];
  const material = new T.MeshStandardMaterial({ color: tiles.color,
    map: tileTexture(tiles.texture, Boolean(wallTileLayouts[tiles.layout].staggered)), roughness: texture.roughness });
  material.userData.renderSurface = texture.surface;
  const bottom = m(tiles.start), top = bottom + m(tiles.height), depth = m(tiles.depth);
  const wallFace = boundary - side * (depth / 2 + 0.0005);
  let origin = 0;
  const panels = Array.from({ length: opening ? 4 : 1 }, () => {
    const geometry = unitBox.clone();
    const positions = geometry.getAttribute('position');
    const uv = geometry.getAttribute('uv');
    const mesh = new T.Mesh(geometry, material);
    mesh.name = 'wall-tiles';
    mesh.receiveShadow = true;
    wall.add(mesh);
    return (from, to, low, high) => {
      const width = to - from, height = high - low;
      mesh.visible = width >= 0.001 && height >= 0.001;
      if (!mesh.visible) {
        mesh.layers.disable(0);
        return;
      }
      mesh.layers.enable(0);
      const center = (from + to) / 2;
      mesh.scale.set(axis === 'x' ? depth : width, height, axis === 'x' ? width : depth);
      mesh.position.set(axis === 'x' ? wallFace : center, (low + high) / 2, axis === 'x' ? center : wallFace);
      for (let i = 0; i < uv.count; i++) {
        const across = center - origin + (axis === 'x' ? positions.getZ(i) : positions.getX(i)) * width;
        const y = low - bottom + (positions.getY(i) + 0.5) * height;
        uv.setXY(i, across / (m(tiles.tileWidth) * 2), y / (m(tiles.tileHeight) * 2));
      }
      uv.needsUpdate = true;
    };
  });
  return (start, end, window = opening) => {
    origin = start;
    fitWallPanels(panels, start, end, bottom, top, window);
  };
}

function plant(group, x, y, z, scale = 1) {
  const pot = standard('#b48b6b');
  radial(group, 0.07 * scale, 0.05 * scale, 0.11 * scale, x, y + scale * 0.055, z, pot);
  radial(group, 0.067 * scale, 0.067 * scale, 0.006, x, y + scale * 0.108, z, standard('#5c4634'));
  for (let i = 0; i < 18; i++) {
    const angle = i * 2.399;
    const length = scale * (0.11 + (i % 5) * 0.028);
    const end = [x + Math.cos(angle) * length * 0.70, y + 0.10 * scale + length, z + Math.sin(angle) * length * 0.70];
    tube(group, [[x, y + 0.09 * scale, z], end], 0.002 * scale, standard('#566140'));
    const leaf = new T.Mesh(new T.SphereGeometry(1, 7, 5), standard(['#617249', '#809063', '#536345'][i % 3]));
    leaf.position.set(...end);
    leaf.rotation.set(Math.cos(angle) * 0.55, angle, Math.sin(angle) * 0.8);
    leaf.scale.set(0.023 * scale, 0.044 * scale, 0.008 * scale);
    leaf.castShadow = true;
    group.add(leaf);
  }
}

function addRoomWindow(wall, opening, wallHeight, thickness, trim, dark, landscape) {
  const { axis, boundary, side } = wall.userData.wall;
  const { across, y, width, height, template, turns = 0 } = opening;
  const frame = new T.Group();
  frame.name = 'window-frame';
  frame.userData.structure = { kind: 'windows', id: wall.userData.wall.id };
  frame.userData.windowSize = [width, height, thickness];
  frame.position.set(axis === 'x' ? boundary : across, y, axis === 'x' ? across : boundary);
  frame.rotation.y = axis === 'x' ? -side * Math.PI / 2 : side === 1 ? Math.PI : 0;
  wall.add(frame);

  const view = new T.Mesh(new T.PlaneGeometry(width + 0.30, height + 0.27), landscape);
  view.name = 'window-view';
  view.position.z = -thickness - 0.035;
  view.userData.opening = { width, height };
  frame.add(view);
  for (const direction of [-1, 1]) {
    box(frame, 0.046, height + 0.075, 0.035, direction * (width / 2 + 0.022), 0, 0.018, trim);
    box(frame, width + 0.075, 0.046, 0.035, 0, direction * (height / 2 + 0.022), 0.018, trim);
    box(frame, 0.032, height + 0.027, 0.035, direction * width / 2, 0, 0.046, dark);
    box(frame, width + 0.028, 0.032, 0.035, 0, direction * height / 2, 0.046, dark);
  }
  const { mullion, transom } = windowTemplates[template];
  if (turns % 2 ? transom : mullion) box(frame, 0.035, height, 0.043, 0, 0, 0.048, dark);
  if (turns % 2 ? mullion : transom) box(frame, width, 0.035, 0.043, 0, 0, 0.048, dark);
  box(frame, width + 0.12, 0.037, 0.13, 0, -height / 2 - 0.031, 0.06, trim);

  const marker = box(frame, width, 0.01, thickness + 0.018, 0, wallHeight - y + 0.008, -thickness / 2, standard('#7aa7b7'));
  marker.name = 'plan-window';
  marker.visible = marker.castShadow = marker.receiveShadow = false;
  marker.raycast = function (raycaster, hits) {
    if (this.visible) T.Mesh.prototype.raycast.call(this, raycaster, hits);
  };
  return { frame, marker };
}

export function buildRoom(room, staged) {
  const group = new T.Group();
  const w = m(room.width), d = m(room.depth), h = m(room.height);
  const structure = roomStructure(room);
  const thickness = m(structure.wallThickness);
  const back = -d / 2;
  const wall = standard(room.wallColor ?? '#ddd8ca');
  const plaster = standard(room.wallColor ?? '#e7dfcd');
  const trim = standard('#f3e8d1');
  const dark = standard('#48483b');
  const windows = roomWindows(room, staged);
  let landscape;
  function addWall(id) {
    if (!structure.perimeter[id]) return null;
    const run = perimeterRun(room, id);
    const { axis, side, angle, along } = run;
    const sideWall = axis === 'x';
    const boundary = m(run.boundary);
    const material = sideWall ? wall : plaster;
    const wallGroup = new T.Group();
    wallGroup.name = 'room-wall';
    const details = { id, axis, boundary, side, angle, pivot: m(run.pivot), along, thickness };
    wallGroup.userData.wall = details;
    wallGroup.userData.structure = { kind: 'perimeter', id };
    group.add(wallGroup);
    const center = boundary + side * thickness / 2;
    const trimCenter = boundary - side * 0.012;
    const window = visibleRoomWindow(room, id, windows[id]);
    const panels = Array.from({ length: window ? 4 : 1 }, () => {
      const mesh = box(wallGroup, 1, 1, 1, 0, 0, 0, material);
      return (from, to, bottom, top) => {
        mesh.visible = to > from && top > bottom;
        if (!mesh.visible) { mesh.layers.disable(0); return; }
        mesh.layers.enable(0);
        const across = (from + to) / 2;
        mesh.scale.set(sideWall ? thickness : to - from, top - bottom, sideWall ? to - from : thickness);
        mesh.position.set(sideWall ? center : across, (bottom + top) / 2, sideWall ? across : center);
      };
    });
    let opening, openingModel;
    if (window) {
      const { template, width, height, offset, sill, turns } = window;
      opening = { template, width: m(width), height: m(height), across: m(offset), y: m(sill + height / 2), turns };
      landscape ??= new T.MeshBasicMaterial({ map: landscapeTexture() });
      openingModel = addRoomWindow(wallGroup, opening, h, thickness, trim, dark, landscape);
    }
    const skirting = box(wallGroup, 0.027, 0.09, 0.027, sideWall ? trimCenter : 0, 0.048, sideWall ? 0 : trimCenter, trim);
    const updateTiles = addBacksplash(wallGroup, details, wallTilesFor(room, staged, id), opening);
    function setWallAngle(angle, center) {
      details.angle = angle;
      details.pivot = center;
      const yaw = T.MathUtils.degToRad(angle);
      const pivot = new T.Vector3(sideWall ? boundary : center, 0, sideWall ? center : boundary);
      wallGroup.rotation.y = yaw;
      wallGroup.position.copy(pivot).sub(pivot.clone().applyAxisAngle(up, yaw));
    }
    wallGroup.userData.setWallAngle = setWallAngle;
    setWallAngle(angle, details.pivot);
    const oldCorner = sideWall && structure.wallRuns?.[id]?.start === undefined ? thickness : 0;
    const requestedOffset = { value: opening?.across };

    function setWallBounds(start, end) {
      details.start = start;
      details.end = end;
      details.center = (start + end) / 2;
      const corner = start === m(run.start) && end === m(run.end) ? oldCorner : 0;
      details.extentStart = start - corner;
      details.extentEnd = end + corner;
      const limit = opening ? opening.width / 2 + m(windowMargin) : 0;
      const windowFits = opening && end - start >= 2 * limit - 0.0001;
      if (openingModel) {
        const { frame, marker } = openingModel;
        frame.visible = Boolean(windowFits);
        opening.across = T.MathUtils.clamp(requestedOffset.value, start + limit, end - limit);
        frame.position[along] = opening.across;
        frame.position.y = opening.y;
        marker.position.y = h - opening.y + 0.008;
      }
      const hole = windowFits ? opening : null;
      fitWallPanels(panels, details.extentStart, details.extentEnd, 0, h, hole);
      skirting.scale[along] = end - start;
      skirting.position[along] = details.center;
      updateTiles?.(start, end, hole);
    }

    wallGroup.userData.setWallBounds = setWallBounds;
    setWallBounds(m(run.start), m(run.end));
    if (openingModel) {
      openingModel.frame.userData.placeWindow = ({ sill, offset }) => {
        requestedOffset.value = m(offset);
        opening.y = m(sill) + opening.height / 2;
        setWallBounds(details.start, details.end);
      };
    }
    return wallGroup;
  }
  if (structure.floor) {
    const base = box(group, w + 0.15, 0.14, d + 0.14, 0, -0.075, 0, standard('#97826b'));
    const floor = box(group, w, 0.027, d, 0, -0.0135, 0, floorMaterial(w, d, room));
    base.name = 'room-base';
    floor.name = 'room-floor';
    floor.userData.structure = { kind: 'floor', id: 'floor' };
    floor.rotation.y = base.rotation.y = T.MathUtils.degToRad(structure.floorAngle ?? 0);
  }
  if (structure.ceiling) {
    const ceiling = box(group, w, 0.06, d, 0, h + 0.03, 0, standard('#efeadf', 0.91));
    ceiling.name = 'room-ceiling';
    ceiling.userData.structure = { kind: 'ceiling', id: 'ceiling' };
    ceiling.rotation.y = T.MathUtils.degToRad(structure.ceilingAngle ?? 0);
    const beamMaterial = standard('#ded6c8', 0.84);
    for (const beam of structure.beams) {
      const span = beamFootprint(room, beam);
      const mesh = box(group, m(span.width), m(beam.drop), m(span.depth), m(span.x), h - m(beam.drop) / 2, m(span.z), beamMaterial);
      mesh.name = 'ceiling-beam';
      mesh.userData.structure = { kind: 'beams', id: beam.id };
      mesh.rotation.y = T.MathUtils.degToRad(beam.angle ?? 0);
    }
  }
  for (const partition of structure.partitions) {
    const mesh = box(group, m(partition.length), h, m(partition.thickness), m(partition.x), h / 2, m(partition.z), wall);
    mesh.name = 'partition-wall';
    mesh.userData.structure = { kind: 'partitions', id: partition.id };
    mesh.rotation.y = T.MathUtils.degToRad(partition.angle);
    const tiles = wallTilesFor(room, staged, partition.id, true);
    if (tiles.layout !== 'none') {
      const finish = new T.Group();
      finish.position.y = -0.5;
      finish.scale.set(1 / m(partition.length), 1 / h, 1 / m(partition.thickness));
      mesh.add(finish);
      addBacksplash(finish, { axis: 'z', boundary: m(partition.thickness) / 2, side: -1 }, tiles)
        (-m(partition.length) / 2, m(partition.length) / 2);
    }
  }
  for (const pillar of structure.pillars ?? []) {
    const mesh = box(group, m(pillar.width), h, m(pillar.depth), m(pillar.x), h / 2, m(pillar.z), wall);
    mesh.name = 'room-pillar';
    mesh.userData.structure = { kind: 'pillars', id: pillar.id };
    mesh.rotation.y = T.MathUtils.degToRad(pillar.angle ?? 0);
  }
  addWall('left');
  const backWall = addWall('back');
  addWall('right');
  addWall('front');
  if (!staged) return group;
  const oak = wood('oak');
  const brass = standard('#ae8559', 0.48, 0.35);
  const decor = new T.Group();
  decor.name = 'staging';
  group.add(decor);
  const accessories = new T.Group();
  accessories.name = 'staging';
  backWall?.add(accessories);
  const backWindow = visibleRoomWindow(room, 'back', windows.back);
  if (backWall && backWindow) {
    const { width, sill, offset } = backWindow;
    plant(accessories, m(offset + width * 0.37), m(sill), back + 0.115, 0.86);
  }
  if (backWall && h > 1.8) {
    const hoodX = -w * 0.148;
    box(accessories, 0.35, Math.min(h - 1.76, 0.71), 0.22, hoodX, Math.min(h, 2.47) / 2 + 0.88, back + 0.13, standard('#574e3f'));
    box(accessories, 0.79, 0.135, 0.43, hoodX, 1.76, back + 0.215, dark, true);
    box(accessories, 0.62, 0.016, 0.26, hoodX, 1.69, back + 0.24, standard('#827665'));
  }
  for (const x of structure.ceiling && h > 1.8 ? [-0.40, 0.81] : []) {
    const fixture = new T.Group();
    fixture.name = 'pendant';
    decor.add(fixture);
    tube(fixture, [[x, h, -0.065], [x, h - 0.45, -0.065]], 0.008, brass);
    const shade = radial(fixture, 0.065, 0.233, 0.155, x, h - 0.50, -0.065, standard('#a9845d', 0.86), 48);
    shade.castShadow = false;
    radial(fixture, 0.218, 0.215, 0.012, x, h - 0.581, -0.065, standard('#e8d6af'), 48).name = 'pendant-diffuser';
  }
  const counterZ = back + 0.33;
  plant(decor, w * 0.402, 0.9, counterZ - 0.10, 1.03);
  if (backWall) {
    const board = box(accessories, 0.27, 0.36, 0.027, w * 0.405 - 0.20, 1.08, back + 0.075, oak, true);
    board.rotation.z = -0.065;
  }
  radial(decor, 0.065, 0.065, 0.19, -w * 0.28, 0.996, counterZ - 0.195, standard('#dbc6a3'));
  for (let i = 0; i < 5; i++) tube(decor, [[-w * 0.28, 1.02, counterZ - 0.195], [-w * 0.28 + (i - 2) * 0.026, 1.24 + (i % 3) * 0.04, counterZ - 0.19]], 0.007, oak);
  return group;
}

function landscapeTexture() {
  if (textures.has('landscape')) return textures.get('landscape');
  const canvas = textureCanvas(640, 384);
  const ctx = canvas.getContext('2d');
  const sky = ctx.createLinearGradient(0, 0, 0, 384);
  sky.addColorStop(0, '#c8d6cb');
  sky.addColorStop(0.72, '#f0ead1');
  sky.addColorStop(1, '#c6c69d');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, 640, 384);
  for (let layer = 0; layer < 4; layer++) {
    ctx.beginPath();
    ctx.moveTo(0, 384);
    for (let x = 0; x <= 640; x += 10) {
      ctx.lineTo(x, 245 + layer * 34 + Math.sin(x / (70 - layer * 8) + layer * 1.2) * (26 - layer * 2) + Math.sin(x / 22) * 5);
    }
    ctx.lineTo(640, 384);
    ctx.fillStyle = ['#afba9f', '#9ea988', '#909477', '#768363'][layer];
    ctx.fill();
  }
  for (let i = 0; i < 230; i++) {
    ctx.fillStyle = ['#7688714a', '#b6bc964f', '#67785c54'][i % 3];
    ctx.beginPath();
    ctx.ellipse((i * 107.4) % 640, 288 + (i * 38.5) % 96, 4 + i % 12, 2 + i % 5, -0.3, 0, Math.PI * 2);
    ctx.fill();
  }
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  textures.set('landscape', map);
  return map;
}

export function disposeModel(group) {
  const sharedGeometry = new Set([unitBox, roundedBox, gProfileGeometry, ...finishedBoxes.values()]);
  const sharedMaterials = new Set(materials.values()), sharedTextures = new Set(textures.values());
  const disposed = new Set();
  group.traverse(object => {
    if (object.geometry && !sharedGeometry.has(object.geometry)) {
      object.geometry.dispose();
    }
    const surfaces = Array.isArray(object.material) ? object.material : [object.material];
    for (const material of surfaces) {
      if (material?.map && !sharedMaterials.has(material) && !disposed.has(material)) {
        if (!sharedTextures.has(material.map)) material.map.dispose();
        material.dispose();
        disposed.add(material);
      }
    }
  });
}

export function renderGeometry(mesh) {
  if (mesh.geometry !== roundedBox) return mesh.geometry;
  // Most small handles have sub-pixel bevels in a finished image.
  return Math.min(mesh.scale.x, mesh.scale.y, mesh.scale.z) < 0.018 ? unitBox : renderRoundedBox;
}

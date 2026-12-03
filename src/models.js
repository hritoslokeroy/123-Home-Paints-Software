import * as T from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { catalogById, finishById } from './design.js';
import { cabinetParts, partOffset } from './cabinet-parts.js';

const materials = new Map();
const textures = new Map();
const unitBox = new T.BoxGeometry();
const roundedBox = new RoundedBoxGeometry(1, 1, 1, 2, 0.025);
const renderRoundedBox = new RoundedBoxGeometry(1, 1, 1, 1, 0.025);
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
    const [light, dark] = finish === 'walnut' ? ['#815538', '#422713'] : ['#ba8d61', '#755137'];
    materials.set(finish, new T.MeshStandardMaterial({ map: grain(light, dark), roughness: 0.79 }));
  }
  return materials.get(finish);
}

function quartz() {
  if (!materials.has('quartz')) {
    const canvas = textureCanvas(256, 256);
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#e2d9c8';
    ctx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 3100; i++) {
      ctx.fillStyle = i % 3 ? '#a89a7a28' : '#fff9e5a0';
      ctx.fillRect((i * 111.31) % 256, (i * 73.17) % 256, i % 2 + 0.4, i % 3 + 0.3);
    }
    const map = new T.CanvasTexture(canvas);
    map.colorSpace = T.SRGBColorSpace;
    const material = new T.MeshStandardMaterial({ map, roughness: 0.36 });
    material.userData.renderSurface = 'quartz';
    materials.set('quartz', material);
  }
  return materials.get('quartz');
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

function buildCabinet(root, item, template, body, finish) {
  const groups = new Map();
  const plywood = standard('#b8a487', 0.70);
  const dark = standard('#2a2b23');
  const brass = standard('#ab8150', 0.38, 0.55);
  const metal = standard('#9b9990', 0.31, 0.58);
  const inset = finish.kind === 'wood' ? body : standard(new T.Color(finish.color).multiplyScalar(0.86).getStyle());
  for (const part of cabinetParts(item, template)) {
    const group = new T.Group();
    group.name = part.id;
    const origin = new T.Vector3(...part.position.map(m));
    const offset = partOffset(item, part.id);
    group.userData = { itemId: item.id, partId: part.id, partOrigin: origin };
    group.position.set(origin.x + m(offset.x), origin.y + m(offset.y), origin.z + m(offset.z));
    group.rotation.y = T.MathUtils.degToRad(part.yaw ?? 0);
    (groups.get(part.parent) ?? root).add(group);
    groups.set(part.id, group);

    switch (part.style) {
      case 'shaker':
      case 'fluted': {
        const [w, h, d] = part.size.map(m);
        const x = m(part.center);
        box(group, w, h, d, x, 0, 0, body, true);
        if (part.style === 'shaker' && h > 0.36 && w > 0.21) {
          box(group, w - 0.084, h - 0.092, 0.004, x, 0, d / 2 + 0.001, inset);
          for (const sign of [-1, 1]) {
            box(group, 0.039, h - 0.016, 0.009, x + sign * (w / 2 - 0.025), 0, d / 2 + 0.004, body);
            box(group, w - 0.086, 0.041, 0.009, x, sign * (h / 2 - 0.026), d / 2 + 0.004, body);
          }
        }
        if (part.style === 'fluted' && h > 0.02) {
          const strips = Math.max(1, Math.floor(w / 0.026));
          for (let i = 0; i < strips; i++) {
            box(group, 0.0175, h - 0.016, 0.014, x + ((i + 0.5) / strips - 0.5) * w, 0, d / 2 + 0.006, body, true);
          }
        }
        break;
      }
      case 'handle': {
        const length = m(part.length);
        box(group, length, 0.011, 0.012, 0, 0, 0.022, brass, true);
        for (const sign of [-1, 1]) box(group, 0.007, 0.007, 0.022, sign * length * 0.34, 0, 0.012, brass);
        break;
      }
      case 'quartz':
        box(group, ...part.size.map(m), 0, 0, 0, quartz(), part.softened);
        break;
      case 'sink-top': {
        const [w, h, d] = part.size.map(m);
        const sinkWidth = m(part.sinkW), sinkDepth = m(part.sinkD);
        const side = (w - sinkWidth) / 2, end = (d - sinkDepth) / 2;
        for (const sign of [-1, 1]) {
          box(group, side, h, d, sign * (sinkWidth + side) / 2, 0, 0, quartz());
          box(group, sinkWidth + 0.001, h, end, 0, 0, sign * (sinkDepth + end) / 2, quartz());
        }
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
        if (part.size) {
          const material = part.material === 'plywood' ? plywood : part.material === 'dark' ? dark : body;
          box(group, ...part.size.map(m), 0, 0, 0, material, part.style === 'slab');
        }
    }
  }
}

export function buildModel(item) {
  const group = new T.Group();
  group.userData.itemId = item.id;
  const model = catalogById[item.type];
  const w = m(item.width), h = m(item.height), d = m(item.depth);
  const finish = finishById[item.finish];
  const body = finish.kind === 'wood' ? wood(finish.id) : standard(finish.color, 0.59);
  if (finish.kind === 'paint') body.userData.renderSurface = 'satin';
  const gap = standard('#2a2b23');
  const metal = standard('#9b9990', 0.31, 0.58);
  const black = standard('#262823', 0.34);
  if (item.type === 'stool') {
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
    buildCabinet(group, item, model, body, finish);
  }
  group.position.set(m(item.x), m(item.elevation), m(item.z));
  group.rotation.y = T.MathUtils.degToRad(item.rotation);
  return group;
}

function floorMaterial(width, depth, flooring) {
  if (flooring === 'stone') {
    const material = standard('#b7b1a3', 0.86);
    material.userData.renderSurface = 'stoneFloor';
    return material;
  }
  const map = grain('#c9ab83', '#7c5b36', true).clone();
  map.repeat.set(width / 1.45, depth / 2.3);
  map.needsUpdate = true;
  return new T.MeshStandardMaterial({ map, roughness: 0.89 });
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

export function roomWindow(room, staged) {
  const w = m(room.width), d = m(room.depth), h = m(room.height);
  if (!staged || h <= 1.8) return null;
  return {
    x: w * 0.235, y: Math.min(h - 0.60, 1.83), z: -d / 2,
    width: Math.min(w * 0.32, 1.7), height: Math.min(1, h * 0.36),
  };
}

export function buildRoom(room, staged) {
  const group = new T.Group();
  const w = m(room.width), d = m(room.depth), h = m(room.height);
  const left = -w / 2, back = -d / 2;
  const wall = standard('#ddd8ca');
  const plaster = standard('#e7dfcd');
  const trim = standard('#f3e8d1');
  const dark = standard('#48483b');
  const oak = wood('oak');
  const brass = standard('#ae8559', 0.48, 0.35);
  const opening = roomWindow(room, staged);
  function addWall(axis, boundary, side, material, windowOpening = null) {
    const wallGroup = new T.Group();
    wallGroup.name = 'room-wall';
    wallGroup.userData.wall = { axis, boundary, side };
    group.add(wallGroup);
    if (axis === 'x') {
      box(wallGroup, 0.12, h, d + 0.24, boundary + side * 0.06, h / 2, 0, material);
      box(wallGroup, 0.026, 0.09, d, boundary - side * 0.012, 0.048, 0, trim);
    } else {
      const center = boundary + side * 0.06;
      if (windowOpening) {
        const { x, y, width, height } = windowOpening;
        const bottom = y - height / 2, top = y + height / 2;
        const start = x - width / 2, end = x + width / 2;
        box(wallGroup, w, bottom, 0.12, 0, bottom / 2, center, material);
        box(wallGroup, w, h - top, 0.12, 0, (h + top) / 2, center, material);
        box(wallGroup, start + w / 2, height, 0.12, (start - w / 2) / 2, y, center, material);
        box(wallGroup, w / 2 - end, height, 0.12, (end + w / 2) / 2, y, center, material);
      } else {
        box(wallGroup, w, h, 0.12, 0, h / 2, center, material);
      }
      box(wallGroup, w, 0.09, 0.027, 0, 0.048, boundary - side * 0.012, trim);
    }
    return wallGroup;
  }
  box(group, w + 0.15, 0.14, d + 0.14, 0, -0.075, 0, standard('#97826b'));
  box(group, w, 0.027, d, 0, -0.0135, 0, floorMaterial(w, d, room.flooring));
  const leftWall = addWall('x', left, -1, wall);
  const backWall = addWall('z', back, -1, plaster, opening);
  addWall('x', -left, 1, wall);
  addWall('z', -back, 1, plaster);
  if (!staged) return group;
  const decor = new T.Group();
  decor.name = 'staging';
  group.add(decor);
  const tile = ['#cfc5af', '#d5cbb6', '#d8cdb8', '#dbcfba', '#c4baa5', '#d3c8b3'].map(color => {
    const material = standard(color, 0.44);
    material.userData.renderSurface = 'ceramic';
    return material;
  });
  const backsplashHeight = opening ? opening.y - opening.height / 2 - 0.90 : h - 0.90;
  const rows = Math.max(0, Math.min(6, Math.floor(backsplashHeight / 0.108)));
  if (rows) box(backWall, w - 0.03, rows * 0.107, 0.018, 0, 0.9 + rows * 0.053, back + 0.008, standard('#b8ad96'));
  for (let row = 0; row < rows; row++) {
    const y = 0.952 + row * 0.107;
    const cols = Math.round(w / 0.16);
    for (let i = 0; i < cols; i++) {
      const tileW = (w - 0.03) / cols;
      box(backWall, tileW - 0.003, 0.104, 0.008, (i + 0.5) * tileW - (w - 0.03) / 2, y, back + 0.019, tile[(i * 13 + row * 11 + Math.floor(i / 7)) % tile.length]);
    }
    const sideTiles = Math.round(d * 0.73 / 0.16);
    for (let i = 0; i < sideTiles; i++) {
      const tileD = d * 0.73 / sideTiles;
      box(leftWall, 0.013, 0.104, tileD - 0.004, left + 0.01, y, back + (i + 0.5) * tileD, tile[(row * 17 + i * 13) % tile.length]);
    }
  }
  if (opening) {
    const { x: windowX, y: windowY, width: windowW, height: windowH } = opening;
    const landscape = new T.MeshBasicMaterial({ map: landscapeTexture() });
    const view = new T.Mesh(new T.PlaneGeometry(windowW + 0.42, windowH + 0.35), landscape);
    view.name = 'window-view';
    view.position.set(windowX, windowY, back - 0.155);
    backWall.add(view);
    for (const s of [-1, 1]) {
      box(backWall, 0.046, windowH + 0.075, 0.035, windowX + s * (windowW / 2 + 0.022), windowY, back + 0.018, trim);
      box(backWall, windowW + 0.075, 0.046, 0.035, windowX, windowY + s * (windowH / 2 + 0.022), back + 0.018, trim);
      box(backWall, 0.026, windowH + 0.027, 0.035, windowX + s * windowW / 2, windowY, back + 0.071, dark);
      box(backWall, windowW + 0.028, 0.027, 0.035, windowX, windowY + s * windowH / 2, back + 0.071, dark);
    }
    box(backWall, 0.028, windowH, 0.04, windowX, windowY, back + 0.071, dark);
    box(backWall, windowW + 0.20, 0.039, 0.13, windowX, windowY - windowH / 2 - 0.03, back + 0.064, trim);
    plant(backWall, windowX + windowW * 0.37, windowY - windowH / 2, back + 0.115, 0.86);
    const hoodX = -w * 0.148;
    box(backWall, 0.35, Math.min(h - 1.76, 0.71), 0.22, hoodX, Math.min(h, 2.47) / 2 + 0.88, back + 0.13, standard('#574e3f'));
    box(backWall, 0.79, 0.135, 0.43, hoodX, 1.76, back + 0.215, dark, true);
    box(backWall, 0.62, 0.016, 0.26, hoodX, 1.69, back + 0.24, standard('#827665'));
    for (const x of [-0.40, 0.81]) {
      const fixture = new T.Group();
      fixture.name = 'pendant';
      decor.add(fixture);
      tube(fixture, [[x, h, -0.065], [x, h - 0.45, -0.065]], 0.008, brass);
      const shade = radial(fixture, 0.065, 0.233, 0.155, x, h - 0.50, -0.065, standard('#a9845d', 0.86), 48);
      shade.castShadow = false;
      radial(fixture, 0.218, 0.215, 0.012, x, h - 0.581, -0.065, standard('#e8d6af'), 48).name = 'pendant-diffuser';
    }
  }
  const counterZ = back + 0.33;
  plant(decor, w * 0.402, 0.9, counterZ - 0.10, 1.03);
  const board = box(backWall, 0.27, 0.36, 0.027, w * 0.405 - 0.20, 1.08, back + 0.075, oak, true);
  board.rotation.z = -0.065;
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
  group.traverse(object => {
    if (object.geometry && object.geometry !== unitBox && object.geometry !== roundedBox) object.geometry.dispose();
    if (object.material?.map && !Array.from(materials.values()).includes(object.material) && !Array.from(textures.values()).includes(object.material.map)) {
      object.material.map.dispose();
      object.material.dispose();
    }
  });
}

export function renderGeometry(mesh) {
  if (mesh.geometry !== roundedBox) return mesh.geometry;
  // Most handles and flutes have sub-pixel bevels in a finished image.
  return Math.min(mesh.scale.x, mesh.scale.y, mesh.scale.z) < 0.018 ? unitBox : renderRoundedBox;
}

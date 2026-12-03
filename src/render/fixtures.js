import * as T from 'three';
import { partOffset } from '../cabinet-parts.js';

export function areaLight(center, across, along, normal, radiance) {
  return { center, across, along, normal, radiance, area: 4 * Math.hypot(...across) * Math.hypot(...along) };
}

export function litSurface(radiance, displayIntensity = Math.max(...radiance)) {
  const intensity = Math.max(...radiance);
  const color = new T.Color(...radiance.map(channel => channel / intensity));
  const material = new T.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: displayIntensity });
  material.userData.reflectedEmission = intensity;
  material.userData.renderFixture = true;
  return material;
}

export function addArchitecturalFixtures(studio, project, inside, ceiling) {
  const w = project.room.width / 1000, d = project.room.depth / 1000, h = project.room.height / 1000;
  const down = [0, -1, 0], up = [0, 1, 0];
  const lights = [], cove = [];
  const add = (geometry, material, x, y, z) => {
    const mesh = new T.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    studio.add(mesh);
    return mesh;
  };

  if (inside && h >= 2.35) {
    const drop = 0.135;
    const band = Math.min(0.46, Math.min(w, d) * 0.14);
    const tray = h >= 2.45 && project.items.every(item => (item.elevation + item.height) / 1000 < h - drop);
    if (tray) {
      const trim = ceiling.material;
      const ribbonColor = [11, 6.3, 3.15];
      const ribbon = litSurface(ribbonColor);
      const shelfY = h - 0.097;
      const ribbonY = h - 0.054;
      ceiling.material.userData.coveReceiver = true;

      for (const sign of [-1, 1]) {
        const x = sign * (w / 2 - band / 2);
        const z = sign * (d / 2 - band / 2);
        add(new T.BoxGeometry(band, 0.076, d), trim, x, shelfY, 0);
        add(new T.BoxGeometry(w - 2 * band, 0.076, band), trim, 0, shelfY, z);
        add(new T.BoxGeometry(0.09, 0.062, d), trim, sign * (w / 2 - 0.045), h - 0.03, 0);
        add(new T.BoxGeometry(w - 0.18, 0.062, 0.09), trim, 0, h - 0.03, sign * (d / 2 - 0.045));

        const stripX = sign * (w / 2 - band + 0.037);
        const stripZ = sign * (d / 2 - band + 0.037);
        const stripWidth = 0.023;
        const spanX = w - 2 * band;
        const spanZ = d - 2 * band + 0.09;
        add(new T.PlaneGeometry(stripWidth, spanZ), ribbon, stripX, ribbonY, 0).rotation.x = -Math.PI / 2;
        add(new T.PlaneGeometry(spanX, stripWidth), ribbon, 0, ribbonY, stripZ).rotation.x = -Math.PI / 2;
        const side = areaLight([stripX, ribbonY, 0], [0, 0, spanZ / 2], [stripWidth / 2, 0, 0], up, ribbonColor);
        const end = areaLight([0, ribbonY, stripZ], [spanX / 2, 0, 0], [0, 0, stripWidth / 2], up, ribbonColor);
        cove.push({ ...side, axis: 2, halfLength: spanZ / 2, paired: true },
          { ...end, axis: 0, halfLength: spanX / 2, paired: true });
      }
    }

    const trim = new T.MeshStandardMaterial({ color: '#e9e7df', roughness: 0.38 });
    trim.userData.renderFixture = true;
    const spotColor = [123, 103, 77];
    const spot = litSurface(spotColor, 5);
    const y = h - (tray ? drop : 0) - 0.012;
    const x = w / 2 - band * 0.58, z = d / 2 - band * 0.58;
    for (const [sx, sz] of [[-x, -d * 0.17], [x, -d * 0.17], [-w * 0.21, -z], [w * 0.21, -z]]) {
      add(new T.CylinderGeometry(0.058, 0.056, 0.012, 20), trim, sx, y + 0.006, sz);
      add(new T.CircleGeometry(0.044, 20), spot, sx, y - 0.0007, sz).rotation.x = Math.PI / 2;
      lights.push({ ...areaLight([sx, y - 0.0007, sz], [0.031, 0, 0], [0, 0, 0.031], down, spotColor), paired: true });
    }
  }

  const taskColor = [31, 18.3, 8.3];
  let task;
  for (const item of project.items) {
    if (item.type !== 'wall' && item.type !== 'shelf') continue;
    if (item.partEdits?.bottom?.deleted) continue;
    const offset = partOffset(item, 'bottom');
    const width = (item.width - 2 * item.thickness) / 1000, depth = item.depth / 1000;
    const y = (item.elevation + offset.y) / 1000 - 0.004;
    if (y < 1.05 || y >= h) continue;
    const angle = T.MathUtils.degToRad(item.rotation);
    const front = depth / 2 - Math.min(0.044, depth * 0.20) + offset.z / 1000;
    const x = (item.x + Math.cos(angle) * offset.x) / 1000 + Math.sin(angle) * front;
    const z = (item.z - Math.sin(angle) * offset.x) / 1000 + Math.cos(angle) * front;
    const across = [Math.cos(angle) * width * 0.44, 0, -Math.sin(angle) * width * 0.44];
    const along = [Math.sin(angle) * 0.017, 0, Math.cos(angle) * 0.017];
    if (Math.abs(x) + Math.abs(across[0]) + Math.abs(along[0]) >= w / 2
      || Math.abs(z) + Math.abs(across[2]) + Math.abs(along[2]) >= d / 2) continue;
    task ??= litSurface(taskColor, 5);
    add(new T.PlaneGeometry(width * 0.88, 0.034), task, x, y, z).rotation.set(Math.PI / 2, angle, 0, 'YXZ');
    lights.push({ ...areaLight([x, y, z], across, along, down, taskColor), paired: true, importance: 4 });
  }

  return { lights, cove };
}

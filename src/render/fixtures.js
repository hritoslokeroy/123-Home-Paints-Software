import * as T from 'three';
import { beamFootprint, roomStructure } from '../room-structure.js';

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

export function underCabinetLights(studio, plan) {
  const lights = [];
  for (const strip of studio.getObjectsByProperty('name', 'under-cabinet-strip')) {
    if (plan) {
      strip.visible = false;
      continue;
    }
    const center = strip.getWorldPosition(new T.Vector3());
    if (center.y <= 0) continue;
    const { width, depth, radiance } = strip.userData.emitter;
    const orientation = strip.getWorldQuaternion(new T.Quaternion());
    const across = new T.Vector3(width / 2, 0, 0).applyQuaternion(orientation);
    const along = new T.Vector3(0, depth / 2, 0).applyQuaternion(orientation);
    const normal = new T.Vector3(0, 0, 1).applyQuaternion(orientation);
    const light = areaLight(center.toArray(), across.toArray(), along.toArray(), normal.toArray(), radiance);
    lights.push({ ...light, paired: true, importance: 5, fixture: 'under-cabinet-strip' });
  }
  return lights;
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

  if (inside && ceiling && h >= 2.35) {
    const drop = 0.135;
    const band = Math.min(0.46, Math.min(w, d) * 0.14);
    const beams = roomStructure(project.room).beams.map(beam => beamFootprint(project.room, beam));
    const tray = h >= 2.45 && !beams.length && project.items.every(item => (item.elevation + item.height) / 1000 < h - drop);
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
      if (beams.some(beam => Math.abs(sx * 1000 - beam.x) < beam.width / 2 + 58
        && Math.abs(sz * 1000 - beam.z) < beam.depth / 2 + 58)) continue;
      add(new T.CylinderGeometry(0.058, 0.056, 0.012, 20), trim, sx, y + 0.006, sz);
      add(new T.CircleGeometry(0.044, 20), spot, sx, y - 0.0007, sz).rotation.x = Math.PI / 2;
      lights.push({ ...areaLight([sx, y - 0.0007, sz], [0.031, 0, 0], [0, 0, 0.031], down, spotColor), paired: true });
    }
  }

  return { lights, cove };
}

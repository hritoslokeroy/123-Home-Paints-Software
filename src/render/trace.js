import { buildBvh } from './bvh.js';
import { sampleSurface } from './materials.js';

const pi = Math.PI;
const inversePi = 1 / pi;
const linearRgb = Float32Array.from({ length: 256 }, (_, i) => {
  const value = i / 255;
  return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
});

function sampleMap(map, u, v, color) {
  u *= map.repeat[0];
  v *= map.repeat[1];
  u = (map.wrapX ? u - Math.floor(u) : Math.max(0, Math.min(1, u))) * (map.width - 1);
  v = (1 - (map.wrapY ? v - Math.floor(v) : Math.max(0, Math.min(1, v)))) * (map.height - 1);
  const x = Math.floor(u), y = Math.floor(v);
  const sx = u - x, sy = v - y;
  const start = (y * map.width + x) * 4;
  const right = x + 1 < map.width ? 4 : 0;
  const below = y + 1 < map.height ? map.width * 4 : 0;
  for (let channel = 0; channel < 3; channel++) {
    const at = start + channel;
    const top = linearRgb[map.pixels[at]] * (1 - sx) + linearRgb[map.pixels[at + right]] * sx;
    const bottom = linearRgb[map.pixels[at + below]] * (1 - sx) + linearRgb[map.pixels[at + below + right]] * sx;
    color[channel] *= top * (1 - sy) + bottom * sy;
  }
}

function guideValue(material, nx, ny, nz, color, smooth) {
  const quantize = value => Math.max(0, Math.min(31, Math.round((value + 1) * 15.5)));
  const luma = Math.min(255, Math.round(255 * (color[0] * 0.2126 + color[1] * 0.7152 + color[2] * 0.0722)));
  return (Number(smooth) << 31) | (luma << 23) | ((material & 255) << 15) | (quantize(nz) << 10) | (quantize(ny) << 5) | quantize(nx);
}

function lerp(a, b, fraction) {
  return a + (b - a) * fraction;
}

function sampleCove(lights, x, y, z, quantile, along, weights, sample) {
  const dy = lights[0].center[1] - y;
  let total = 0;
  for (let i = 0; i < lights.length; i++) {
    const light = lights[i];
    const dx = x - light.center[0], dz = z - light.center[2];
    const alongStrip = light.axis === 0 ? dx : dz;
    const acrossStrip = light.axis === 0 ? dz : dx;
    const pastEnd = Math.max(0, Math.abs(alongStrip) - light.halfLength);
    weights[i] = 1 / (dy * dy + acrossStrip * acrossStrip + pastEnd * pastEnd);
    total += weights[i];
  }
  let choice = quantile * total;
  let index = 0;
  while (index < weights.length - 1 && choice >= weights[index]) choice -= weights[index++];
  const light = lights[index];
  const dx = x - light.center[0], dz = z - light.center[2];
  const alongStrip = light.axis === 0 ? dx : dz;
  const acrossStrip = light.axis === 0 ? dz : dx;
  const radius = Math.sqrt(dy * dy + acrossStrip * acrossStrip);
  const start = Math.atan2(-light.halfLength - alongStrip, radius);
  const end = Math.atan2(light.halfLength - alongStrip, radius);
  // Sample a uniform angle toward the long strip and convert the density back to area.
  const offset = radius * Math.tan(lerp(start, end, along));
  sample.horizontal = (alongStrip + offset) / light.halfLength;
  sample.areaWeight = (end - start) * (radius * radius + offset * offset) / (2 * radius * light.halfLength);
  sample.probability = weights[index] / total;
  return light;
}

export function createTracer(scene, camera, settings) {
  const { triangles, normals, uv, materials, materialIndices, lighting } = scene;
  const bvh = buildBvh(scene.positions, triangles);
  const { samples, bounces, width, height } = settings;
  const grid = Math.sqrt(samples);
  const hit = { triangle: 0, u: 0, v: 0, distance: 0 };
  const guide = { depth: 0, packed: 0 };
  const color = [0, 0, 0];
  const normal = [0, 0, 0];
  const brdf = [0, 0, 0];
  const glossy = [0, 0, 0];
  const radiance = [0, 0, 0];
  const weights = lighting.lights.map(light => (light.importance ?? 1) * light.area * Math.max(...light.radiance));
  const weightSum = weights.reduce((sum, weight) => sum + weight, 0);
  const cove = lighting.cove ?? [];
  const coveWeights = new Float64Array(cove.length);
  const coveSample = { horizontal: 0, areaWeight: 0, probability: 0 };
  const verticalShift = camera.verticalShift ?? 0;
  let seed = 0;

  function random() {
    seed ^= seed << 13;
    seed ^= seed >>> 17;
    seed ^= seed << 5;
    return (seed >>> 0) / 4294967296;
  }

  // Use the same diffuse and rough specular BRDF for direct light and sampled bounces.
  function evaluateBrdf(noV, noL, noH, voH, masking, alpha2, metalness, includeSpecular = true) {
    const denominator = noH * noH * (alpha2 - 1) + 1;
    const distribution = alpha2 / (pi * denominator * denominator);
    const visibility = 1 / (4 * (noL * (1 - masking) + masking) * (noV * (1 - masking) + masking));
    const fresnel = (1 - voH) ** 5;
    const diffuse = (1 - metalness) * inversePi;
    for (let channel = 0; channel < 3; channel++) {
      const f0 = lerp(0.04, color[channel], metalness);
      const f = lerp(f0, 1, fresnel);
      glossy[channel] = distribution * visibility * f;
      brdf[channel] = color[channel] * diffuse * (1 - f) + (includeSpecular ? glossy[channel] : 0);
    }
    return distribution;
  }

  function path(px, py, sample, lightPhase) {
    const u = (2 * px / width - 1) * camera.halfWidth;
    const v = (1 - 2 * py / height) * camera.halfHeight + verticalShift;
    const { eye, right, up, forward, plan } = camera;
    const rx = right[0] * u + up[0] * v, ry = right[1] * u + up[1] * v, rz = right[2] * u + up[2] * v;
    let ox = eye[0], oy = eye[1], oz = eye[2];
    let dx = forward[0], dy = forward[1], dz = forward[2];
    if (plan) {
      ox += rx; oy += ry; oz += rz;
    } else {
      dx += rx; dy += ry; dz += rz;
      const inverse = 1 / Math.sqrt(dx * dx + dy * dy + dz * dz);
      dx *= inverse; dy *= inverse; dz *= inverse;
    }

    radiance.fill(0);
    let red = 1, green = 1, blue = 1;
    let specRed = 0, specGreen = 0, specBlue = 0;
    for (let depth = 0; depth < bounces; depth++) {
      if (!bvh.hit(ox, oy, oz, dx, dy, dz, Infinity, hit)) {
        if (depth === 0) {
          radiance[0] = lighting.backdrop[0]; radiance[1] = lighting.backdrop[1]; radiance[2] = lighting.backdrop[2];
        } else {
          const sky = Math.max(0, Math.min(1, dy * 1.5 + 0.44));
          radiance[0] += red * lerp(lighting.ground[0], lighting.sky[0], sky);
          radiance[1] += green * lerp(lighting.ground[1], lighting.sky[1], sky);
          radiance[2] += blue * lerp(lighting.ground[2], lighting.sky[2], sky);
        }
        break;
      }
      const { triangle, u: bu, v: bv, distance } = hit;
      const weight = 1 - bu - bv;
      const a = triangles[triangle * 3], b = triangles[triangle * 3 + 1], c = triangles[triangle * 3 + 2];
      let nx = normals[3 * a] * weight + normals[3 * b] * bu + normals[3 * c] * bv;
      let ny = normals[3 * a + 1] * weight + normals[3 * b + 1] * bu + normals[3 * c + 1] * bv;
      let nz = normals[3 * a + 2] * weight + normals[3 * b + 2] * bu + normals[3 * c + 2] * bv;
      const inverse = 1 / Math.sqrt(nx * nx + ny * ny + nz * nz);
      if (!Number.isFinite(inverse)) break;
      const sign = nx * dx + ny * dy + nz * dz < 0 ? inverse : -inverse;
      nx *= sign; ny *= sign; nz *= sign;

      const materialId = materialIndices[triangle];
      const material = materials[materialId];
      const { metalness, emission, surface } = material;
      let roughness = material.roughness;
      color[0] = material.color[0]; color[1] = material.color[1]; color[2] = material.color[2];
      if (material.map) {
        sampleMap(material.map, uv[2 * a] * weight + uv[2 * b] * bu + uv[2 * c] * bv,
          uv[2 * a + 1] * weight + uv[2 * b + 1] * bu + uv[2 * c + 1] * bv, color);
      }
      const hx = ox + dx * distance, hy = oy + dy * distance, hz = oz + dz * distance;
      const gx = nx, gy = ny, gz = nz;
      if (surface) {
        normal[0] = nx; normal[1] = ny; normal[2] = nz;
        roughness = sampleSurface(surface, hx, hy, hz, normal, color);
        if (normal[0] * dx + normal[1] * dy + normal[2] * dz < -0.025) {
          nx = normal[0]; ny = normal[1]; nz = normal[2];
        }
      }
      if (depth === 0 && sample === 0) {
        guide.depth = distance;
        guide.packed = guideValue(materialId, nx, ny, nz, color, !material.map && roughness > 0.7 && !metalness);
      }
      if (emission) {
        // Paired area lights already account for the diffuse part of these paths.
        const glow = depth === 0 ? emission : material.reflectedEmission ?? emission;
        radiance[0] += (depth === 0 ? red : specRed) * color[0] * glow;
        radiance[1] += (depth === 0 ? green : specGreen) * color[1] * glow;
        radiance[2] += (depth === 0 ? blue : specBlue) * color[2] * glow;
        break;
      }

      if (depth === 0 && material.studioFloor) {
        const outside = Math.max(0, Math.abs(hx) - lighting.halfRoomWidth, Math.abs(hz) - lighting.halfRoomDepth);
        const shadowBlend = 0.46 * Math.max(0, 1 - outside * 0.45) ** 2;
        radiance[0] = lighting.backdrop[0] * (1 - shadowBlend);
        radiance[1] = lighting.backdrop[1] * (1 - shadowBlend);
        radiance[2] = lighting.backdrop[2] * (1 - shadowBlend);
        red = green = blue = shadowBlend;
        if (!shadowBlend) break;
      }
      // Use the geometry normal so surface relief does not offset rays into the mesh.
      ox = hx + gx * 0.00035; oy = hy + gy * 0.00035; oz = hz + gz * 0.00035;
      const noV = Math.max(0.0001, -(nx * dx + ny * dy + nz * dz));
      const alpha2 = roughness ** 4;
      const masking = (roughness + 1) ** 2 * 0.125;
      const quantile = depth === 0 ? (sample + lightPhase) / samples : random();
      const coveChance = material.coveReceiver && cove.length && ny < -0.9 && oy > cove[0].center[1] ? 0.78 : 0;
      let light, probability, areaWeight = 1;
      let horizontal = random(), vertical = random() * 2 - 1;
      if (quantile < coveChance) {
        light = sampleCove(cove, ox, oy, oz, quantile / coveChance, horizontal, coveWeights, coveSample);
        horizontal = coveSample.horizontal;
        probability = coveSample.probability * coveChance;
        areaWeight = coveSample.areaWeight;
      } else {
        let choice = (quantile - coveChance) / (1 - coveChance) * weightSum;
        let index = 0;
        while (index < weights.length - 1 && choice >= weights[index]) choice -= weights[index++];
        light = lighting.lights[index];
        probability = (1 - coveChance) * weights[index] / weightSum;
        horizontal = horizontal * 2 - 1;
      }
      let lx = light.center[0] + light.across[0] * horizontal + light.along[0] * vertical - ox;
      let ly = light.center[1] + light.across[1] * horizontal + light.along[1] * vertical - oy;
      let lz = light.center[2] + light.across[2] * horizontal + light.along[2] * vertical - oz;
      const squared = lx * lx + ly * ly + lz * lz;
      const length = Math.sqrt(squared);
      lx /= length; ly /= length; lz /= length;
      const noL = nx * lx + ny * ly + nz * lz;
      const facing = -(light.normal[0] * lx + light.normal[1] * ly + light.normal[2] * lz);
      if (noL > 0 && facing > 0 && !bvh.hit(ox, oy, oz, lx, ly, lz, length - 0.0007)) {
        const sx = lx - dx, sy = ly - dy, sz = lz - dz;
        const scale = 1 / Math.sqrt(sx * sx + sy * sy + sz * sz);
        const noH = Math.max(0, Math.min(1, (nx * sx + ny * sy + nz * sz) * scale));
        const voH = Math.max(0, Math.min(1, -(dx * sx + dy * sy + dz * sz) * scale));
        evaluateBrdf(noV, noL, noH, voH, masking, alpha2, metalness, !light.paired || depth + 1 >= bounces);
        const strength = Math.min(9, noL * facing * light.area * areaWeight / (probability * Math.max(0.001, squared)));
        radiance[0] += red * brdf[0] * light.radiance[0] * strength;
        radiance[1] += green * brdf[1] * light.radiance[1] * strength;
        radiance[2] += blue * brdf[2] * light.radiance[2] * strength;
      }
      if (depth + 1 >= bounces) break;

      const specularProbability = 0.20 + metalness * 0.66 + (1 - metalness) * Math.max(0, 0.47 - roughness) * 0.50;
      const specular = random() < specularProbability;
      const radial = random();
      const azimuth = random() * 2 * pi;
      const normalZ = specular ? Math.sqrt((1 - radial) / (1 + (alpha2 - 1) * radial)) : Math.sqrt(1 - radial);
      const tangentRadius = Math.sqrt(Math.max(0, 1 - normalZ * normalZ));
      const tangentX = Math.cos(azimuth) * tangentRadius, tangentY = Math.sin(azimuth) * tangentRadius;
      // Build a tangent frame directly from the surface normal.
      const handed = nz >= 0 ? 1 : -1;
      const slope = -1 / (handed + nz);
      const cross = nx * ny * slope;
      let bx = tangentX * (1 + handed * nx * nx * slope) + tangentY * cross + nx * normalZ;
      let by = tangentX * handed * cross + tangentY * (handed + ny * ny * slope) + ny * normalZ;
      let bz = -tangentX * handed * nx - tangentY * ny + nz * normalZ;
      if (specular) {
        const reflection = -2 * (dx * bx + dy * by + dz * bz);
        bx = dx + bx * reflection; by = dy + by * reflection; bz = dz + bz * reflection;
      }
      const nextDot = nx * bx + ny * by + nz * bz;
      if (nextDot <= 0 || (surface && gx * bx + gy * by + gz * bz <= 0)) break;
      const sx = bx - dx, sy = by - dy, sz = bz - dz;
      const scale = 1 / Math.sqrt(sx * sx + sy * sy + sz * sz);
      const noH = Math.max(0, Math.min(1, (nx * sx + ny * sy + nz * sz) * scale));
      const voH = Math.max(0.0001, Math.min(1, -(dx * sx + dy * sy + dz * sz) * scale));
      const distribution = evaluateBrdf(noV, nextDot, noH, voH, masking, alpha2, metalness);
      const pdf = (1 - specularProbability) * nextDot * inversePi + specularProbability * distribution * noH / (4 * voH);
      const importance = nextDot / Math.max(0.0001, pdf);
      red *= Math.min(1.9, brdf[0] * importance);
      green *= Math.min(1.9, brdf[1] * importance);
      blue *= Math.min(1.9, brdf[2] * importance);
      const throughput = Math.max(red, green, blue);
      if (throughput < 0.004) break;
      if (depth > 0) {
        // Keep a probability-weighted subset of low-energy paths at deeper bounces.
        const survival = Math.max(0.22, Math.min(0.92, Math.sqrt(throughput)));
        if (random() >= survival) break;
        red /= survival; green /= survival; blue /= survival;
      }
      specRed = red * glossy[0] / Math.max(0.0001, brdf[0]);
      specGreen = green * glossy[1] / Math.max(0.0001, brdf[1]);
      specBlue = blue * glossy[2] / Math.max(0.0001, brdf[2]);
      dx = bx; dy = by; dz = bz;
    }
  }

  return function renderRows(start, end) {
    const values = new Float32Array((end - start) * width * 4);
    const guides = new Uint32Array((end - start) * width);
    for (let y = start; y < end; y++) {
      for (let x = 0; x < width; x++) {
        const pixel = (y - start) * width + x;
        const offset = pixel * 4;
        seed = (Math.imul(y * width + x + 1, 747796405) ^ 0xa37ad41d) >>> 0 || 1;
        const lightPhase = random();
        guide.depth = guide.packed = 0;
        let red = 0, green = 0, blue = 0;
        for (let sample = 0; sample < samples; sample++) {
          const horizontal = (sample % grid + random()) / grid;
          const vertical = (Math.floor(sample / grid) + random()) / grid;
          path(x + horizontal, y + vertical, sample, lightPhase);
          red += Math.min(12, radiance[0]);
          green += Math.min(12, radiance[1]);
          blue += Math.min(12, radiance[2]);
        }
        values[offset] = red / samples;
        values[offset + 1] = green / samples;
        values[offset + 2] = blue / samples;
        values[offset + 3] = guide.depth;
        guides[pixel] = guide.packed;
      }
    }
    return { values, guides };
  };
}

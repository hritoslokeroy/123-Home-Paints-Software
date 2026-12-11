export const maxPhotoBytes = 40 * 1024 * 1024;
export const maxPhotoPixels = 30_000_000;
export const inferenceSize = 384;
export const acceptedPhotos = '.jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp';

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const luma = (r, g, b) => Math.round((54 * r + 183 * g + 19 * b) / 256);
const linear = value => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
const srgb = value => value <= 0.0031308 ? value * 12.92 : 1.055 * value ** (1 / 2.4) - 0.055;

export function photoSize(width, height, longest) {
  const ratio = Math.min(1, longest / Math.max(width, height));
  return [Math.max(1, Math.round(width * ratio)), Math.max(1, Math.round(height * ratio))];
}

export function wallReference(rgba, mask) {
  const counts = new Uint32Array(256);
  let total = 0;
  for (let i = 0; i < mask.length; i++) {
    if (mask[i] < 160) continue;
    const p = i * 4;
    counts[luma(rgba[p], rgba[p + 1], rgba[p + 2])]++;
    total++;
  }
  if (!total) return 175;
  let cumulative = 0;
  for (let value = 0; value < counts.length; value++) {
    cumulative += counts[value];
    if (cumulative >= total * 0.6) return Math.max(30, value);
  }
  return 175;
}

function paintTones(hex, reference) {
  const base = [1, 3, 5].map(offset => linear(Number.parseInt(hex.slice(offset, offset + 2), 16) / 255));
  const light = linear(reference / 255) + 0.012;
  const tones = new Uint8ClampedArray(256 * 3);
  for (let i = 0; i < 256; i++) {
    const illumination = (linear(i / 255) + 0.012) / light;
    for (let channel = 0; channel < 3; channel++) {
      const target = base[channel];
      const value = illumination <= 1 ? target * illumination
        : target + (1 - target) * (1 - Math.exp(-(illumination - 1) * target / (1.15 - target)));
      tones[i * 3 + channel] = srgb(value) * 255;
    }
  }
  return tones;
}

export function recolourPhoto(rgba, width, height, mask, maskWidth, maskHeight, hex, reference) {
  recolourWalls(rgba, width, height, mask, maskWidth, maskHeight, null, [hex], reference);
}

export function recolourWalls(rgba, width, height, mask, maskWidth, maskHeight, walls, shades, reference) {
  const palettes = new Map();
  const tables = shades.map(hex => {
    if (!hex) return null;
    if (!palettes.has(hex)) palettes.set(hex, paintTones(hex, reference));
    return palettes.get(hex);
  });
  if (!palettes.size) return;

  if (maskWidth === width && maskHeight === height) {
    for (let i = 0; i < mask.length; i++) {
      if (!mask[i]) continue;
      const tones = tables[walls?.[i] ?? 0];
      if (tones) blendColour(rgba, i * 4, tones, mask[i] / 255);
    }
    return;
  }

  const left = new Int32Array(width), right = new Int32Array(width), blendX = new Float32Array(width);
  for (let x = 0; x < width; x++) {
    const at = clamp((x + 0.5) * maskWidth / width - 0.5, 0, maskWidth - 1);
    left[x] = Math.floor(at);
    right[x] = Math.min(maskWidth - 1, left[x] + 1);
    blendX[x] = at - left[x];
  }
  for (let y = 0; y < height; y++) {
    const at = clamp((y + 0.5) * maskHeight / height - 0.5, 0, maskHeight - 1);
    const row = Math.floor(at);
    const top = row * maskWidth, bottom = Math.min(maskHeight - 1, row + 1) * maskWidth;
    const blendY = at - row;
    for (let x = 0, i = y * width; x < width; x++, i++) {
      const tl = top + left[x], tr = top + right[x], bl = bottom + left[x], br = bottom + right[x];
      const a = mask[tl] * (1 - blendX[x]) * (1 - blendY);
      const b = mask[tr] * blendX[x] * (1 - blendY);
      const c = mask[bl] * (1 - blendX[x]) * blendY;
      const d = mask[br] * blendX[x] * blendY;
      const coverage = a + b + c + d;
      if (coverage < 1) continue;

      const p = i * 4;
      if (!walls) {
        if (tables[0]) blendColour(rgba, p, tables[0], coverage / 255);
        continue;
      }
      const first = tables[walls[tl]], second = tables[walls[tr]], third = tables[walls[bl]], fourth = tables[walls[br]];
      if (first === second && first === third && first === fourth) {
        if (first) blendColour(rgba, p, first, coverage / 255);
        continue;
      }

      const tone = luma(rgba[p], rgba[p + 1], rgba[p + 2]) * 3;
      // Blend each region's contribution against the original pixel at shared edges.
      for (let channel = 0; channel < 3; channel++) {
        const original = rgba[p + channel], shade = tone + channel;
        const change = (first ? a * (first[shade] - original) : 0) + (second ? b * (second[shade] - original) : 0)
          + (third ? c * (third[shade] - original) : 0) + (fourth ? d * (fourth[shade] - original) : 0);
        rgba[p + channel] = original + change / 255;
      }
    }
  }
}

function blendColour(rgba, p, tones, weight) {
  const tone = luma(rgba[p], rgba[p + 1], rgba[p + 2]) * 3;
  for (let c = 0; c < 3; c++) rgba[p + c] += (tones[tone + c] - rgba[p + c]) * weight;
}

export function showWallMask(rgba, mask, walls, selectedWall) {
  for (let i = 0; i < mask.length; i++) {
    const selected = !walls || walls[i] === selectedWall;
    const alpha = mask[i] / 255 * (selected ? 0.52 : 0.31);
    const p = i * 4;
    rgba[p] += ((selected ? 64 : 119) - rgba[p]) * alpha;
    rgba[p + 1] += ((selected ? 218 : 141) - rgba[p + 1]) * alpha;
    rgba[p + 2] += ((selected ? 174 : 196) - rgba[p + 2]) * alpha;
  }
}

export function brushMask(mask, width, height, from, to, radius, add, walls, selectedWall) {
  const distance = Math.hypot(to.x - from.x, to.y - from.y);
  const steps = Math.max(1, Math.ceil(distance / (radius * 0.4)));
  for (let step = 0; step <= steps; step++) {
    const cx = from.x + (to.x - from.x) * step / steps;
    const cy = from.y + (to.y - from.y) * step / steps;
    const x0 = Math.max(0, Math.floor(cx - radius)), x1 = Math.min(width - 1, Math.ceil(cx + radius));
    const y0 = Math.max(0, Math.floor(cy - radius)), y1 = Math.min(height - 1, Math.ceil(cy + radius));
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const coverage = clamp((radius - Math.hypot(x - cx, y - cy)) / Math.max(1.2, radius * 0.12), 0, 1);
        const at = y * width + x;
        if (walls && walls[at] !== selectedWall) {
          if (!add || mask[at] || !coverage) continue;
          walls[at] = selectedWall;
        }
        mask[at] = add ? Math.max(mask[at], coverage * 255) : Math.min(mask[at], (1 - coverage) * 255);
      }
    }
  }
}

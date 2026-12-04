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
  const tones = paintTones(hex, reference);
  const sameSize = maskWidth === width && maskHeight === height;
  const left = new Int32Array(width), right = new Int32Array(width), blendX = new Float32Array(width);
  if (!sameSize) {
    for (let x = 0; x < width; x++) {
      const at = clamp((x + 0.5) * maskWidth / width - 0.5, 0, maskWidth - 1);
      left[x] = Math.floor(at);
      right[x] = Math.min(maskWidth - 1, left[x] + 1);
      blendX[x] = at - left[x];
    }
  }
  for (let y = 0; y < height; y++) {
    const at = clamp((y + 0.5) * maskHeight / height - 0.5, 0, maskHeight - 1);
    const first = Math.floor(at), second = Math.min(maskHeight - 1, first + 1);
    const blendY = at - first;
    for (let x = 0, i = y * width; x < width; x++, i++) {
      let amount = mask[i];
      if (!sameSize) {
        const top = mask[first * maskWidth + left[x]] * (1 - blendX[x]) + mask[first * maskWidth + right[x]] * blendX[x];
        const bottom = mask[second * maskWidth + left[x]] * (1 - blendX[x]) + mask[second * maskWidth + right[x]] * blendX[x];
        amount = top * (1 - blendY) + bottom * blendY;
      }
      if (amount < 1) continue;
      const p = i * 4;
      const tone = luma(rgba[p], rgba[p + 1], rgba[p + 2]) * 3;
      for (let c = 0; c < 3; c++) rgba[p + c] += (tones[tone + c] - rgba[p + c]) * amount / 255;
    }
  }
}

export function showWallMask(rgba, mask) {
  for (let i = 0; i < mask.length; i++) {
    const alpha = mask[i] / 255 * 0.52;
    const p = i * 4;
    rgba[p] += (64 - rgba[p]) * alpha;
    rgba[p + 1] += (218 - rgba[p + 1]) * alpha;
    rgba[p + 2] += (174 - rgba[p + 2]) * alpha;
  }
}

export function brushMask(mask, width, height, from, to, radius, add) {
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
        mask[at] = add ? Math.max(mask[at], coverage * 255) : Math.min(mask[at], (1 - coverage) * 255);
      }
    }
  }
}

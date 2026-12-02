function denoise(values, guides, width, height, passes) {
  const scratch = new Float32Array(values.length);
  for (let pass = 0; pass < passes; pass++) {
    const step = 1 << pass;
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const pixel = y * width + x;
        const at = pixel * 4;
        const depth = values[at + 3];
        let red = values[at] * 1.6, green = values[at + 1] * 1.6, blue = values[at + 2] * 1.6, total = 1.6;
        const center = guides[pixel];
        if (depth > 0 && (pass < 3 || center >>> 31)) {
          const tolerance = (0.025 + depth * 0.012) * step;
          for (let dy = -step; dy <= step; dy += step) {
            if (y + dy < 0 || y + dy >= height) continue;
            for (let dx = -step; dx <= step; dx += step) {
              if ((!dx && !dy) || x + dx < 0 || x + dx >= width) continue;
              const neighbor = pixel + dy * width + dx;
              const other = guides[neighbor];
              if ((center ^ other) & 0x7f8000) continue;
              const distance = Math.abs(depth - values[neighbor * 4 + 3]);
              if (distance > tolerance || values[neighbor * 4 + 3] === 0) continue;
              const normalDifference = Math.abs((center & 31) - (other & 31))
                + Math.abs(((center >> 5) & 31) - ((other >> 5) & 31))
                + Math.abs(((center >> 10) & 31) - ((other >> 10) & 31));
              if (normalDifference > 6) continue;
              const colorDifference = Math.abs(((center >>> 23) & 255) - ((other >>> 23) & 255));
              if (colorDifference > 19) continue;
              const strength = (dx && dy ? 0.54 : 0.87) / (1 + distance / tolerance + normalDifference * 0.25 + colorDifference * 0.22);
              red += values[neighbor * 4] * strength;
              green += values[neighbor * 4 + 1] * strength;
              blue += values[neighbor * 4 + 2] * strength;
              total += strength;
            }
          }
        }
        scratch[at] = red / total;
        scratch[at + 1] = green / total;
        scratch[at + 2] = blue / total;
        scratch[at + 3] = depth;
      }
    }
    values.set(scratch);
  }
}

function softenHighlights(values, width, height) {
  const block = 4;
  const columns = Math.ceil(width / block), rows = Math.ceil(height / block);
  const highlights = new Float32Array(columns * rows * 3);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const at = (y * width + x) * 4;
      const luma = values[at] * 0.2126 + values[at + 1] * 0.7152 + values[at + 2] * 0.0722;
      if (luma < 1.35) continue;
      const strength = 0.12 * (1 - 1.35 / luma) / (block * block);
      const cell = (Math.floor(y / block) * columns + Math.floor(x / block)) * 3;
      for (let channel = 0; channel < 3; channel++) highlights[cell + channel] += values[at + channel] * strength;
    }
  }

  const blurred = new Float32Array(highlights.length);
  const kernel = [1, 2, 1];
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < columns; x++) {
      const dest = (y * columns + x) * 3;
      for (let dy = -1; dy <= 1; dy++) {
        const sourceY = Math.max(0, Math.min(rows - 1, y + dy));
        for (let dx = -1; dx <= 1; dx++) {
          const sourceX = Math.max(0, Math.min(columns - 1, x + dx));
          const source = (sourceY * columns + sourceX) * 3;
          const weight = kernel[dy + 1] * kernel[dx + 1] / 16;
          for (let channel = 0; channel < 3; channel++) blurred[dest + channel] += highlights[source + channel] * weight;
        }
      }
    }
  }

  for (let y = 0; y < height; y++) {
    const fy = Math.max(0, y / block - 0.375);
    const top = Math.floor(fy), bottom = Math.min(rows - 1, top + 1), v = fy - top;
    for (let x = 0; x < width; x++) {
      const fx = Math.max(0, x / block - 0.375);
      const left = Math.floor(fx), right = Math.min(columns - 1, left + 1), u = fx - left;
      const at = (y * width + x) * 4;
      for (let channel = 0; channel < 3; channel++) {
        const a = blurred[(top * columns + left) * 3 + channel] * (1 - u) + blurred[(top * columns + right) * 3 + channel] * u;
        const b = blurred[(bottom * columns + left) * 3 + channel] * (1 - u) + blurred[(bottom * columns + right) * 3 + channel] * u;
        values[at + channel] += a * (1 - v) + b * v;
      }
    }
  }
}

export function encodePixels(values, guides, width, height, exposure, passes = 2, glow = false) {
  if (passes) denoise(values, guides, width, height, passes);
  if (glow) softenHighlights(values, width, height);
  const image = new Uint8ClampedArray(width * height * 4);
  const lookup = Uint8ClampedArray.from({ length: 4096 }, (_, i) => {
    const value = i / 256 * exposure;
    const mapped = Math.max(0, Math.min(1, value * (2.51 * value + 0.03) / (value * (2.43 * value + 0.59) + 0.14)));
    const srgb = mapped <= 0.0031308 ? 12.92 * mapped : 1.055 * mapped ** (1 / 2.4) - 0.055;
    return srgb * 255;
  });
  for (let i = 0; i < image.length; i += 4) {
    for (let channel = 0; channel < 3; channel++) {
      const brightness = Math.min(4095, Math.max(0, Math.round(values[i + channel] * 256)));
      image[i + channel] = lookup[brightness];
    }
    image[i + 3] = 255;
  }
  return image;
}

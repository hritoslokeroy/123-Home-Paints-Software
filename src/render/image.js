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

export function encodePixels(values, guides, width, height, exposure, passes = 2) {
  if (passes) denoise(values, guides, width, height, passes);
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

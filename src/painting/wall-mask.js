const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

export function wallScores(logits, width, height, classes) {
  const scores = new Float32Array(width * height);
  for (let i = 0; i < scores.length; i++) {
    const start = i * classes;
    let other = logits[start];
    for (let label = 2; label < classes; label++) other = Math.max(other, logits[start + label]);
    scores[i] = clamp(0.5 + (logits[start + 1] - other) * 0.27, 0, 1);
  }
  return scores;
}

function boxMean(input, width, height, radius) {
  const horizontal = new Float32Array(input.length), result = new Float32Array(input.length);
  for (let y = 0; y < height; y++) {
    const row = y * width;
    let sum = 0;
    for (let x = 0; x <= Math.min(radius, width - 1); x++) sum += input[row + x];
    for (let x = 0; x < width; x++) {
      horizontal[row + x] = sum / (Math.min(width - 1, x + radius) - Math.max(0, x - radius) + 1);
      if (x >= radius) sum -= input[row + x - radius];
      if (x + radius + 1 < width) sum += input[row + x + radius + 1];
    }
  }
  for (let x = 0; x < width; x++) {
    let sum = 0;
    for (let y = 0; y <= Math.min(radius, height - 1); y++) sum += horizontal[y * width + x];
    for (let y = 0; y < height; y++) {
      result[y * width + x] = sum / (Math.min(height - 1, y + radius) - Math.max(0, y - radius) + 1);
      if (y >= radius) sum -= horizontal[(y - radius) * width + x];
      if (y + radius + 1 < height) sum += horizontal[(y + radius + 1) * width + x];
    }
  }
  return result;
}

export function refineWallMask(scores, gridWidth, gridHeight, validWidth, validHeight, rgba, width, height) {
  const count = width * height;
  const shade = new Float32Array(count), mask = new Float32Array(count);
  const square = new Float32Array(count), product = new Float32Array(count);
  for (let y = 0; y < height; y++) {
    const sy = clamp((y + 0.5) * validHeight / height - 0.5, 0, gridHeight - 1);
    const y0 = Math.floor(sy), y1 = Math.min(gridHeight - 1, y0 + 1), fy = sy - y0;
    for (let x = 0, i = y * width; x < width; x++, i++) {
      const sx = clamp((x + 0.5) * validWidth / width - 0.5, 0, gridWidth - 1);
      const x0 = Math.floor(sx), x1 = Math.min(gridWidth - 1, x0 + 1), fx = sx - x0;
      const a = scores[y0 * gridWidth + x0] * (1 - fx) + scores[y0 * gridWidth + x1] * fx;
      const b = scores[y1 * gridWidth + x0] * (1 - fx) + scores[y1 * gridWidth + x1] * fx;
      mask[i] = a + (b - a) * fy;
      const p = i * 4;
      shade[i] = (0.2126 * rgba[p] + 0.7152 * rgba[p + 1] + 0.0722 * rgba[p + 2]) / 255;
      square[i] = shade[i] * shade[i];
      product[i] = shade[i] * mask[i];
    }
  }

  // A guided filter aligns the coarse semantic mask to edges in the photograph.
  const radius = Math.max(2, Math.round(Math.max(width, height) / 155));
  const meanShade = boxMean(shade, width, height, radius), meanMask = boxMean(mask, width, height, radius);
  const meanSquare = boxMean(square, width, height, radius), meanProduct = boxMean(product, width, height, radius);
  for (let i = 0; i < count; i++) {
    const variance = meanSquare[i] - meanShade[i] * meanShade[i];
    square[i] = (meanProduct[i] - meanShade[i] * meanMask[i]) / (variance + 0.0011);
    product[i] = meanMask[i] - square[i] * meanShade[i];
  }
  const slope = boxMean(square, width, height, radius), offset = boxMean(product, width, height, radius);
  const bytes = new Uint8ClampedArray(count);
  for (let i = 0; i < count; i++) {
    const probability = slope[i] * shade[i] + offset[i];
    const edge = clamp((probability - 0.43) / 0.32, 0, 1);
    bytes[i] = edge * edge * (3 - 2 * edge) * rgba[i * 4 + 3];
  }
  return bytes;
}

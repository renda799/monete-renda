"use strict";

// Compare the relief pattern on the common face of euro coins.
function coinDescriptor(image) {
  const size = 160;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, size, size);
  const scale = size / Math.max(image.width, image.height);
  ctx.drawImage(image, (size - image.width * scale) / 2, (size - image.height * scale) / 2,
    image.width * scale, image.height * scale);
  const pixels = ctx.getImageData(0, 0, size, size).data;
  const gray = (x, y) => {
    const i = (y * size + x) * 4;
    return pixels[i] * .299 + pixels[i + 1] * .587 + pixels[i + 2] * .114;
  };
  const border = [gray(1, 1), gray(158, 1), gray(1, 158), gray(158, 158)].sort((a,b) => a-b);
  if (border[3] - border[0] > 28) return null;
  const background = (border[1] + border[2]) / 2;
  const rows = new Array(size).fill(0), columns = new Array(size).fill(0);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (Math.abs(gray(x, y) - background) > 27) {
        rows[y]++;
        columns[x]++;
      }
    }
  }
  const extent = (counts) => [counts.findIndex((n) => n > 10), size - 1 - [...counts].reverse().findIndex((n) => n > 10)];
  const [left, right] = extent(columns), [top, bottom] = extent(rows);
  const width = right - left, height = bottom - top;
  if (left < 1 || top < 1 || right >= size - 1 || bottom >= size - 1 ||
      Math.min(width, height) < 38 || Math.abs(width - height) > Math.max(width, height) * .17) return null;
  const x0 = (left + right) / 2, y0 = (top + bottom) / 2;
  const ring = Array.from({ length: 10 }, (_, radial) => {
    const r = (radial + 1) * (width + height) / 48;
    const values = Array.from({ length: 64 }, (_, angle) => {
      const t = angle * Math.PI / 32;
      const x = Math.round(x0 + Math.cos(t) * r), y = Math.round(y0 + Math.sin(t) * r);
      let energy = 0;
      for (let dy = -2; dy <= 2; dy++) {
        for (let dx = -2; dx <= 2; dx++) {
          energy += Math.abs(gray(x + dx + 1, y + dy) - gray(x + dx - 1, y + dy)) +
            Math.abs(gray(x + dx, y + dy + 1) - gray(x + dx, y + dy - 1));
        }
      }
      return Math.log1p(energy / 25);
    });
    const mean = values.reduce((a,b) => a+b, 0) / 64;
    const sigma = Math.sqrt(values.reduce((sum,v) => sum + (v - mean) ** 2, 0) / 64);
    return values.map((v) => Math.round(32 * (v - mean) / Math.max(.25, sigma)));
  });
  return ring;
}

function visualDenomination(descriptor, references) {
  if (!descriptor) return "";
  const scores = new Map();
  for (const { value, rings } of references) {
    let best = 0;
    for (let shift = 0; shift < 64; shift++) {
      let dot = 0, a2 = 0, b2 = 0;
      for (let r = 0; r < rings.length; r++) {
        for (let a = 0; a < 64; a++) {
          const x = descriptor[r][a], y = rings[r][(a + shift) % 64];
          dot += x * y;
          a2 += x * x;
          b2 += y * y;
        }
      }
      best = Math.max(best, dot / Math.sqrt(a2 * b2 || 1));
    }
    scores.set(value, Math.max(scores.get(value) || 0, best));
  }
  const [first, second] = [...scores.entries()].sort((a,b) => b[1] - a[1]);
  return first && first[1] >= .68 && first[1] - (second?.[1] || 0) >= .16 ? first[0] : "";
}

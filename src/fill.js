/**
 * Pure parts of the Procreate-style "drag colour into a closed region" fill.
 * The browser layer rasterises ink barriers and turns the resulting patch
 * into a PNG; everything here stays independent of Canvas so it can be tested
 * with Node.
 */

export const FILL_ALPHA_THRESHOLD = 0.38;

function hexToRgb(hex) {
  const match = /^#([0-9a-fA-F]{6})$/.exec(typeof hex === 'string' ? hex : '');
  if (!match) return { r: 35, g: 38, b: 45 };
  const value = parseInt(match[1], 16);
  return { r: (value >> 16) & 255, g: (value >> 8) & 255, b: value & 255 };
}

/**
 * 4-neighbour flood fill from a seed pixel.
 *
 * @param {Uint8ClampedArray} rgba barrier mask pixels (only alpha is used)
 * @param {number} width
 * @param {number} height
 * @param {number} seedX
 * @param {number} seedY
 * @param {number} threshold alpha >= threshold counts as a wall
 * @returns {{ok: true, mask: Uint8Array, bounds: {minX:number,minY:number,maxX:number,maxY:number}, count:number, touchesEdge:boolean} | {ok:false, reason:string}}
 */
export function floodFillRegion(rgba, width, height, seedX, seedY, threshold = FILL_ALPHA_THRESHOLD) {
  const w = Math.max(1, Math.round(width));
  const h = Math.max(1, Math.round(height));
  const sx = Math.round(seedX);
  const sy = Math.round(seedY);
  if (sx < 0 || sy < 0 || sx >= w || sy >= h) return { ok: false, reason: 'outside' };
  if (!rgba || rgba.length < w * h * 4) return { ok: false, reason: 'bad-mask' };
  const thresholdByte = Math.round(Math.max(0, Math.min(1, threshold)) * 255);
  const blocked = new Uint8Array(w * h);
  for (let i = 0, p = 3; i < blocked.length; i++, p += 4) {
    if (rgba[p] >= thresholdByte) blocked[i] = 1;
  }
  const start = sy * w + sx;
  if (blocked[start]) return { ok: false, reason: 'blocked' };

  const mask = new Uint8Array(w * h);
  const queue = new Int32Array(w * h);
  let head = 0;
  let tail = 0;
  mask[start] = 1;
  queue[tail++] = start;
  let minX = sx;
  let maxX = sx;
  let minY = sy;
  let maxY = sy;
  let count = 0;

  const visit = (idx, px, py) => {
    if (blocked[idx] || mask[idx]) return;
    mask[idx] = 1;
    queue[tail++] = idx;
    if (px < minX) minX = px;
    if (px > maxX) maxX = px;
    if (py < minY) minY = py;
    if (py > maxY) maxY = py;
  };

  while (head < tail) {
    const idx = queue[head++];
    count += 1;
    const px = idx % w;
    const py = (idx / w) | 0;
    if (px > 0) visit(idx - 1, px - 1, py);
    if (px < w - 1) visit(idx + 1, px + 1, py);
    if (py > 0) visit(idx - w, px, py - 1);
    if (py < h - 1) visit(idx + w, px, py + 1);
  }

  const bounds = { minX, minY, maxX, maxY };
  const touchesEdge = minX <= 0 || minY <= 0 || maxX >= w - 1 || maxY >= h - 1;
  return { ok: true, mask, bounds, count, touchesEdge };
}

/**
 * Crop the filled mask and turn it into RGBA pixels for a small PNG patch.
 * One transparent pixel of padding avoids hard clipping at image edges.
 */
export function buildFillPatchRGBA(mask, width, height, bounds, color, padding = 1) {
  const w = Math.max(1, Math.round(width));
  const h = Math.max(1, Math.round(height));
  const pad = Math.max(0, Math.round(padding));
  const x0 = Math.max(0, bounds.minX - pad);
  const y0 = Math.max(0, bounds.minY - pad);
  const x1 = Math.min(w - 1, bounds.maxX + pad);
  const y1 = Math.min(h - 1, bounds.maxY + pad);
  const patchW = x1 - x0 + 1;
  const patchH = y1 - y0 + 1;
  const data = new Uint8ClampedArray(patchW * patchH * 4);
  const rgb = hexToRgb(color);
  for (let y = 0; y < patchH; y++) {
    for (let x = 0; x < patchW; x++) {
      const src = (y0 + y) * w + (x0 + x);
      if (!mask[src]) continue;
      const dst = (y * patchW + x) * 4;
      data[dst] = rgb.r;
      data[dst + 1] = rgb.g;
      data[dst + 2] = rgb.b;
      data[dst + 3] = 255;
    }
  }
  return { pixelX: x0, pixelY: y0, width: patchW, height: patchH, data };
}

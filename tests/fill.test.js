import test from 'node:test';
import assert from 'node:assert/strict';
import { buildFillPatchRGBA, floodFillRegion } from '../src/fill.js';

function barrierMask(width, height, isWall) {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (isWall(x, y)) {
        const i = (y * width + x) * 4;
        data[i + 3] = 255;
      }
    }
  }
  return data;
}

test('flood fill stays inside a closed barrier', () => {
  const w = 24;
  const h = 20;
  const rgba = barrierMask(w, h, (x, y) => (x === 5 || x === 18 || y === 4 || y === 15) && x >= 5 && x <= 18 && y >= 4 && y <= 15);
  const result = floodFillRegion(rgba, w, h, 10, 10, 0.38);
  assert.equal(result.ok, true);
  assert.equal(result.touchesEdge, false);
  assert.equal(result.mask[10 * w + 10], 1);
  assert.equal(result.mask[2 * w + 2], 0);
  assert.deepEqual(result.bounds, { minX: 6, minY: 5, maxX: 17, maxY: 14 });
  assert.equal(result.count, 12 * 10);
});

test('flood fill reports open regions and wall seeds', () => {
  const w = 12;
  const h = 10;
  const open = barrierMask(w, h, (x, y) => y === 4 && x > 2 && x < 9);
  const result = floodFillRegion(open, w, h, 0, 0, 0.38);
  assert.equal(result.ok, true);
  assert.equal(result.touchesEdge, true);
  assert.equal(result.mask[5 * w + 5], 1);
  const blocked = floodFillRegion(open, w, h, 5, 4, 0.38);
  assert.deepEqual(blocked, { ok: false, reason: 'blocked' });
  assert.deepEqual(floodFillRegion(open, w, h, -1, 0, 0.38), { ok: false, reason: 'outside' });
});

test('fill patch crops to the region, keeps colour and transparent padding', () => {
  const w = 9;
  const h = 9;
  const rgba = barrierMask(w, h, (x, y) => x === 2 || x === 6 || y === 2 || y === 6);
  const region = floodFillRegion(rgba, w, h, 4, 4, 0.38);
  assert.equal(region.ok, true);
  const patch = buildFillPatchRGBA(region.mask, w, h, region.bounds, '#2F7FEA', 1);
  assert.equal(patch.width, 5);
  assert.equal(patch.height, 5);
  const center = (2 * patch.width + 2) * 4;
  assert.deepEqual(Array.from(patch.data.slice(center, center + 4)), [47, 127, 234, 255]);
  const corner = 0;
  assert.equal(patch.data[corner + 3], 0);
});

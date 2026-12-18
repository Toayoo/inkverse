import test from 'node:test';
import assert from 'node:assert/strict';
import { findFirstHit, hitTestStroke } from '../src/erase.js';

const pen = {
  tool: 'pen',
  size: 10,
  opacity: 1,
  smoothing: 0.3,
  points: [0, 0, 1, 100, 0, 1]
};

test('whole-stroke eraser hits the drawn ink, not the empty bounding box', () => {
  assert.equal(hitTestStroke(pen, 50, 0, 8), true);
  assert.equal(hitTestStroke(pen, 50, 3, 8), true);
  assert.equal(hitTestStroke(pen, 50, 20, 8), false);
  assert.equal(hitTestStroke(pen, -20, 0, 8), false);
  assert.equal(hitTestStroke(pen, -12, 0, 8), true);
});

test('wide pressure widens the hit target', () => {
  const thick = { ...pen, size: 40, points: [0, 0, 1, 100, 0, 1] };
  assert.equal(hitTestStroke(pen, 50, 12, 2), false);
  assert.equal(hitTestStroke(thick, 50, 12, 2), true);
});

test('eraser strokes and object eraser cannot be erased as objects', () => {
  const pixelEraser = { ...pen, tool: 'eraser' };
  assert.equal(hitTestStroke(pixelEraser, 50, 0, 30), false);
  const objectEraserAttempt = { ...pen, tool: 'objectEraser' };
  assert.equal(hitTestStroke(objectEraserAttempt, 50, 0, 30), false);
  const customSnapshot = {
    ...pen,
    tool: 'custom_x',
    brush: { erase: true, minWidth: 1, maxWidth: 1, pressureCurve: 1, grain: 0, tip: 'round', taperStart: 0, taperEnd: 0, blend: 'source-over' }
  };
  // Imported snapshots cannot turn a custom brush into an eraser; it stays ink.
  assert.equal(hitTestStroke(customSnapshot, 50, 0, 30), true);
});

test('findFirstHit returns the first intersected stroke', () => {
  const other = { ...pen, points: [0, 40, 1, 100, 40, 1] };
  assert.equal(findFirstHit([other, pen], 50, 2, 6), 1);
  assert.equal(findFirstHit([other, pen], 50, 100, 6), -1);
});

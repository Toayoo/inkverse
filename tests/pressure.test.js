import test from 'node:test';
import assert from 'node:assert/strict';
import { chooseEventPressure, penPressureOrNull } from '../src/pressure.js';

test('coalesced pen samples with zero pressure inherit the dispatched pressure', () => {
  const main = { pointerType: 'pen', pressure: 0.82 };
  const coalesced = { pointerType: 'pen', pressure: 0 };
  assert.equal(chooseEventPressure(coalesced, { mainPressure: main.pressure, last: 0.4 }), 0.82);
  assert.equal(chooseEventPressure(main, { mainPressure: null, last: 0.4 }), 0.82);
});

test('real coalesced pressure wins over the dispatched sample', () => {
  assert.equal(chooseEventPressure({ pointerType: 'pen', pressure: 0.21 }, { mainPressure: 0.8, last: 0.5 }), 0.21);
});

test('disabled pressure and non-pen pointers stay neutral', () => {
  assert.equal(chooseEventPressure({ pointerType: 'pen', pressure: 0.8 }, { enabled: false }), 0.5);
  assert.equal(chooseEventPressure({ pointerType: 'mouse', pressure: 0.8 }), 0.5);
  assert.equal(chooseEventPressure({ pointerType: 'touch', pressure: 0.3 }), 0.5);
});

test('missing pressure falls back to last known, then neutral', () => {
  assert.equal(chooseEventPressure({ pointerType: 'pen', pressure: 0 }, { mainPressure: 0, last: 0.6 }), 0.6);
  assert.equal(chooseEventPressure({ pointerType: 'pen', pressure: 0 }, { mainPressure: 0 }), 0.3);
  assert.equal(penPressureOrNull({ pointerType: 'pen', pressure: 0.4 }), 0.4);
  assert.equal(penPressureOrNull({ pointerType: 'pen', pressure: 0 }), null);
  assert.equal(penPressureOrNull({ pointerType: 'mouse', pressure: 0.5 }), null);
});

test('pressure is clamped to a safe 0.02-1 range', () => {
  assert.equal(chooseEventPressure({ pointerType: 'pen', pressure: 0.01 }), 0.02);
  assert.equal(chooseEventPressure({ pointerType: 'pen', pressure: 9 }), 1);
});

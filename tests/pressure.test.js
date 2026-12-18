import test from 'node:test';
import assert from 'node:assert/strict';
import { applyPressureGain, chooseEventPressure, penPressureOrNull, usableNativeForce, usableTouchForce } from '../src/pressure.js';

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

test('native Pencil force is used while fresh and not after a finished stroke', () => {
  const began = { gotNative: true, force: 0.42, phase: 'began', lastAt: 1000 };
  assert.equal(usableNativeForce(began, 1040), 0.42);
  const ended = { gotNative: true, force: 0.67, phase: 'ended', lastAt: 1200 };
  assert.equal(usableNativeForce(ended, 1220), null, 'an ended reading should not start a new stroke');
  assert.equal(usableNativeForce(ended, 1220, { allowEnded: true }), 0.67);
  assert.equal(usableNativeForce(began, 1500), null, 'stale native readings should be ignored');
  assert.equal(usableNativeForce({ gotNative: false, force: 0.5, phase: 'moved', lastAt: 1000 }, 1000), null);
  assert.equal(usableNativeForce({ gotNative: true, force: 0, phase: 'moved', lastAt: 1000 }, 1000), null);
});

test('pressure strength amplifies light-to-heavy contrast without exceeding 1', () => {
  assert.ok(Math.abs(applyPressureGain(0.2, 1.6) - 0.32) < 1e-9);
  assert.equal(applyPressureGain(0.8, 1.6), 1);
  assert.equal(applyPressureGain(0.5, 1), 0.5);
  assert.ok(applyPressureGain(0.3, 2.4) > applyPressureGain(0.3, 1));
  assert.equal(applyPressureGain(0.5, 99), 1, 'gain should be limited');
  assert.equal(applyPressureGain(0, 2), 0.5);
});

test('DOM TouchEvent force follows the same freshness and end rules', () => {
  const touch = { gotTouch: true, force: 0.64, phase: 'moved', lastAt: 2000 };
  assert.equal(usableTouchForce(touch, 2040), 0.64);
  const ended = { gotTouch: true, force: 0.64, phase: 'ended', lastAt: 2100 };
  assert.equal(usableTouchForce(ended, 2120), null);
  assert.equal(usableTouchForce(ended, 2120, { allowEnded: true }), 0.64);
  assert.equal(usableTouchForce(touch, 2500), null);
  assert.equal(usableTouchForce({ gotTouch: false, force: 0.5, phase: 'moved', lastAt: 2000 }, 2000), null);
});

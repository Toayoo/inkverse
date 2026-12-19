function validPressure(value) {
  const p = Number(value);
  return Number.isFinite(p) && p > 0 ? Math.max(0.02, Math.min(1, p)) : null;
}

/**
 * Choose the pressure for one pointer sample.
 *
 * WebKit on iPadOS can report real pressure on the dispatched pointermove
 * while the coalesced events it contains carry `pressure = 0`. Treating every
 * coalesced zero as a hard 0.3 fallback makes the whole stroke look flat.
 * This helper prefers a real coalesced reading, then the dispatched reading,
 * then the last known value, and only finally the neutral fallback.
 */
export function chooseEventPressure(event, options = {}) {
  const enabled = options.enabled !== false;
  const pointerType = (event && event.pointerType) || options.pointerType || 'mouse';
  if (pointerType !== 'pen' || !enabled) return 0.5;
  const own = validPressure(event && event.pressure);
  if (own !== null) return own;
  const fromMain = validPressure(options.mainPressure);
  if (fromMain !== null) return fromMain;
  const last = validPressure(options.last);
  if (last !== null) return last;
  return 0.3;
}

export function penPressureOrNull(event) {
  if (!event || event.pointerType !== 'pen') return null;
  return validPressure(event.pressure);
}

/**
 * A user-facing "pressure strength" multiplier. Native Pencil forces are
 * normalized by the hardware maximum (often ~4.17), so ordinary writing sits
 * well below 1.0 and a linear width curve feels subtle. Amplifying before the
 * stroke's own pressureCurve gives a much more expressive light-to-heavy
 * range; the value is clamped so strokes never exceed the brush's max width.
 */
export function applyPressureGain(force, strength = 1) {
  const p = validPressure(force);
  if (p === null) return 0.5;
  const gainRaw = Number(strength);
  const gain = Number.isFinite(gainRaw) ? Math.max(0.4, Math.min(3, gainRaw)) : 1.8;
  return Math.max(0.02, Math.min(1, p * gain));
}

/**
 * Velocity-to-pressure mapping for styluses that report a constant force.
 * Speed is in CSS pixels per millisecond; slow strokes stay thick, fast
 * strokes thin out. This is a simulated dynamic, not hardware pressure.
 */
export function simulatedPressureTarget(speed, sensitivity = 0.8) {
  const s = Number.isFinite(Number(speed)) ? Math.max(0, Number(speed)) : 0;
  const kRaw = Number(sensitivity);
  const k = Number.isFinite(kRaw) ? Math.max(0.1, Math.min(1, kRaw)) : 0.8;
  const norm = Math.min(1, s / 1.6);
  return Math.max(0.18, Math.min(1, 1 - 0.82 * Math.pow(norm, 0.8) * k));
}

/**
 * Move simulated pressure toward its velocity target by at most maxStep per
 * sample. This keeps flick-out tips from collapsing abruptly and lets them
 * fade over several samples instead.
 */
export function stepSimulatedPressure(current, target, maxStep = 0.14) {
  const c = Number.isFinite(Number(current)) ? Math.max(0.18, Math.min(1, Number(current))) : 0.82;
  const t = Number.isFinite(Number(target)) ? Math.max(0.18, Math.min(1, Number(target))) : c;
  const stepRaw = Number(maxStep);
  const step = Number.isFinite(stepRaw) ? Math.max(0.01, stepRaw) : 0.14;
  return c + Math.max(-step, Math.min(step, t - c));
}

/**
 * Normalized Apple Pencil force forwarded by the native iOS shell. Native
 * events can arrive just before or just after the web PointerEvent; use the
 * most recent reading only while it is fresh. A finished reading is accepted
 * for the final stroke sample, but not for starting a new stroke.
 *
 * @param {{gotNative?:boolean, phase?:string, force?:number, lastAt?:number}} native
 * @param {number} now `performance.now()` on the JS side
 * @param {{allowEnded?:boolean, maxAge?:number}} options
 */
export function usableNativeForce(native, now = 0, options = {}) {
  if (!native || native.gotNative !== true) return null;
  const phase = native.phase;
  if (phase !== 'began' && phase !== 'moved' && phase !== 'ended') return null;
  if (options.allowEnded !== true && phase === 'ended') return null;
  const maxAge = Number.isFinite(options.maxAge) ? options.maxAge : 220;
  if (!Number.isFinite(native.lastAt) || now - native.lastAt > maxAge) return null;
  return validPressure(native.force);
}

/**
 * Same freshness rules, but for a reading captured from a DOM TouchEvent.
 * Safari exposes Apple Pencil / stylus force through `Touch.force` even when
 * PointerEvent.pressure is constant, so this is a valuable secondary source.
 */
export function usableTouchForce(touch, now = 0, options = {}) {
  if (!touch || touch.gotTouch !== true) return null;
  const phase = touch.phase;
  if (phase !== 'began' && phase !== 'moved' && phase !== 'ended') return null;
  if (options.allowEnded !== true && phase === 'ended') return null;
  const maxAge = Number.isFinite(options.maxAge) ? options.maxAge : 220;
  if (!Number.isFinite(touch.lastAt) || now - touch.lastAt > maxAge) return null;
  return validPressure(touch.force);
}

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

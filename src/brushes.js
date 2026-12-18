/**
 * Built-in tools and helpers for resolving a brush specification.
 *
 * Rendered strokes carry a snapshot of the fields below in `stroke.brush`.
 * That keeps old ink stable when a custom brush is edited or deleted later.
 */
export const TOOLS = Object.freeze({
  pen: {
    name: '钢笔',
    description: '压感钢笔，线条干净，粗细随力度变化',
    icon: 'i-pen',
    defaultSize: 5,
    defaultOpacity: 1,
    defaultSmoothing: 0.35,
    minWidth: 0.16,
    maxWidth: 1,
    pressureCurve: 0.85,
    grain: 0,
    tip: 'round',
    taperStart: 0,
    taperEnd: 0,
    blend: 'source-over',
    erase: false,
    objectEraser: false
  },
  pencil: {
    name: '铅笔',
    description: '带纸纹颗粒的铅笔，轻重会影响线条粗细',
    icon: 'i-pencil',
    defaultSize: 7,
    defaultOpacity: 0.92,
    defaultSmoothing: 0.3,
    minWidth: 0.28,
    maxWidth: 1,
    pressureCurve: 0.9,
    grain: 0.9,
    tip: 'round',
    taperStart: 0,
    taperEnd: 0,
    blend: 'source-over',
    erase: false,
    objectEraser: false
  },
  marker: {
    name: '马克笔',
    description: '圆头马克笔，粗细均匀，适合勾线',
    icon: 'i-marker',
    defaultSize: 20,
    defaultOpacity: 0.92,
    defaultSmoothing: 0.5,
    minWidth: 0.82,
    maxWidth: 1,
    pressureCurve: 0.6,
    grain: 0,
    tip: 'round',
    taperStart: 0,
    taperEnd: 0,
    blend: 'source-over',
    erase: false,
    objectEraser: false
  },
  highlighter: {
    name: '荧光笔',
    description: '半透明叠加的荧光笔，适合标记重点',
    icon: 'i-highlighter',
    defaultSize: 30,
    defaultOpacity: 0.3,
    defaultSmoothing: 0.55,
    minWidth: 1,
    maxWidth: 1,
    pressureCurve: 1,
    grain: 0,
    tip: 'round',
    taperStart: 0,
    taperEnd: 0,
    blend: 'multiply',
    erase: false,
    objectEraser: false
  },
  eraser: {
    name: '笔刷橡皮',
    description: '像素级橡皮，只擦除当前图层',
    icon: 'i-eraser',
    defaultSize: 26,
    defaultOpacity: 1,
    defaultSmoothing: 0.25,
    minWidth: 0.65,
    maxWidth: 1,
    pressureCurve: 0.7,
    grain: 0,
    tip: 'round',
    taperStart: 0,
    taperEnd: 0,
    blend: 'source-over',
    erase: true,
    objectEraser: false
  },
  objectEraser: {
    name: '整笔橡皮',
    description: '划过整条笔迹即可整条擦除，只作用于当前图层',
    icon: 'i-eraser-stroke',
    defaultSize: 26,
    defaultOpacity: 1,
    defaultSmoothing: 0,
    minWidth: 1,
    maxWidth: 1,
    pressureCurve: 1,
    grain: 0,
    tip: 'round',
    taperStart: 0,
    taperEnd: 0,
    blend: 'source-over',
    erase: false,
    objectEraser: true
  }
});

export const BUILTIN_BRUSH_ORDER = ['pen', 'pencil', 'marker', 'highlighter'];
export const ERASER_ORDER = ['eraser', 'objectEraser'];
export const TOOL_ORDER = [...BUILTIN_BRUSH_ORDER, ...ERASER_ORDER];
export const ALLOWED_TIPS = ['round', 'flat'];
export const ALLOWED_BLENDS = ['source-over', 'multiply'];
export const RENDER_SPEC_KEYS = [
  'minWidth',
  'maxWidth',
  'pressureCurve',
  'grain',
  'tip',
  'taperStart',
  'taperEnd',
  'blend',
  'erase',
  'objectEraser'
];

export function toolOf(id) {
  return TOOLS[id] || TOOLS.pen;
}

export function clamp01(value) {
  if (!Number.isFinite(value)) return 0;
  return Math.min(1, Math.max(0, value));
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

/**
 * Keep only the render-relevant fields of a brush spec and clamp them.
 * Eraser status always comes from `base`, so a custom brush cannot turn
 * itself into an eraser through an imported backup.
 */
export function sanitizeRenderSpec(raw, base = TOOLS.pen) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const baseSpec = base || TOOLS.pen;
  const minWidthRaw = Number(src.minWidth);
  const minWidth = clamp(
    Number.isFinite(minWidthRaw) ? minWidthRaw : Number(baseSpec.minWidth) || 0.32,
    0.05,
    1
  );
  const maxWidthRaw = Number(src.maxWidth);
  const maxWidth = clamp(
    Number.isFinite(maxWidthRaw) ? maxWidthRaw : Number(baseSpec.maxWidth) || 1,
    minWidth,
    1
  );
  const pressureCurveRaw = Number(src.pressureCurve);
  const pressureCurve = clamp(
    Number.isFinite(pressureCurveRaw) ? pressureCurveRaw : Number(baseSpec.pressureCurve) || 0.85,
    0.2,
    4
  );
  const grainRaw = Number(src.grain);
  const grain = clamp(
    Number.isFinite(grainRaw) ? grainRaw : Number(baseSpec.grain) || 0,
    0,
    1
  );
  const tip = ALLOWED_TIPS.includes(src.tip) ? src.tip : ALLOWED_TIPS.includes(baseSpec.tip) ? baseSpec.tip : 'round';
  const taperStartRaw = Number(src.taperStart);
  const taperStart = clamp(
    Number.isFinite(taperStartRaw) ? taperStartRaw : Number(baseSpec.taperStart) || 0,
    0,
    1
  );
  const taperEndRaw = Number(src.taperEnd);
  const taperEnd = clamp(
    Number.isFinite(taperEndRaw) ? taperEndRaw : Number(baseSpec.taperEnd) || 0,
    0,
    1
  );
  const blend = ALLOWED_BLENDS.includes(src.blend)
    ? src.blend
    : ALLOWED_BLENDS.includes(baseSpec.blend)
      ? baseSpec.blend
      : 'source-over';
  return {
    minWidth,
    maxWidth,
    pressureCurve,
    grain,
    tip,
    taperStart,
    taperEnd,
    blend,
    erase: baseSpec.erase === true,
    objectEraser: baseSpec.objectEraser === true
  };
}

/** Resolve a rendered brush from a tool id plus an optional snapshot. */
export function brushSpecOf(toolId, override) {
  const base = TOOLS[toolId] || TOOLS.pen;
  if (!override) return base;
  return { ...base, ...sanitizeRenderSpec(override, base) };
}

/** Extract the snapshot stored on a stroke from a full brush spec. */
export function brushSnapshot(toolId, spec) {
  const base = TOOLS[toolId] || TOOLS.pen;
  return sanitizeRenderSpec(spec, base);
}

export function widthFactorFromSpec(spec, pressure) {
  const s = spec || TOOLS.pen;
  const minWidth = Number.isFinite(s.minWidth) ? s.minWidth : 0.32;
  const maxWidth = Number.isFinite(s.maxWidth) ? s.maxWidth : 1;
  if (minWidth === maxWidth) return maxWidth;
  const curved = Math.pow(clamp01(pressure), Number.isFinite(s.pressureCurve) ? s.pressureCurve : 0.85);
  return minWidth + (maxWidth - minWidth) * curved;
}

export function widthFactor(toolId, pressure) {
  return widthFactorFromSpec(toolOf(toolId), pressure);
}

export function radiusFromSpec(spec, size, pressure) {
  const safeSize = Number.isFinite(size) && size > 0 ? size : 1;
  return Math.max(0.35, (safeSize * widthFactorFromSpec(spec, pressure)) / 2);
}

/** Radius in world units. `size` is the diameter at full pressure. */
export function strokeRadius(toolId, size, pressure) {
  return radiusFromSpec(toolOf(toolId), size, pressure);
}

export function defaultToolSettings() {
  const out = {};
  for (const id of TOOL_ORDER) {
    const spec = TOOLS[id];
    out[id] = {
      size: spec.defaultSize,
      opacity: spec.defaultOpacity,
      smoothing: spec.defaultSmoothing
    };
  }
  return out;
}

export function clampInstanceSettings(raw, defaults) {
  const base = defaults || { size: TOOLS.pen.defaultSize, opacity: TOOLS.pen.defaultOpacity, smoothing: TOOLS.pen.defaultSmoothing };
  const size = Number(raw && raw.size);
  const opacity = Number(raw && raw.opacity);
  const smoothing = Number(raw && raw.smoothing);
  return {
    size: Number.isFinite(size) ? Math.min(120, Math.max(1, Math.round(size))) : base.size,
    opacity: Number.isFinite(opacity) ? Math.min(1, Math.max(0.02, opacity)) : base.opacity,
    smoothing: Number.isFinite(smoothing) ? Math.min(1, Math.max(0, smoothing)) : base.smoothing
  };
}

export function clampBrushSettings(toolId, raw) {
  const spec = TOOLS[toolId] || TOOLS.pen;
  return clampInstanceSettings(raw, {
    size: spec.defaultSize,
    opacity: spec.defaultOpacity,
    smoothing: spec.defaultSmoothing
  });
}

export function brushPaint(toolId) {
  const spec = toolOf(toolId);
  return { erase: spec.erase, blend: spec.blend };
}

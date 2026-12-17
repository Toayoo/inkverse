/**
 * Brush presets. Strokes keep the settings they were drawn with, so changing a
 * preset never rewrites old ink.
 */
export const TOOLS = Object.freeze({
  pen: {
    name: '钢笔',
    description: '压感钢笔，线条干净，粗细随力度变化',
    icon: 'i-pen',
    defaultSize: 5,
    defaultOpacity: 1,
    defaultSmoothing: 0.35,
    minWidth: 0.32,
    maxWidth: 1,
    pressureCurve: 0.85,
    blend: 'source-over',
    erase: false
  },
  pencil: {
    name: '铅笔',
    description: '柔和的铅笔触感，适合速写和草稿',
    icon: 'i-pencil',
    defaultSize: 7,
    defaultOpacity: 0.85,
    defaultSmoothing: 0.3,
    minWidth: 0.45,
    maxWidth: 1,
    pressureCurve: 0.85,
    blend: 'source-over',
    erase: false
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
    blend: 'source-over',
    erase: false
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
    blend: 'multiply',
    erase: false
  },
  eraser: {
    name: '橡皮',
    description: '像素级橡皮，只擦除当前图层',
    icon: 'i-eraser',
    defaultSize: 26,
    defaultOpacity: 1,
    defaultSmoothing: 0.25,
    minWidth: 0.65,
    maxWidth: 1,
    pressureCurve: 0.7,
    blend: 'destination-out',
    erase: true
  }
});

export const TOOL_ORDER = ['pen', 'pencil', 'marker', 'highlighter', 'eraser'];

export function toolOf(id) {
  return TOOLS[id] || TOOLS.pen;
}

export function clamp01(value) {
  if (!Number.isFinite(value)) return 0;
  return Math.min(1, Math.max(0, value));
}

/** Width multiplier at a given pressure. */
export function widthFactor(toolId, pressure) {
  const spec = toolOf(toolId);
  const p = clamp01(pressure);
  if (spec.minWidth === spec.maxWidth) return spec.maxWidth;
  const curved = Math.pow(p, spec.pressureCurve);
  return spec.minWidth + (spec.maxWidth - spec.minWidth) * curved;
}

/** Radius in world units. `size` is the diameter at full pressure. */
export function strokeRadius(toolId, size, pressure) {
  const safeSize = Number.isFinite(size) && size > 0 ? size : 1;
  return Math.max(0.35, (safeSize * widthFactor(toolId, pressure)) / 2);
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

export function clampBrushSettings(toolId, raw) {
  const base = defaultToolSettings()[TOOL_ORDER.includes(toolId) ? toolId : 'pen'];
  const size = Number(raw && raw.size);
  const opacity = Number(raw && raw.opacity);
  const smoothing = Number(raw && raw.smoothing);
  return {
    size: Number.isFinite(size) ? Math.min(120, Math.max(1, Math.round(size))) : base.size,
    opacity: Number.isFinite(opacity) ? Math.min(1, Math.max(0.02, opacity)) : base.opacity,
    smoothing: Number.isFinite(smoothing) ? Math.min(1, Math.max(0, smoothing)) : base.smoothing
  };
}

export function brushPaint(toolId) {
  const spec = toolOf(toolId);
  return { erase: spec.erase, blend: spec.blend };
}

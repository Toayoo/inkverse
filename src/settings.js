import {
  ALLOWED_BLENDS,
  ALLOWED_TIPS,
  BUILTIN_BRUSH_ORDER,
  TOOL_ORDER,
  TOOLS,
  clampBrushSettings,
  clampInstanceSettings,
  defaultToolSettings,
  toolOf
} from './brushes.js';
import { makeId } from './geometry.js';

export const DEFAULT_COLOR = '#23262D';

export const PALETTE = [
  '#23262D',
  '#5F6B7A',
  '#A4ADB8',
  '#FFFFFF',
  '#D93A3F',
  '#F0641A',
  '#F5A623',
  '#2F9E62',
  '#12A594',
  '#2F7FEA',
  '#4455D8',
  '#8E4EC6',
  '#D6409F',
  '#8D6E63'
];

export const PAPER_STYLES = [
  { id: 'plain', name: '空白' },
  { id: 'dots', name: '点阵' },
  { id: 'grid', name: '方格' },
  { id: 'lines', name: '横线' }
];

export const DEFAULT_SHAPE_HOLD_MS = 460;
export const MIN_SHAPE_HOLD_MS = 300;
export const MAX_SHAPE_HOLD_MS = 900;
export const MAX_CUSTOM_BRUSHES = 40;

export function isHexColor(value) {
  return typeof value === 'string' && /^#[0-9a-fA-F]{6}$/.test(value);
}

export function hexToRgb(hex) {
  const safe = isHexColor(hex) ? hex : DEFAULT_COLOR;
  return {
    r: parseInt(safe.slice(1, 3), 16),
    g: parseInt(safe.slice(3, 5), 16),
    b: parseInt(safe.slice(5, 7), 16)
  };
}

export function rgbToHex(r, g, b) {
  const c = (value) => Math.max(0, Math.min(255, Math.round(Number(value) || 0))).toString(16).padStart(2, '0');
  return `#${c(r)}${c(g)}${c(b)}`.toUpperCase();
}

/** RGB (0-255) to HSV (h 0-360, s/v 0-1). */
export function rgbToHsv(r, g, b) {
  const rr = Math.max(0, Math.min(255, Number(r) || 0)) / 255;
  const gg = Math.max(0, Math.min(255, Number(g) || 0)) / 255;
  const bb = Math.max(0, Math.min(255, Number(b) || 0)) / 255;
  const max = Math.max(rr, gg, bb);
  const min = Math.min(rr, gg, bb);
  const d = max - min;
  let h = 0;
  if (d > 1e-9) {
    if (max === rr) h = ((gg - bb) / d) % 6;
    else if (max === gg) h = (bb - rr) / d + 2;
    else h = (rr - gg) / d + 4;
    h *= 60;
    if (h < 0) h += 360;
  }
  return {
    h: h >= 360 ? 0 : h,
    s: max <= 1e-9 ? 0 : d / max,
    v: max
  };
}

/** HSV (h 0-360, s/v 0-1) to RGB integers (0-255). */
export function hsvToRgb(h, s, v) {
  const hh = ((Number(h) || 0) % 360 + 360) % 360;
  const ss = Math.max(0, Math.min(1, Number.isFinite(Number(s)) ? Number(s) : 0));
  const vv = Math.max(0, Math.min(1, Number.isFinite(Number(v)) ? Number(v) : 0));
  const c = vv * ss;
  const x = c * (1 - Math.abs(((hh / 60) % 2) - 1));
  const m = vv - c;
  let rp = 0;
  let gp = 0;
  let bp = 0;
  if (hh < 60) [rp, gp, bp] = [c, x, 0];
  else if (hh < 120) [rp, gp, bp] = [x, c, 0];
  else if (hh < 180) [rp, gp, bp] = [0, c, x];
  else if (hh < 240) [rp, gp, bp] = [0, x, c];
  else if (hh < 300) [rp, gp, bp] = [x, 0, c];
  else [rp, gp, bp] = [c, 0, x];
  return {
    r: Math.round((rp + m) * 255),
    g: Math.round((gp + m) * 255),
    b: Math.round((bp + m) * 255)
  };
}

export function hsvToHex(h, s, v) {
  const rgb = hsvToRgb(h, s, v);
  return rgbToHex(rgb.r, rgb.g, rgb.b);
}

export function hexToHsv(hex) {
  const rgb = hexToRgb(hex);
  return rgbToHsv(rgb.r, rgb.g, rgb.b);
}

const CUSTOM_BRUSH_DEFAULTS = {
  minWidth: 0.4,
  pressureCurve: 0.85,
  grain: 0,
  tip: 'round',
  taperStart: 0,
  taperEnd: 0,
  blend: 'source-over'
};

export function normalizeCustomBrush(raw, index = 0, usedIds = null) {
  const src = raw && typeof raw === 'object' ? raw : {};
  let id = typeof src.id === 'string' && src.id.trim() && !TOOLS[src.id] ? src.id.trim() : '';
  if (!id || (usedIds && usedIds.has(id))) id = makeId('custom');
  if (usedIds) usedIds.add(id);
  const base = {
    ...TOOLS.pen,
    ...CUSTOM_BRUSH_DEFAULTS
  };
  const srcSpec = src.spec && typeof src.spec === 'object' ? src.spec : src;
  const pick = (key, fallback) => {
    const value = srcSpec[key];
    if (key === 'tip') return ALLOWED_TIPS.includes(value) ? value : ALLOWED_TIPS.includes(fallback) ? fallback : 'round';
    if (key === 'blend') return ALLOWED_BLENDS.includes(value) ? value : ALLOWED_BLENDS.includes(fallback) ? fallback : 'source-over';
    return Number.isFinite(Number(value)) ? Number(value) : fallback;
  };
  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
  const minWidth = clamp(pick('minWidth', base.minWidth), 0.05, 1);
  const pressureCurve = clamp(pick('pressureCurve', base.pressureCurve), 0.2, 4);
  const grain = clamp(pick('grain', base.grain), 0, 1);
  const taperStart = clamp(pick('taperStart', base.taperStart), 0, 1);
  const taperEnd = clamp(pick('taperEnd', base.taperEnd), 0, 1);
  const defaults = src.defaults && typeof src.defaults === 'object' ? src.defaults : src;
  const defaultSize = clamp(
    Number.isFinite(Number(defaults.defaultSize ?? defaults.size)) ? Number(defaults.defaultSize ?? defaults.size) : 6,
    1,
    120
  );
  const defaultOpacity = clamp(
    Number.isFinite(Number(defaults.defaultOpacity ?? defaults.opacity))
      ? Number(defaults.defaultOpacity ?? defaults.opacity)
      : Number.isFinite(Number(defaults.opacity))
        ? Number(defaults.opacity)
        : 0.95,
    0.02,
    1
  );
  const defaultSmoothing = clamp(
    Number.isFinite(Number(defaults.defaultSmoothing ?? defaults.smoothing))
      ? Number(defaults.defaultSmoothing ?? defaults.smoothing)
      : 0.35,
    0,
    1
  );
  const rawName = typeof src.name === 'string' ? src.name.trim().slice(0, 24) : '';
  const name = rawName || `自制笔刷 ${index + 1}`;
  return {
    id,
    name,
    baseTool: BUILTIN_BRUSH_ORDER.includes(src.baseTool) ? src.baseTool : 'pen',
    minWidth: Math.round(minWidth * 1000) / 1000,
    pressureCurve: Math.round(pressureCurve * 1000) / 1000,
    grain: Math.round(grain * 1000) / 1000,
    tip: ALLOWED_TIPS.includes(pick('tip', base.tip)) ? pick('tip', base.tip) : 'round',
    taperStart: Math.round(taperStart * 1000) / 1000,
    taperEnd: Math.round(taperEnd * 1000) / 1000,
    blend: ALLOWED_BLENDS.includes(pick('blend', base.blend)) ? pick('blend', base.blend) : 'source-over',
    defaultSize,
    defaultOpacity,
    defaultSmoothing
  };
}

/** Turn a stored custom brush into a full brush spec usable for painting. */
export function customBrushSpec(brush) {
  if (!brush || typeof brush !== 'object') return TOOLS.pen;
  return {
    ...TOOLS.pen,
    name: brush.name,
    description: '自制笔刷',
    icon: 'i-brush',
    defaultSize: brush.defaultSize,
    defaultOpacity: brush.defaultOpacity,
    defaultSmoothing: brush.defaultSmoothing,
    minWidth: brush.minWidth,
    maxWidth: 1,
    pressureCurve: brush.pressureCurve,
    grain: brush.grain,
    tip: brush.tip,
    taperStart: brush.taperStart,
    taperEnd: brush.taperEnd,
    blend: brush.blend,
    erase: false,
    objectEraser: false
  };
}

export function createDefaultSettings() {
  return {
    activeTool: 'pen',
    color: DEFAULT_COLOR,
    recentColors: [DEFAULT_COLOR],
    tools: defaultToolSettings(),
    customBrushes: [],
    fingerDraw: false,
    pressure: true,
    pressureStrength: 1.8,
    simulatePressure: true,
    speedSensitivity: 0.8,
    selectionShape: 'rect',
    shapeRecognition: true,
    shapeHoldMs: DEFAULT_SHAPE_HOLD_MS,
    fillReferenceAll: false,
    seenHint: false
  };
}

export function normalizeSettings(raw) {
  const base = createDefaultSettings();
  const src = raw && typeof raw === 'object' ? raw : {};

  const usedIds = new Set();
  const customBrushes = [];
  if (Array.isArray(src.customBrushes)) {
    for (const item of src.customBrushes) {
      if (customBrushes.length >= MAX_CUSTOM_BRUSHES) break;
      if (!item || typeof item !== 'object') continue;
      customBrushes.push(normalizeCustomBrush(item, customBrushes.length, usedIds));
    }
  }

  const tools = {};
  for (const id of TOOL_ORDER) {
    tools[id] = clampBrushSettings(id, src.tools && src.tools[id]);
  }
  for (const brush of customBrushes) {
    tools[brush.id] = clampInstanceSettings(src.tools && src.tools[brush.id], {
      size: brush.defaultSize,
      opacity: brush.defaultOpacity,
      smoothing: brush.defaultSmoothing
    });
  }

  const recent = [];
  if (Array.isArray(src.recentColors)) {
    for (const color of src.recentColors) {
      if (isHexColor(color) && !recent.includes(color.toUpperCase())) {
        recent.push(color.toUpperCase());
      }
    }
  }
  if (!recent.length) recent.push(DEFAULT_COLOR);

  const validTools = new Set([...TOOL_ORDER, ...customBrushes.map((brush) => brush.id)]);
  const activeTool = validTools.has(src.activeTool) ? src.activeTool : base.activeTool;
  const holdRaw = Number(src.shapeHoldMs);
  const shapeHoldMs = Number.isFinite(holdRaw)
    ? Math.round(Math.min(MAX_SHAPE_HOLD_MS, Math.max(MIN_SHAPE_HOLD_MS, holdRaw)))
    : DEFAULT_SHAPE_HOLD_MS;

  return {
    activeTool,
    color: isHexColor(src.color) ? src.color.toUpperCase() : base.color,
    recentColors: recent.slice(0, 12),
    tools,
    customBrushes,
    fingerDraw: src.fingerDraw === true,
    pressure: src.pressure !== false,
    pressureStrength: (() => {
      const raw = Number(src.pressureStrength);
      return Number.isFinite(raw) ? Math.round(Math.min(2.5, Math.max(0.5, raw)) * 100) / 100 : 1.8;
    })(),
    simulatePressure: src.simulatePressure !== false,
    speedSensitivity: (() => {
      const raw = Number(src.speedSensitivity);
      return Number.isFinite(raw) ? Math.round(Math.min(1, Math.max(0.2, raw)) * 100) / 100 : 0.8;
    })(),
    selectionShape: src.selectionShape === 'lasso' ? 'lasso' : 'rect',
    shapeRecognition: src.shapeRecognition !== false,
    shapeHoldMs,
    fillReferenceAll: src.fillReferenceAll === true,
    seenHint: src.seenHint === true
  };
}

export function describeTool(id) {
  return toolOf(id);
}

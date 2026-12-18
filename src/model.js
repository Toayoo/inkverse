import { TOOL_ORDER, TOOLS, sanitizeRenderSpec } from './brushes.js';
import {
  clamp,
  clampZoom,
  makeId,
  strokePointBounds,
  unionBounds
} from './geometry.js';
import { isHexColor } from './settings.js';

export const SCHEMA_VERSION = 3;

export const DEFAULT_BACKGROUND = Object.freeze({
  style: 'dots',
  color: '#F7F4EC',
  ink: '#D8D1C2',
  spacing: 32
});

const PAPER_STYLE_IDS = new Set(['plain', 'dots', 'grid', 'lines']);

function colorOr(value, fallback) {
  return isHexColor(value) ? value.toUpperCase() : fallback;
}

export function createLayer(name = '图层 1') {
  return {
    id: makeId('layer'),
    name,
    visible: true,
    opacity: 1,
    strokes: [],
    fills: [],
    images: []
  };
}

export function createNotebook(title = '未命名笔记') {
  const now = Date.now();
  const layer = createLayer('图层 1');
  return {
    schemaVersion: SCHEMA_VERSION,
    id: makeId('note'),
    title,
    createdAt: now,
    updatedAt: now,
    background: { ...DEFAULT_BACKGROUND },
    layers: [layer],
    activeLayerId: layer.id,
    camera: { x: 0, y: 0, zoom: 1 },
    preview: null
  };
}

export function normalizeBackground(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const spacing = Number(src.spacing);
  return {
    style: PAPER_STYLE_IDS.has(src.style) ? src.style : DEFAULT_BACKGROUND.style,
    color: colorOr(src.color, DEFAULT_BACKGROUND.color),
    ink: colorOr(src.ink, DEFAULT_BACKGROUND.ink),
    spacing: Number.isFinite(spacing) ? clamp(Math.round(spacing), 8, 160) : DEFAULT_BACKGROUND.spacing
  };
}

export function normalizeCamera(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  return {
    x: Number.isFinite(src.x) ? src.x : 0,
    y: Number.isFinite(src.y) ? src.y : 0,
    zoom: clampZoom(Number.isFinite(src.zoom) ? src.zoom : 1)
  };
}

export function normalizeStroke(raw) {
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.points)) return null;
  const rawTool = typeof raw.tool === 'string' ? raw.tool : '';
  const hasCustomBrush =
    raw.brush && typeof raw.brush === 'object' && rawTool && rawTool !== 'unknown';
  const tool = TOOL_ORDER.includes(rawTool) || /^custom_/.test(rawTool) || hasCustomBrush ? rawTool : 'pen';
  const points = [];
  for (let i = 0; i + 2 < raw.points.length; i += 3) {
    const x = raw.points[i];
    const y = raw.points[i + 1];
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
    const p = Number.isFinite(raw.points[i + 2]) ? clamp(raw.points[i + 2], 0, 1) : 0.5;
    points.push(x, y, p);
  }
  if (points.length < 3) return null;
  const spec = TOOLS[tool] || TOOLS.pen;
  const size = Number(raw.size);
  const opacity = Number(raw.opacity);
  const smoothing = Number(raw.smoothing);
  const stroke = {
    id: typeof raw.id === 'string' && raw.id ? raw.id : makeId('stroke'),
    tool,
    color: colorOr(raw.color, '#23262D'),
    size: Number.isFinite(size) ? clamp(size, 0.5, 400) : spec.defaultSize,
    opacity: Number.isFinite(opacity) ? clamp(opacity, 0.02, 1) : spec.defaultOpacity,
    smoothing: Number.isFinite(smoothing) ? clamp(smoothing, 0, 1) : spec.defaultSmoothing,
    points
  };
  if (raw.brush && typeof raw.brush === 'object') {
    stroke.brush = sanitizeRenderSpec(raw.brush, TOOLS[tool] || TOOLS.pen);
  }
  if (raw.crisp === true) stroke.crisp = true;
  return stroke;
}

/** Raster fill patch stored underneath the ink strokes of a layer. */
export function normalizeFill(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const x = Number(raw.x);
  const y = Number(raw.y);
  const width = Number(raw.width);
  const height = Number(raw.height);
  const data = typeof raw.data === 'string' ? raw.data : '';
  if (![x, y, width, height].every(Number.isFinite)) return null;
  if (width <= 0 || height <= 0) return null;
  if (!data.startsWith('data:image/') || data.length > 16_000_000) return null;
  return {
    id: typeof raw.id === 'string' && raw.id ? raw.id : makeId('fill'),
    x,
    y,
    width,
    height,
    data
  };
}

/** Axis-aligned world bounds of an inserted image, including its rotation. */
export function imageBounds(image) {
  const cx = image.x + image.width / 2;
  const cy = image.y + image.height / 2;
  const rotation = Number.isFinite(image.rotation) ? image.rotation : 0;
  const cos = Math.abs(Math.cos(rotation));
  const sin = Math.abs(Math.sin(rotation));
  const halfW = (image.width * cos + image.height * sin) / 2;
  const halfH = (image.width * sin + image.height * cos) / 2;
  return [cx - halfW, cy - halfH, cx + halfW, cy + halfH];
}

/** A user-inserted raster image placed in a layer, drawn under its strokes. */
export function normalizeImage(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const x = Number(raw.x);
  const y = Number(raw.y);
  const width = Number(raw.width);
  const height = Number(raw.height);
  const rotationRaw = Number(raw.rotation);
  const rotation = Number.isFinite(rotationRaw) ? Math.atan2(Math.sin(rotationRaw), Math.cos(rotationRaw)) : 0;
  const data = typeof raw.data === 'string' ? raw.data : '';
  if (![x, y, width, height].every(Number.isFinite)) return null;
  if (width <= 0 || height <= 0) return null;
  if (!data.startsWith('data:image/') || data.length > 20_000_000) return null;
  return {
    id: typeof raw.id === 'string' && raw.id ? raw.id : makeId('image'),
    x,
    y,
    width,
    height,
    rotation,
    data
  };
}

export function normalizeLayer(raw, index = 0) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const strokes = [];
  if (Array.isArray(src.strokes)) {
    for (const item of src.strokes) {
      const stroke = normalizeStroke(item);
      if (stroke) strokes.push(stroke);
    }
  }
  const fills = [];
  if (Array.isArray(src.fills)) {
    for (const item of src.fills) {
      const fill = normalizeFill(item);
      if (fill) fills.push(fill);
    }
  }
  const images = [];
  if (Array.isArray(src.images)) {
    for (const item of src.images) {
      const image = normalizeImage(item);
      if (image) images.push(image);
    }
  }
  const opacity = Number(src.opacity);
  const name = typeof src.name === 'string' && src.name.trim() ? src.name.trim().slice(0, 48) : `图层 ${index + 1}`;
  return {
    id: typeof src.id === 'string' && src.id ? src.id : makeId('layer'),
    name,
    visible: src.visible !== false,
    opacity: Number.isFinite(opacity) ? clamp(opacity, 0, 1) : 1,
    strokes,
    fills,
    images
  };
}

/**
 * Normalize a notebook loaded from disk or imported from a backup.
 * @param {object} raw
 * @param {{newId?: boolean}} options
 */
export function normalizeNotebook(raw, options = {}) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const layers = Array.isArray(src.layers) && src.layers.length
    ? src.layers.map((layer, index) => normalizeLayer(layer, index))
    : [createLayer('图层 1')];
  let activeLayerId = layers.some((layer) => layer.id === src.activeLayerId)
    ? src.activeLayerId
    : layers[layers.length - 1].id;
  const now = Date.now();
  const preview =
    typeof src.preview === 'string' && src.preview.startsWith('data:image/') && src.preview.length < 2_000_000
      ? src.preview
      : null;
  return {
    schemaVersion: SCHEMA_VERSION,
    id: options.newId || typeof src.id !== 'string' || !src.id ? makeId('note') : src.id,
    title: typeof src.title === 'string' && src.title.trim() ? src.title.trim().slice(0, 80) : '未命名笔记',
    createdAt: Number.isFinite(src.createdAt) ? src.createdAt : now,
    updatedAt: Number.isFinite(src.updatedAt) ? src.updatedAt : now,
    background: normalizeBackground(src.background),
    layers,
    activeLayerId,
    camera: normalizeCamera(src.camera),
    preview
  };
}

function cloneData(value) {
  if (typeof structuredClone === 'function') {
    try {
      return structuredClone(value);
    } catch {
      // Fall back to JSON below.
    }
  }
  return JSON.parse(JSON.stringify(value));
}

export function duplicateNotebook(source) {
  const copy = normalizeNotebook(cloneData(source), { newId: true });
  const idMap = new Map();
  for (const layer of copy.layers) {
    const freshId = makeId('layer');
    idMap.set(layer.id, freshId);
    layer.id = freshId;
    for (const stroke of layer.strokes) {
      stroke.id = makeId('stroke');
    }
    for (const fill of layer.fills || []) {
      fill.id = makeId('fill');
    }
    for (const image of layer.images || []) {
      image.id = makeId('image');
    }
  }
  copy.activeLayerId = idMap.get(source.activeLayerId) || copy.layers[copy.layers.length - 1].id;
  const title = typeof source.title === 'string' ? source.title.trim() : '';
  copy.title = `${title || '未命名笔记'} 副本`;
  copy.createdAt = copy.updatedAt = Date.now();
  return copy;
}

export function getActiveLayer(note) {
  if (!note || !Array.isArray(note.layers) || !note.layers.length) return null;
  return note.layers.find((layer) => layer.id === note.activeLayerId) || note.layers[note.layers.length - 1];
}

export function getLayer(note, layerId) {
  if (!note || !Array.isArray(note.layers)) return null;
  return note.layers.find((layer) => layer.id === layerId) || null;
}

export function countStrokes(note) {
  let count = 0;
  for (const layer of note.layers) count += layer.strokes.length;
  return count;
}

export function nextLayerName(note) {
  const names = new Set(note.layers.map((layer) => layer.name));
  let index = note.layers.length + 1;
  while (names.has(`图层 ${index}`)) index += 1;
  return `图层 ${index}`;
}

export function nextImageLayerName(note) {
  const names = new Set(note.layers.map((layer) => layer.name));
  let index = 1;
  while (names.has(`图片 ${index}`)) index += 1;
  return `图片 ${index}`;
}

/** World bounds of all ink on visible layers, or null when the note is empty. */
export function contentBounds(note, options = {}) {
  const visibleOnly = options.visibleOnly !== false;
  let bounds = null;
  for (const layer of note.layers) {
    if (visibleOnly && !layer.visible) continue;
    for (const stroke of layer.strokes) {
      bounds = unionBounds(bounds, strokePointBounds(stroke));
    }
    for (const fill of layer.fills || []) {
      bounds = unionBounds(bounds, [fill.x, fill.y, fill.x + fill.width, fill.y + fill.height]);
    }
    for (const image of layer.images || []) {
      bounds = unionBounds(bounds, imageBounds(image));
    }
  }
  return bounds;
}

export function notebookTitle(note) {
  return note && typeof note.title === 'string' && note.title.trim() ? note.title.trim() : '未命名笔记';
}

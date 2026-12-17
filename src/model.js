import { TOOL_ORDER, TOOLS } from './brushes.js';
import {
  clamp,
  clampZoom,
  makeId,
  strokePointBounds,
  unionBounds
} from './geometry.js';
import { isHexColor } from './settings.js';

export const SCHEMA_VERSION = 1;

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
    strokes: []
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
  const tool = TOOL_ORDER.includes(raw.tool) ? raw.tool : 'pen';
  const points = [];
  for (let i = 0; i + 2 < raw.points.length; i += 3) {
    const x = raw.points[i];
    const y = raw.points[i + 1];
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
    const p = Number.isFinite(raw.points[i + 2]) ? clamp(raw.points[i + 2], 0, 1) : 0.5;
    points.push(x, y, p);
  }
  if (points.length < 3) return null;
  const spec = TOOLS[tool];
  const size = Number(raw.size);
  const opacity = Number(raw.opacity);
  const smoothing = Number(raw.smoothing);
  return {
    id: typeof raw.id === 'string' && raw.id ? raw.id : makeId('stroke'),
    tool,
    color: colorOr(raw.color, '#23262D'),
    size: Number.isFinite(size) ? clamp(size, 0.5, 400) : spec.defaultSize,
    opacity: Number.isFinite(opacity) ? clamp(opacity, 0.02, 1) : spec.defaultOpacity,
    smoothing: Number.isFinite(smoothing) ? clamp(smoothing, 0, 1) : spec.defaultSmoothing,
    points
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
  const opacity = Number(src.opacity);
  const name = typeof src.name === 'string' && src.name.trim() ? src.name.trim().slice(0, 48) : `图层 ${index + 1}`;
  return {
    id: typeof src.id === 'string' && src.id ? src.id : makeId('layer'),
    name,
    visible: src.visible !== false,
    opacity: Number.isFinite(opacity) ? clamp(opacity, 0, 1) : 1,
    strokes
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

/** World bounds of all ink on visible layers, or null when the note is empty. */
export function contentBounds(note, options = {}) {
  const visibleOnly = options.visibleOnly !== false;
  let bounds = null;
  for (const layer of note.layers) {
    if (visibleOnly && !layer.visible) continue;
    for (const stroke of layer.strokes) {
      bounds = unionBounds(bounds, strokePointBounds(stroke));
    }
  }
  return bounds;
}

export function notebookTitle(note) {
  return note && typeof note.title === 'string' && note.title.trim() ? note.title.trim() : '未命名笔记';
}

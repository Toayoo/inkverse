import { brushSpecOf } from './brushes.js';
import {
  boundsIntersect,
  buildStrokeGeometry,
  clamp,
  strokePointBounds,
  subtractRect,
  viewWorldRect
} from './geometry.js';
import { rgbToHex } from './settings.js';
import { imageBounds } from './model.js';

/* ------------------------------------------------------------------ */
/* Cached vector paths                                                 */
/* ------------------------------------------------------------------ */

const strokeCache = new WeakMap();

/** Drop cached geometry for a stroke after its points were edited in place. */
export function invalidateStrokeRenderCache(stroke) {
  if (stroke) strokeCache.delete(stroke);
}

function addCircle(path, x, y, r, anticlockwise = false) {
  path.moveTo(x + r, y);
  path.arc(x, y, r, 0, Math.PI * 2, anticlockwise);
  path.closePath();
}

function pathFromGeometry(geometry) {
  if (!geometry) return null;
  const path = new Path2D();
  if (geometry.kind === 'dot') {
    addCircle(path, geometry.x, geometry.y, geometry.r, false);
    return path;
  }
  if (geometry.kind === 'union') {
    for (const circle of geometry.circles || []) addCircle(path, circle[0], circle[1], circle[2], false);
    for (const quad of geometry.quads || []) {
      path.moveTo(quad[0], quad[1]);
      for (let i = 2; i < quad.length; i += 2) path.lineTo(quad[i], quad[i + 1]);
      path.closePath();
    }
    return path;
  }
  const coords = geometry.coords;
  if (!coords || coords.length < 6) return null;
  path.moveTo(coords[0], coords[1]);
  for (let i = 2; i < coords.length; i += 2) path.lineTo(coords[i], coords[i + 1]);
  path.closePath();
  // Same-winding join circles fill any self-intersection holes at tight bends.
  for (const circle of geometry.circles || []) {
    addCircle(path, circle[0], circle[1], circle[2], !geometry.clockwise);
  }
  return path;
}

function specForStroke(stroke) {
  return brushSpecOf(stroke.tool, stroke.brush);
}

function getStrokeEntry(stroke) {
  let entry = strokeCache.get(stroke);
  if (entry) return entry;
  const spec = specForStroke(stroke);
  entry = {
    path: null,
    built: false,
    failed: false,
    bounds: strokePointBounds(stroke),
    erase: spec.erase === true,
    blend: spec.blend,
    spec
  };
  strokeCache.set(stroke, entry);
  return entry;
}

function ensureStrokePath(entry, stroke) {
  if (entry.built) return entry.path;
  entry.built = true;
  const geometry = buildStrokeGeometry(stroke.points, {
    tool: stroke.tool,
    brush: stroke.brush,
    size: stroke.size,
    smoothing: stroke.smoothing,
    crisp: stroke.crisp === true
  });
  if (!geometry) {
    entry.failed = true;
    return null;
  }
  entry.bounds = geometry.bounds;
  entry.path = pathFromGeometry(geometry);
  if (!entry.path) entry.failed = true;
  return entry.path;
}

/* ------------------------------------------------------------------ */
/* Pencil / brush grain                                                */
/* ------------------------------------------------------------------ */

const grainTiles = new Map();
const grainPatterns = new WeakMap();

function hashString(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function makeRng(seed) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return ((s >>> 0) / 4294967296);
  };
}

function getGrainTile(color) {
  let tile = grainTiles.get(color);
  if (tile) return tile;
  tile = document.createElement('canvas');
  const TILE = 128;
  tile.width = TILE;
  tile.height = TILE;
  const g = tile.getContext('2d');
  const random = makeRng(hashString(color) ^ 0x9e3779b9);
  g.fillStyle = color;
  const count = 4200;
  for (let i = 0; i < count; i++) {
    const x = random() * TILE;
    const y = random() * TILE;
    const r = 0.24 + Math.pow(random(), 1.7) * 1.45;
    const alpha = 0.16 + random() * 0.72;
    const stretch = random() < 0.3 ? 1.3 + random() * 2.6 : 1;
    const angle = random() * Math.PI;
    // Wrap particles across the tile edges so the pattern has no seams.
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        const px = x + dx * TILE;
        const py = y + dy * TILE;
        if (px < -6 || px > TILE + 6 || py < -6 || py > TILE + 6) continue;
        g.save();
        g.globalAlpha = alpha;
        g.translate(px, py);
        g.rotate(angle);
        g.beginPath();
        g.ellipse(0, 0, r * stretch, r, 0, 0, Math.PI * 2);
        g.fill();
        g.restore();
      }
    }
  }
  grainTiles.set(color, tile);
  return tile;
}

function getGrainPattern(ctx, color) {
  let perContext = grainPatterns.get(ctx);
  if (!perContext) {
    perContext = new Map();
    grainPatterns.set(ctx, perContext);
  }
  let pattern = perContext.get(color);
  if (!pattern) {
    pattern = ctx.createPattern(getGrainTile(color), 'repeat');
    perContext.set(color, pattern);
  }
  return pattern;
}

function paintPath(ctx, spec, color, opacity, path, bounds, options = {}) {
  if (!path) return;
  const solidInk = options.solidInk === true;
  const erase = spec.erase === true;
  const alpha = clamp(Number.isFinite(opacity) ? opacity : 1, 0, 1);
  const ink = color || '#23262D';
  ctx.save();
  if (solidInk) {
    ctx.globalCompositeOperation = erase ? 'destination-out' : 'source-over';
    ctx.globalAlpha = 1;
    ctx.fillStyle = erase ? '#000000' : '#000000';
    ctx.fill(path);
    ctx.restore();
    return;
  }
  ctx.globalCompositeOperation = erase ? 'destination-out' : spec.blend === 'multiply' ? 'multiply' : 'source-over';
  const grain = erase ? 0 : clamp(Number(spec.grain) || 0, 0, 1);
  if (grain > 0.01) {
    const baseAlpha = alpha * (1 - 0.5 * grain);
    ctx.globalAlpha = baseAlpha;
    ctx.fillStyle = ink;
    ctx.fill(path);
    ctx.globalAlpha = alpha * (0.86 + 0.14 * grain);
    ctx.fillStyle = getGrainPattern(ctx, ink);
    ctx.clip(path);
    const pad = 4;
    if (bounds) {
      ctx.fillRect(bounds[0] - pad, bounds[1] - pad, bounds[2] - bounds[0] + pad * 2, bounds[3] - bounds[1] + pad * 2);
    } else {
      ctx.fillRect(-1e6, -1e6, 2e6, 2e6);
    }
    ctx.restore();
    return;
  }
  ctx.globalAlpha = alpha;
  ctx.fillStyle = erase ? '#000000' : ink;
  ctx.fill(path);
  ctx.restore();
}

/* ------------------------------------------------------------------ */
/* Raster fill patch cache                                             */
/* ------------------------------------------------------------------ */

let fillImageCache = new WeakMap();

export function clearFillImageCache() {
  fillImageCache = new WeakMap();
}

/** Register an already-decoded patch (used right after a flood fill). */
export function registerFillImage(fill, image) {
  if (!fill || !image) return;
  fillImageCache.set(fill, { image, ready: true, loading: false, failed: false, promise: Promise.resolve(image) });
}

function loadFillImage(fill) {
  const existing = fillImageCache.get(fill);
  if (existing && existing.ready && existing.image) return Promise.resolve(existing.image);
  if (existing && existing.loading && existing.promise) return existing.promise;
  if (existing && existing.failed) return Promise.resolve(null);
  if (!fill.data) return Promise.resolve(null);
  const entry = { image: null, ready: false, loading: true, failed: false, promise: null };
  entry.promise = new Promise((resolve) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      entry.image = img;
      entry.ready = true;
      entry.loading = false;
      resolve(img);
    };
    img.onerror = () => {
      entry.failed = true;
      entry.loading = false;
      resolve(null);
    };
    img.src = fill.data;
  });
  fillImageCache.set(fill, entry);
  return entry.promise;
}

/** Decode every fill patch and inserted image in a notebook. */
export function preloadFillImages(notebook) {
  const tasks = [];
  if (!notebook || !Array.isArray(notebook.layers)) return Promise.resolve([]);
  for (const layer of notebook.layers) {
    for (const fill of layer.fills || []) {
      if (!fill || !fill.data) continue;
      const entry = fillImageCache.get(fill);
      if (entry && entry.ready) continue;
      tasks.push(loadFillImage(fill));
    }
    for (const image of layer.images || []) {
      if (!image || !image.data) continue;
      const entry = fillImageCache.get(image);
      if (entry && entry.ready) continue;
      tasks.push(loadFillImage(image));
    }
  }
  return Promise.all(tasks);
}

function getFillImage(fill) {
  const entry = fillImageCache.get(fill);
  if (entry && entry.ready && entry.image) return entry.image;
  if (!entry) loadFillImage(fill);
  return null;
}

/* ------------------------------------------------------------------ */
/* Background paper                                                    */
/* ------------------------------------------------------------------ */

/**
 * Draw the endless paper background. Grid spacing adapts so it stays readable
 * at any zoom level.
 */
export function drawBackground(ctx, background, camera, cssW, cssH) {
  const style = background.style || 'dots';
  ctx.save();
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
  ctx.fillStyle = background.color || '#F7F4EC';
  ctx.fillRect(0, 0, cssW, cssH);
  if (style === 'plain') {
    ctx.restore();
    return;
  }

  const zoom = camera.zoom;
  let worldStep = Number.isFinite(background.spacing) && background.spacing > 0 ? background.spacing : 32;
  let step = worldStep * zoom;
  let guard = 0;
  while (step < 18 && guard < 20) {
    step *= 2;
    worldStep *= 2;
    guard += 1;
  }
  while (step > 128 && guard < 40) {
    step /= 2;
    worldStep /= 2;
    guard += 1;
  }

  const left = camera.x - cssW / 2 / zoom;
  const top = camera.y - cssH / 2 / zoom;
  const right = camera.x + cssW / 2 / zoom;
  const bottom = camera.y + cssH / 2 / zoom;
  const i0 = Math.floor(left / worldStep);
  const i1 = Math.ceil(right / worldStep);
  const j0 = Math.floor(top / worldStep);
  const j1 = Math.ceil(bottom / worldStep);
  const toX = (i) => (i * worldStep - camera.x) * zoom + cssW / 2;
  const toY = (j) => (j * worldStep - camera.y) * zoom + cssH / 2;
  const ink = background.ink || '#D8D1C2';

  if (style === 'dots') {
    ctx.fillStyle = ink;
    ctx.beginPath();
    const radius = 1.25;
    for (let i = i0; i <= i1; i++) {
      const x = toX(i);
      for (let j = j0; j <= j1; j++) {
        const y = toY(j);
        ctx.moveTo(x + radius, y);
        ctx.arc(x, y, radius, 0, Math.PI * 2);
      }
    }
    ctx.fill();
    ctx.restore();
    return;
  }

  ctx.strokeStyle = ink;
  ctx.lineWidth = 1;
  ctx.beginPath();
  if (style === 'grid') {
    for (let i = i0; i <= i1; i++) {
      const x = toX(i);
      ctx.moveTo(x, 0);
      ctx.lineTo(x, cssH);
    }
  }
  for (let j = j0; j <= j1; j++) {
    const y = toY(j);
    ctx.moveTo(0, y);
    ctx.lineTo(cssW, y);
  }
  ctx.stroke();
  ctx.restore();
}

/* ------------------------------------------------------------------ */
/* Scene composition                                                   */
/* ------------------------------------------------------------------ */

function makeView(camera, cssW, cssH, dpr) {
  const zoom = camera.zoom;
  return {
    cssW,
    cssH,
    dpr,
    zoom,
    pixelW: Math.max(1, Math.round(cssW * dpr)),
    pixelH: Math.max(1, Math.round(cssH * dpr)),
    rect: [
      camera.x - cssW / 2 / zoom - 4,
      camera.y - cssH / 2 / zoom - 4,
      camera.x + cssW / 2 / zoom + 4,
      camera.y + cssH / 2 / zoom + 4
    ]
  };
}

function intersectsAny(bounds, rects) {
  if (!rects || !rects.length) return true;
  for (const rect of rects) {
    if (boundsIntersect(bounds, rect)) return true;
  }
  return false;
}

function layerHasEraser(layer, liveStroke) {
  if (liveStroke && specForStroke(liveStroke).erase) return true;
  for (const stroke of layer.strokes) {
    if (specForStroke(stroke).erase) return true;
  }
  return false;
}

function drawLayerStrokes(ctx, layer, liveStroke, camera, view, options = {}) {
  const { clipRects = null, solidInk = false, includeFills = true, excludeHighlighter = false } = options;
  const { cssW, cssH, dpr, zoom, rect } = view;
  ctx.save();
  ctx.setTransform(
    dpr * zoom,
    0,
    0,
    dpr * zoom,
    dpr * (cssW / 2 - camera.x * zoom),
    dpr * (cssH / 2 - camera.y * zoom)
  );

  if (includeFills) {
    for (const fill of layer.fills || []) {
      const bounds = [fill.x, fill.y, fill.x + fill.width, fill.y + fill.height];
      if (!boundsIntersect(bounds, rect)) continue;
      if (clipRects && !intersectsAny(bounds, clipRects)) continue;
      const image = getFillImage(fill);
      if (!image) continue;
      ctx.save();
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-over';
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(image, fill.x, fill.y, fill.width, fill.height);
      ctx.restore();
    }
    // Inserted images sit above fills but below ink on the same layer, so the
    // user can write or draw annotations directly over a photo or diagram.
    for (const image of layer.images || []) {
      const bounds = imageBounds(image);
      if (!boundsIntersect(bounds, rect)) continue;
      if (clipRects && !intersectsAny(bounds, clipRects)) continue;
      const decoded = getFillImage(image);
      if (!decoded) continue;
      const rotation = Number.isFinite(image.rotation) ? image.rotation : 0;
      const cx = image.x + image.width / 2;
      const cy = image.y + image.height / 2;
      ctx.save();
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-over';
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.translate(cx, cy);
      ctx.rotate(rotation);
      ctx.drawImage(decoded, -image.width / 2, -image.height / 2, image.width, image.height);
      ctx.restore();
    }
  }

  for (const stroke of layer.strokes) {
    if (!stroke || !stroke.points || stroke.points.length < 3) continue;
    if (excludeHighlighter && stroke.tool === 'highlighter') continue;
    const entry = getStrokeEntry(stroke);
    if (!entry.bounds || !boundsIntersect(entry.bounds, rect)) continue;
    if (clipRects && !intersectsAny(entry.bounds, clipRects)) continue;
    const path = ensureStrokePath(entry, stroke);
    if (!path) continue;
    paintPath(ctx, entry.spec, stroke.color, stroke.opacity, path, entry.bounds, { solidInk });
  }

  if (liveStroke && liveStroke.points && liveStroke.points.length >= 3) {
    if (!(excludeHighlighter && liveStroke.tool === 'highlighter')) {
      const geometry = buildStrokeGeometry(liveStroke.points, {
        tool: liveStroke.tool,
        brush: liveStroke.brush,
        size: liveStroke.size,
        smoothing: liveStroke.smoothing,
        crisp: liveStroke.crisp === true
      });
      const path = pathFromGeometry(geometry);
      if (path) {
        if (!clipRects || intersectsAny(geometry.bounds, clipRects)) {
          const spec = specForStroke(liveStroke);
          paintPath(ctx, spec, liveStroke.color, liveStroke.opacity, path, geometry.bounds, { solidInk });
        }
      }
    }
  }
  ctx.restore();
}

function drawLayers(ctx, notebook, camera, view, options = {}) {
  const { live = null, layerId = null, getLayerBuffer, excludeHighlighter = false, solidInk = false, includeFills = true, clipRects = null } = options;
  const { pixelW, pixelH } = view;
  for (const layer of notebook.layers) {
    if (!layer.visible || layer.opacity <= 0.001) continue;
    if (layerId && layer.id !== layerId) continue;
    const liveHere = live && live.layerId === layer.id ? live.stroke : null;
    // Boundary masks use solid ink regardless of a layer's display opacity.
    const effectiveOpacity = solidInk ? 1 : layer.opacity;
    const buffered = effectiveOpacity < 0.999 || layerHasEraser(layer, liveHere);
    const layerOptions = { clipRects, solidInk, includeFills, excludeHighlighter };
    if (!buffered) {
      drawLayerStrokes(ctx, layer, liveHere, camera, view, layerOptions);
      continue;
    }
    const buffer = getLayerBuffer(pixelW, pixelH);
    const bctx = buffer.getContext('2d');
    bctx.save();
    bctx.setTransform(1, 0, 0, 1, 0, 0);
    bctx.globalAlpha = 1;
    bctx.globalCompositeOperation = 'source-over';
    bctx.clearRect(0, 0, pixelW, pixelH);
    bctx.restore();
    drawLayerStrokes(bctx, layer, liveHere, camera, view, layerOptions);

    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = effectiveOpacity;
    ctx.globalCompositeOperation = 'source-over';
    ctx.drawImage(buffer, 0, 0, pixelW, pixelH, 0, 0, pixelW, pixelH);
    ctx.restore();
  }
}

/**
 * Render a complete scene into `ctx`.
 */
export function drawScene(ctx, options) {
  const { cssW, cssH, dpr, notebook, camera, live = null, getLayerBuffer, skipBackground = false } = options;
  const pixelW = Math.max(1, Math.round(cssW * dpr));
  const pixelH = Math.max(1, Math.round(cssH * dpr));
  const view = makeView(camera, cssW, cssH, dpr);

  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
  ctx.clearRect(0, 0, pixelW, pixelH);
  ctx.restore();

  if (!skipBackground) {
    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    drawBackground(ctx, notebook.background, camera, cssW, cssH);
    ctx.restore();
  }

  drawLayers(ctx, notebook, camera, view, {
    live,
    getLayerBuffer,
    excludeHighlighter: options.excludeHighlighter === true,
    solidInk: options.solidInk === true,
    includeFills: options.includeFills !== false,
    layerId: options.layerId || null,
    clipRects: null
  });
}

function resizeCanvas(canvas, w, h) {
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }
}

/* ------------------------------------------------------------------ */
/* Main viewport renderer                                              */
/* ------------------------------------------------------------------ */

export class SceneRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false });
    this.cssW = 0;
    this.cssH = 0;
    this.dpr = 1;
    this.snapshot = null;
    this.backdrop = null;
    this.layerBuffer = null;
  }

  resize(cssW, cssH, dpr) {
    const safeW = Math.max(1, cssW);
    const safeH = Math.max(1, cssH);
    const pixelW = Math.max(1, Math.round(safeW * dpr));
    const pixelH = Math.max(1, Math.round(safeH * dpr));
    this.cssW = safeW;
    this.cssH = safeH;
    this.dpr = dpr;
    resizeCanvas(this.canvas, pixelW, pixelH);
  }

  _auxCanvas(current) {
    if (current) {
      resizeCanvas(current, this.canvas.width, this.canvas.height);
      return current;
    }
    const canvas = document.createElement('canvas');
    canvas.width = this.canvas.width;
    canvas.height = this.canvas.height;
    return canvas;
  }

  _copyToAux(current) {
    const aux = this._auxCanvas(current);
    const ctx = aux.getContext('2d');
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    ctx.drawImage(this.canvas, 0, 0);
    ctx.restore();
    return aux;
  }

  captureSnapshot() {
    this.snapshot = this._copyToAux(this.snapshot);
  }

  captureBackdrop() {
    this.backdrop = this._copyToAux(this.backdrop);
  }

  _getLayerBuffer(w, h) {
    if (!this.layerBuffer) this.layerBuffer = document.createElement('canvas');
    resizeCanvas(this.layerBuffer, w, h);
    return this.layerBuffer;
  }

  render(notebook, camera, live = null) {
    drawScene(this.ctx, {
      cssW: this.cssW,
      cssH: this.cssH,
      dpr: this.dpr,
      notebook,
      camera,
      live,
      getLayerBuffer: (w, h) => this._getLayerBuffer(w, h)
    });
  }

  /**
   * Draw one live stroke over a previously captured backdrop. Only valid when
   * the active layer is fully opaque and contains no eraser strokes.
   */
  renderLiveOverBackdrop(camera, liveStroke) {
    if (!this.backdrop) return false;
    const ctx = this.ctx;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    ctx.drawImage(this.backdrop, 0, 0, this.canvas.width, this.canvas.height, 0, 0, this.canvas.width, this.canvas.height);
    ctx.restore();

    const geometry = buildStrokeGeometry(liveStroke.points, {
      tool: liveStroke.tool,
      brush: liveStroke.brush,
      size: liveStroke.size,
      smoothing: liveStroke.smoothing,
      crisp: liveStroke.crisp === true
    });
    const path = pathFromGeometry(geometry);
    if (!path) return true;
    ctx.save();
    const zoom = camera.zoom;
    ctx.setTransform(
      this.dpr * zoom,
      0,
      0,
      this.dpr * zoom,
      this.dpr * (this.cssW / 2 - camera.x * zoom),
      this.dpr * (this.cssH / 2 - camera.y * zoom)
    );
    paintPath(ctx, specForStroke(liveStroke), liveStroke.color, liveStroke.opacity, path, geometry.bounds);
    ctx.restore();
    return true;
  }

  _drawSnapshotOnly(camera, snapshotCamera) {
    if (!this.snapshot) return false;
    const snapshot = this.snapshot;
    const scale = camera.zoom / snapshotCamera.zoom;
    const dx = this.dpr * ((this.cssW / 2) * (1 - scale) + (snapshotCamera.x - camera.x) * camera.zoom);
    const dy = this.dpr * ((this.cssH / 2) * (1 - scale) + (snapshotCamera.y - camera.y) * camera.zoom);
    const ctx = this.ctx;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(
      snapshot,
      0,
      0,
      snapshot.width,
      snapshot.height,
      dx,
      dy,
      this.canvas.width * scale,
      this.canvas.height * scale
    );
    ctx.restore();
    return true;
  }

  /** Transform the last full frame, filling the paper colour first. */
  drawSnapshot(camera, snapshotCamera, paperColor) {
    if (!this.snapshot) return false;
    const ctx = this.ctx;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = paperColor || '#F7F4EC';
    ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
    ctx.restore();
    return this._drawSnapshotOnly(camera, snapshotCamera);
  }

  /**
   * Smooth pan/zoom preview. The old snapshot supplies everything that was
   * already visible; only newly exposed strips/frames are rendered as vectors.
   */
  renderNavigation(notebook, camera, snapshotCamera) {
    if (!this.snapshot) {
      this.render(notebook, camera);
      return;
    }
    const { ctx, cssW, cssH, dpr } = this;
    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    drawBackground(ctx, notebook.background, camera, cssW, cssH);
    ctx.restore();

    this._drawSnapshotOnly(camera, snapshotCamera);

    const visible = viewWorldRect(camera, cssW, cssH);
    const covered = viewWorldRect(snapshotCamera, cssW, cssH);
    const uncovered = subtractRect(visible, covered);
    if (!uncovered.length) return;
    const margin = 1.5 / camera.zoom;
    // Uncovered rects are expanded slightly into the snapshot to hide seams.
    const coverRects = uncovered.map((r) => [r[0] - margin, r[1] - margin, r[2] + margin, r[3] + margin]);
    const view = makeView(camera, cssW, cssH, dpr);
    const zoom = camera.zoom;
    ctx.save();
    ctx.setTransform(
      dpr * zoom,
      0,
      0,
      dpr * zoom,
      dpr * (cssW / 2 - camera.x * zoom),
      dpr * (cssH / 2 - camera.y * zoom)
    );
    ctx.beginPath();
    for (const r of coverRects) ctx.rect(r[0], r[1], r[2] - r[0], r[3] - r[1]);
    ctx.clip();
    drawLayers(ctx, notebook, camera, view, {
      live: null,
      getLayerBuffer: (w, h) => this._getLayerBuffer(w, h),
      clipRects: coverRects
    });
    ctx.restore();
  }

  pickColor(cssX, cssY) {
    const x = Math.max(0, Math.min(this.canvas.width - 1, Math.round(cssX * this.dpr)));
    const y = Math.max(0, Math.min(this.canvas.height - 1, Math.round(cssY * this.dpr)));
    const data = this.ctx.getImageData(x, y, 1, 1).data;
    return rgbToHex(data[0], data[1], data[2]);
  }
}

/* ------------------------------------------------------------------ */
/* Flood-fill boundary mask                                            */
/* ------------------------------------------------------------------ */

/**
 * Draw ink silhouettes (no paper, no fills, no highlighter) onto a transparent
 * canvas at 1:1 pixel resolution. `camera.zoom` is interpreted as output
 * pixels per world unit when used via this helper.
 */
export function renderInkMask(notebook, camera, pixelW, pixelH, options = {}) {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(pixelW));
  canvas.height = Math.max(1, Math.round(pixelH));
  const ctx = canvas.getContext('2d');
  const view = makeView(camera, canvas.width, canvas.height, 1);
  let buffer = null;
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.restore();
  drawLayers(ctx, notebook, camera, view, {
    live: null,
    layerId: options.layerId || null,
    getLayerBuffer: (w, h) => {
      if (!buffer) buffer = document.createElement('canvas');
      resizeCanvas(buffer, w, h);
      return buffer;
    },
    excludeHighlighter: true,
    solidInk: true,
    includeFills: false,
    clipRects: null
  });
  return canvas;
}

/* ------------------------------------------------------------------ */
/* Export and preview helpers                                          */
/* ------------------------------------------------------------------ */

/**
 * Render any camera view into a standalone canvas (used for PNG export).
 */
export function renderNotebookToCanvas(notebook, camera, cssW, cssH, dpr = 1) {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(cssW * dpr));
  canvas.height = Math.max(1, Math.round(cssH * dpr));
  const ctx = canvas.getContext('2d', { alpha: false });
  let buffer = null;
  drawScene(ctx, {
    cssW,
    cssH,
    dpr,
    notebook,
    camera,
    live: null,
    getLayerBuffer: (w, h) => {
      if (!buffer) buffer = document.createElement('canvas');
      resizeCanvas(buffer, w, h);
      return buffer;
    }
  });
  return canvas;
}

/**
 * Paint the sample stroke shown in the brush panel.
 */
export function drawBrushPreview(canvas, options) {
  const { tool, brush, spec: providedSpec, size = 5, opacity = 1, smoothing = 0.3, color = '#23262D', pressure = true } = options;
  const ctx = canvas.getContext('2d');
  const width = canvas.width;
  const height = canvas.height;
  const spec = providedSpec || brushSpecOf(tool, brush);
  const paper = '#F7F4EC';
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
  ctx.clearRect(0, 0, width, height);
  ctx.fillStyle = paper;
  ctx.fillRect(0, 0, width, height);

  const guideStrokes = () => {
    ctx.fillStyle = '#343A43';
    ctx.fillRect(width * 0.09, height * 0.25, width * 0.82, height * 0.1);
    ctx.fillRect(width * 0.09, height * 0.45, width * 0.82, height * 0.1);
    ctx.fillRect(width * 0.09, height * 0.65, width * 0.82, height * 0.1);
  };

  if (spec.objectEraser) {
    guideStrokes();
    // Show one whole guide line being removed.
    ctx.save();
    ctx.globalCompositeOperation = 'destination-out';
    ctx.fillStyle = 'rgba(0,0,0,1)';
    ctx.fillRect(width * 0.02, height * 0.4, width * 0.96, height * 0.2);
    ctx.restore();
    ctx.restore();
    return;
  }

  if (spec.erase) guideStrokes();

  const sample = [];
  const stepCount = 90;
  for (let i = 0; i <= stepCount; i++) {
    const t = i / stepCount;
    const x = 56 + (width - 112) * t;
    const y = height * 0.6 - 52 * t + 32 * Math.sin(t * Math.PI * 2);
    let p = pressure ? 0.12 + 0.88 * Math.pow(Math.sin(Math.PI * t), 1.2) : 0.5;
    if (spec.minWidth === spec.maxWidth) p = 0.5;
    sample.push(x, y, p);
  }

  const geometry = buildStrokeGeometry(sample, {
    tool,
    brush: providedSpec || brush || undefined,
    size,
    smoothing
  });
  const path = pathFromGeometry(geometry);
  if (path) {
    paintPath(ctx, spec, color, opacity, path, geometry.bounds);
  }
  ctx.restore();
}

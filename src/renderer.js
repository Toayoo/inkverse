import { toolOf } from './brushes.js';
import {
  boundsIntersect,
  buildStrokeGeometry,
  clamp,
  strokePointBounds
} from './geometry.js';

/* ------------------------------------------------------------------ */
/* Cached vector paths                                                 */
/* ------------------------------------------------------------------ */

const strokeCache = new WeakMap();

function pathFromGeometry(geometry) {
  if (!geometry) return null;
  const path = new Path2D();
  if (geometry.kind === 'dot') {
    path.moveTo(geometry.x + geometry.r, geometry.y);
    path.arc(geometry.x, geometry.y, geometry.r, 0, Math.PI * 2);
    path.closePath();
    return path;
  }
  const coords = geometry.coords;
  if (!coords || coords.length < 6) return null;
  path.moveTo(coords[0], coords[1]);
  for (let i = 2; i < coords.length; i += 2) {
    path.lineTo(coords[i], coords[i + 1]);
  }
  path.closePath();
  return path;
}

function getStrokeEntry(stroke) {
  let entry = strokeCache.get(stroke);
  if (entry) return entry;
  const spec = toolOf(stroke.tool);
  entry = {
    path: null,
    built: false,
    failed: false,
    bounds: strokePointBounds(stroke),
    erase: spec.erase,
    blend: spec.blend
  };
  strokeCache.set(stroke, entry);
  return entry;
}

function ensureStrokePath(entry, stroke) {
  if (entry.built) return entry.path;
  entry.built = true;
  const geometry = buildStrokeGeometry(stroke.points, {
    tool: stroke.tool,
    size: stroke.size,
    smoothing: stroke.smoothing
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

function paintPath(ctx, toolId, color, opacity, path, specOverride) {
  const spec = specOverride || toolOf(toolId);
  ctx.globalAlpha = clamp(Number.isFinite(opacity) ? opacity : spec.defaultOpacity, 0, 1);
  ctx.globalCompositeOperation = spec.erase
    ? 'destination-out'
    : spec.blend === 'multiply'
      ? 'multiply'
      : 'source-over';
  ctx.fillStyle = spec.erase ? '#000000' : color || '#23262D';
  ctx.fill(path);
}

function layerHasEraser(layer, liveStroke) {
  if (liveStroke && toolOf(liveStroke.tool).erase) return true;
  for (const stroke of layer.strokes) {
    if (toolOf(stroke.tool).erase) return true;
  }
  return false;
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

function drawLayerStrokes(ctx, layer, liveStroke, camera, view) {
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

  for (const stroke of layer.strokes) {
    if (!stroke || !stroke.points || stroke.points.length < 3) continue;
    const entry = getStrokeEntry(stroke);
    if (!entry.bounds || !boundsIntersect(entry.bounds, rect)) continue;
    const path = ensureStrokePath(entry, stroke);
    if (!path) continue;
    if (!boundsIntersect(entry.bounds, rect)) continue;
    paintPath(ctx, stroke.tool, stroke.color, stroke.opacity, path);
  }

  if (liveStroke && liveStroke.points && liveStroke.points.length >= 3) {
    const geometry = buildStrokeGeometry(liveStroke.points, {
      tool: liveStroke.tool,
      size: liveStroke.size,
      smoothing: liveStroke.smoothing
    });
    const path = pathFromGeometry(geometry);
    if (path) {
      const spec = toolOf(liveStroke.tool);
      paintPath(ctx, liveStroke.tool, liveStroke.color, liveStroke.opacity, path, spec);
    }
  }
  ctx.restore();
}

/**
 * Render a complete scene into `ctx`.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {object} options
 * @param {number} options.cssW logical width in CSS pixels
 * @param {number} options.cssH logical height in CSS pixels
 * @param {number} options.dpr device pixel ratio
 * @param {object} options.notebook normalized notebook
 * @param {{x:number,y:number,zoom:number}} options.camera
 * @param {{layerId:string, stroke:object}|null} [options.live]
 * @param {(w:number,h:number)=>HTMLCanvasElement} options.getLayerBuffer
 */
export function drawScene(ctx, options) {
  const { cssW, cssH, dpr, notebook, camera, live, getLayerBuffer } = options;
  const pixelW = Math.max(1, Math.round(cssW * dpr));
  const pixelH = Math.max(1, Math.round(cssH * dpr));
  const zoom = camera.zoom;
  const view = {
    cssW,
    cssH,
    dpr,
    zoom,
    rect: [
      camera.x - cssW / 2 / zoom - 4,
      camera.y - cssH / 2 / zoom - 4,
      camera.x + cssW / 2 / zoom + 4,
      camera.y + cssH / 2 / zoom + 4
    ]
  };

  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
  ctx.clearRect(0, 0, pixelW, pixelH);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  drawBackground(ctx, notebook.background, camera, cssW, cssH);
  ctx.restore();

  for (const layer of notebook.layers) {
    if (!layer.visible || layer.opacity <= 0.001) continue;
    const liveHere = live && live.layerId === layer.id ? live.stroke : null;
    const buffered = layer.opacity < 0.999 || layerHasEraser(layer, liveHere);
    if (!buffered) {
      drawLayerStrokes(ctx, layer, liveHere, camera, view);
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
    drawLayerStrokes(bctx, layer, liveHere, camera, view);

    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = layer.opacity;
    ctx.globalCompositeOperation = 'source-over';
    ctx.drawImage(buffer, 0, 0, pixelW, pixelH, 0, 0, pixelW, pixelH);
    ctx.restore();
  }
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

  _auxCanvas(current, options) {
    if (current) {
      resizeCanvas(current, this.canvas.width, this.canvas.height);
      return current;
    }
    const canvas = document.createElement('canvas');
    canvas.width = this.canvas.width;
    canvas.height = this.canvas.height;
    if (options) canvas.getContext('2d', options);
    return canvas;
  }

  _copyToAux(current, options) {
    const aux = this._auxCanvas(current, options);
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
      size: liveStroke.size,
      smoothing: liveStroke.smoothing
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
    paintPath(ctx, liveStroke.tool, liveStroke.color, liveStroke.opacity, path);
    ctx.restore();
    return true;
  }

  /** Cheap preview while panning/zooming: transform the last full frame. */
  drawSnapshot(camera, snapshotCamera, paperColor) {
    if (!this.snapshot) return false;
    const ctx = this.ctx;
    const snapshot = this.snapshot;
    const scale = camera.zoom / snapshotCamera.zoom;
    const dx = this.dpr * (this.cssW / 2 * (1 - scale) + (snapshotCamera.x - camera.x) * camera.zoom);
    const dy = this.dpr * (this.cssH / 2 * (1 - scale) + (snapshotCamera.y - camera.y) * camera.zoom);
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = paperColor || '#F7F4EC';
    ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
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
  const { tool, size, opacity, smoothing, color, pressure } = options;
  const ctx = canvas.getContext('2d');
  const width = canvas.width;
  const height = canvas.height;
  const spec = toolOf(tool);
  const paper = '#F7F4EC';
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
  ctx.clearRect(0, 0, width, height);
  ctx.fillStyle = paper;
  ctx.fillRect(0, 0, width, height);

  if (spec.erase) {
    // A few bold guide lines for the eraser to bite into.
    ctx.fillStyle = '#343A43';
    ctx.fillRect(width * 0.09, height * 0.25, width * 0.82, height * 0.1);
    ctx.fillRect(width * 0.09, height * 0.45, width * 0.82, height * 0.1);
    ctx.fillRect(width * 0.09, height * 0.65, width * 0.82, height * 0.1);
  }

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

  const geometry = buildStrokeGeometry(sample, { tool, size, smoothing });
  const path = pathFromGeometry(geometry);
  if (path) {
    ctx.save();
    ctx.globalAlpha = clamp(opacity, 0, 1);
    ctx.globalCompositeOperation = spec.erase ? 'destination-out' : spec.blend === 'multiply' ? 'multiply' : 'source-over';
    ctx.fillStyle = spec.erase ? '#000000' : color;
    ctx.fill(path);
    ctx.restore();
  }
  ctx.restore();
}

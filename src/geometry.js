import { TOOL_ORDER, strokeRadius } from './brushes.js';

export const MIN_ZOOM = 0.02;
export const MAX_ZOOM = 8;

export function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

export function clampZoom(zoom) {
  return clamp(Number.isFinite(zoom) ? zoom : 1, MIN_ZOOM, MAX_ZOOM);
}

export function makeId(prefix = 'id') {
  try {
    if (globalThis.crypto && typeof globalThis.crypto.randomUUID === 'function') {
      return `${prefix}_${globalThis.crypto.randomUUID()}`;
    }
  } catch {
    // Fall through to the timestamp based id.
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

/* ------------------------------------------------------------------ */
/* Camera                                                              */
/* ------------------------------------------------------------------ */

/** Screen position (CSS px, relative to the canvas) -> world position. */
export function screenToWorld(camera, sx, sy, width, height) {
  return {
    x: camera.x + (sx - width / 2) / camera.zoom,
    y: camera.y + (sy - height / 2) / camera.zoom
  };
}

/** World position -> screen position (CSS px, relative to the canvas). */
export function worldToScreen(camera, wx, wy, width, height) {
  return {
    x: (wx - camera.x) * camera.zoom + width / 2,
    y: (wy - camera.y) * camera.zoom + height / 2
  };
}

/** Zoom while keeping the world point under (sx, sy) fixed on screen. */
export function zoomAroundScreen(camera, sx, sy, nextZoom, width, height) {
  const zoom = clampZoom(nextZoom);
  const anchor = screenToWorld(camera, sx, sy, width, height);
  return {
    x: anchor.x - (sx - width / 2) / zoom,
    y: anchor.y - (sy - height / 2) / zoom,
    zoom
  };
}

/** Drag the canvas by a screen-space delta. */
export function panByScreen(camera, dx, dy) {
  return {
    x: camera.x - dx / camera.zoom,
    y: camera.y - dy / camera.zoom,
    zoom: camera.zoom
  };
}

/**
 * Fit a world-space rectangle into the viewport. Never zooms in past maxZoom.
 */
export function fitCameraToBounds(bounds, width, height, padding = 64, maxZoom = 1.25) {
  if (!bounds) return { x: 0, y: 0, zoom: 1 };
  const [minX, minY, maxX, maxY] = bounds;
  const bw = Math.max(1, maxX - minX);
  const bh = Math.max(1, maxY - minY);
  const availW = Math.max(80, width - padding * 2);
  const availH = Math.max(80, height - padding * 2);
  const zoom = clamp(Math.min(availW / bw, availH / bh, maxZoom), MIN_ZOOM, MAX_ZOOM);
  return {
    x: (minX + maxX) / 2,
    y: (minY + maxY) / 2,
    zoom
  };
}

/* ------------------------------------------------------------------ */
/* Bounds                                                              */
/* ------------------------------------------------------------------ */

/** Bounding box of raw stroke points, padded by half the brush diameter. */
export function strokePointBounds(stroke) {
  const points = stroke && stroke.points;
  if (!Array.isArray(points) || points.length < 3) return null;
  const pad = (Number.isFinite(stroke.size) ? stroke.size : 1) / 2 + 2;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (let i = 0; i + 2 < points.length; i += 3) {
    const x = points[i];
    const y = points[i + 1];
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
  }
  if (!Number.isFinite(minX)) return null;
  return [minX - pad, minY - pad, maxX + pad, maxY + pad];
}

export function unionBounds(a, b) {
  if (!a) return b ? b.slice() : null;
  if (!b) return a.slice();
  return [
    Math.min(a[0], b[0]),
    Math.min(a[1], b[1]),
    Math.max(a[2], b[2]),
    Math.max(a[3], b[3])
  ];
}

export function boundsIntersect(a, b) {
  return !!a && !!b && a[0] <= b[2] && a[2] >= b[0] && a[1] <= b[3] && a[3] >= b[1];
}

/* ------------------------------------------------------------------ */
/* Stroke geometry                                                     */
/* ------------------------------------------------------------------ */

/**
 * Build a filled, variable-width outline for a stroke.
 *
 * The returned `coords` array is a closed polygon [x,y,x,y,...]. Pressure is
 * interpolated along a Catmull-Rom curve, then offsets are applied on both
 * sides of the centreline, with round caps sampled at both ends.
 *
 * @param {number[]} points flat [x,y,pressure,...] in world units
 * @param {{tool?: string, size?: number, smoothing?: number}} options
 * @returns {{kind: 'dot'|'poly', x?: number, y?: number, r?: number, coords?: number[], bounds: number[], maxRadius: number}|null}
 */
export function buildStrokeGeometry(points, options = {}) {
  if (!Array.isArray(points) || points.length < 3) return null;
  const toolId = TOOL_ORDER.includes(options.tool) ? options.tool : 'pen';
  const size = Number.isFinite(options.size) && options.size > 0 ? options.size : 4;
  const smoothing = clamp(Number.isFinite(options.smoothing) ? options.smoothing : 0.3, 0, 1);

  /* Read and de-duplicate the input. */
  const raw = [];
  for (let i = 0; i + 2 < points.length; i += 3) {
    const x = points[i];
    const y = points[i + 1];
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
    const p = clamp(Number.isFinite(points[i + 2]) ? points[i + 2] : 0.5, 0, 1);
    const last = raw[raw.length - 1];
    if (last && Math.hypot(x - last.x, y - last.y) < 1e-4) {
      last.p = p;
    } else {
      raw.push({ x, y, p });
    }
  }
  if (!raw.length) return null;

  if (raw.length === 1) {
    const r = strokeRadius(toolId, size, raw[0].p);
    return {
      kind: 'dot',
      x: raw[0].x,
      y: raw[0].y,
      r,
      bounds: [raw[0].x - r - 1, raw[0].y - r - 1, raw[0].x + r + 1, raw[0].y + r + 1],
      maxRadius: r
    };
  }

  /* Interior Laplacian smoothing for the "stabilizer" slider. */
  let pts = raw;
  const passes = Math.round(smoothing * 2.2);
  const strength = smoothing * 0.8;
  for (let pass = 0; pass < Math.min(2, passes); pass++) {
    const next = pts.map((pt) => ({ ...pt }));
    for (let i = 1; i < pts.length - 1; i++) {
      next[i].x = pts[i].x * (1 - strength) + ((pts[i - 1].x + pts[i + 1].x) / 2) * strength;
      next[i].y = pts[i].y * (1 - strength) + ((pts[i - 1].y + pts[i + 1].y) / 2) * strength;
      next[i].p = pts[i].p * (1 - strength * 0.6) + ((pts[i - 1].p + pts[i + 1].p) / 2) * strength * 0.6;
    }
    pts = next;
  }

  /* Resample through a Catmull-Rom spline. */
  let totalLength = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    totalLength += Math.hypot(pts[i + 1].x - pts[i].x, pts[i + 1].y - pts[i].y);
  }
  const baseStep = clamp(size * 0.15, 0.75, 2.4);
  const step = Math.max(baseStep, totalLength / 6000);
  const center = [];
  const appendCenter = (x, y, p) => {
    const r = strokeRadius(toolId, size, p);
    center.push({ x, y, p, r });
  };

  appendCenter(pts[0].x, pts[0].y, pts[0].p);
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[Math.min(pts.length - 1, i + 2)];
    const segLength = Math.hypot(p2.x - p1.x, p2.y - p1.y);
    const steps = Math.max(1, Math.ceil(segLength / step));
    for (let k = 1; k <= steps; k++) {
      const t = k / steps;
      const t2 = t * t;
      const t3 = t2 * t;
      const x =
        0.5 *
        (2 * p1.x +
          (-p0.x + p2.x) * t +
          (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 +
          (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3);
      const y =
        0.5 *
        (2 * p1.y +
          (-p0.y + p2.y) * t +
          (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 +
          (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3);
      const pressure = p1.p + (p2.p - p1.p) * t;
      appendCenter(x, y, pressure);
    }
  }

  const n = center.length;
  if (n < 2) return null;

  /* Offsets along the local normal on both sides. */
  const left = new Array(n);
  const right = new Array(n);
  let lastTx = center[1].x - center[0].x;
  let lastTy = center[1].y - center[0].y;
  let lastLen = Math.hypot(lastTx, lastTy);
  if (lastLen < 1e-9) {
    lastTx = 1;
    lastTy = 0;
    lastLen = 1;
  }
  const startAngle = Math.atan2(lastTy, lastTx);
  let endAngle = startAngle;
  for (let i = 0; i < n; i++) {
    let dx;
    let dy;
    if (i === 0) {
      dx = center[1].x - center[0].x;
      dy = center[1].y - center[0].y;
    } else if (i === n - 1) {
      dx = center[n - 1].x - center[n - 2].x;
      dy = center[n - 1].y - center[n - 2].y;
    } else {
      dx = center[i + 1].x - center[i - 1].x;
      dy = center[i + 1].y - center[i - 1].y;
    }
    const len = Math.hypot(dx, dy);
    let tx;
    let ty;
    if (len < 1e-9) {
      tx = lastTx;
      ty = lastTy;
    } else {
      tx = dx / len;
      ty = dy / len;
      lastTx = tx;
      lastTy = ty;
    }
    const nx = -ty;
    const ny = tx;
    const r = center[i].r;
    left[i] = [center[i].x + nx * r, center[i].y + ny * r];
    right[i] = [center[i].x - nx * r, center[i].y - ny * r];
    if (i === n - 1) endAngle = Math.atan2(ty, tx);
  }

  const coords = [];
  const push = (x, y) => {
    coords.push(x, y);
  };
  for (let i = 0; i < n; i++) push(left[i][0], left[i][1]);

  /* Round cap at the end. */
  const capSegments = 6;
  for (let k = 1; k < capSegments; k++) {
    const angle = endAngle + Math.PI / 2 - (Math.PI * k) / capSegments;
    push(center[n - 1].x + Math.cos(angle) * center[n - 1].r, center[n - 1].y + Math.sin(angle) * center[n - 1].r);
  }
  for (let i = n - 1; i >= 0; i--) push(right[i][0], right[i][1]);

  /* Round cap at the start. */
  for (let k = 1; k < capSegments; k++) {
    const angle = startAngle - Math.PI / 2 - (Math.PI * k) / capSegments;
    push(center[0].x + Math.cos(angle) * center[0].r, center[0].y + Math.sin(angle) * center[0].r);
  }

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let maxRadius = 0;
  for (let i = 0; i < n; i++) {
    const c = center[i];
    if (c.r > maxRadius) maxRadius = c.r;
    if (c.x < minX) minX = c.x;
    if (c.y < minY) minY = c.y;
    if (c.x > maxX) maxX = c.x;
    if (c.y > maxY) maxY = c.y;
  }

  return {
    kind: 'poly',
    coords,
    bounds: [minX - maxRadius - 1, minY - maxRadius - 1, maxX + maxRadius + 1, maxY + maxRadius + 1],
    maxRadius
  };
}

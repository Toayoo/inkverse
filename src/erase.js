import { brushSpecOf, radiusFromSpec } from './brushes.js';
import { strokePointBounds } from './geometry.js';

function pointSegmentDistance(px, py, ax, ay, bx, by) {
  const vx = bx - ax;
  const vy = by - ay;
  const len2 = vx * vx + vy * vy;
  if (len2 < 1e-12) return Math.hypot(px - ax, py - ay);
  const t = Math.max(0, Math.min(1, ((px - ax) * vx + (py - ay) * vy) / len2));
  return Math.hypot(px - (ax + vx * t), py - (ay + vy * t));
}

/**
 * True when the swept ink of a stroke (including pressure width) intersects
 * the circle used by the whole-stroke eraser. Fill patches and eraser strokes
 * are not whole-stroke targets.
 */
export function hitTestStroke(stroke, x, y, eraserRadius) {
  if (!stroke || !Array.isArray(stroke.points) || stroke.points.length < 3) return false;
  const spec = brushSpecOf(stroke.tool, stroke.brush);
  if (spec.erase === true || spec.objectEraser === true) return false;
  if (!Number.isFinite(x) || !Number.isFinite(y)) return false;
  const radius = Math.max(0.2, Number.isFinite(eraserRadius) ? eraserRadius : 1);
  const bounds = strokePointBounds(stroke);
  if (bounds && (x + radius < bounds[0] || x - radius > bounds[2] || y + radius < bounds[1] || y - radius > bounds[3])) {
    return false;
  }
  const points = stroke.points;
  const count = Math.floor(points.length / 3);
  const size = Number.isFinite(stroke.size) ? stroke.size : 4;
  const radii = new Array(count);
  for (let i = 0; i < count; i++) {
    const p = Number.isFinite(points[i * 3 + 2]) ? points[i * 3 + 2] : 0.5;
    radii[i] = radiusFromSpec(spec, size, p);
  }
  if (count === 1) {
    return Math.hypot(points[0] - x, points[1] - y) <= radius + radii[0];
  }
  for (let i = 0; i < count - 1; i++) {
    const a = i * 3;
    const b = (i + 1) * 3;
    const d = pointSegmentDistance(x, y, points[a], points[a + 1], points[b], points[b + 1]);
    const threshold = radius + Math.max(radii[i], radii[i + 1]);
    if (d <= threshold) return true;
  }
  return false;
}

/** First matching stroke in a layer (used by tests and simple clicks). */
export function findFirstHit(strokes, x, y, eraserRadius) {
  for (let i = 0; i < strokes.length; i++) {
    if (hitTestStroke(strokes[i], x, y, eraserRadius)) return i;
  }
  return -1;
}

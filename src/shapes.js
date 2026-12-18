/**
 * QuickShape recognition.
 *
 * Takes the centreline of a just-drawn freehand stroke and tries to fit a
 * tidy geometric form to it. All thresholds are expressed in CSS pixels, so
 * the recognition feels the same at every zoom level. The result is a list
 * of world-space centreline points (without pressure); the caller adds a
 * pressure profile and turns it into a normal stroke.
 */

const DEG = Math.PI / 180;

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function dist(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function subtract(a, b) {
  return { x: a.x - b.x, y: a.y - b.y };
}

function add(a, b) {
  return { x: a.x + b.x, y: a.y + b.y };
}

function scaleVec(v, s) {
  return { x: v.x * s, y: v.y * s };
}

function angleBetween(a, b) {
  const la = Math.hypot(a.x, a.y);
  const lb = Math.hypot(b.x, b.y);
  if (la < 1e-9 || lb < 1e-9) return 0;
  const cos = clamp((a.x * b.x + a.y * b.y) / (la * lb), -1, 1);
  return Math.acos(cos);
}

function pathLength(points) {
  let total = 0;
  for (let i = 1; i < points.length; i++) total += dist(points[i - 1], points[i]);
  return total;
}

function polygonLength(points) {
  let total = 0;
  for (let i = 0; i < points.length; i++) {
    total += dist(points[i], points[(i + 1) % points.length]);
  }
  return total;
}

function boundsOf(points) {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of points) {
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }
  const width = maxX - minX;
  const height = maxY - minY;
  return { minX, minY, maxX, maxY, width, height, diag: Math.hypot(width, height), cx: (minX + maxX) / 2, cy: (minY + maxY) / 2 };
}

function pointSegmentDistance(p, a, b) {
  const vx = b.x - a.x;
  const vy = b.y - a.y;
  const wx = p.x - a.x;
  const wy = p.y - a.y;
  const len2 = vx * vx + vy * vy;
  if (len2 < 1e-12) return Math.hypot(wx, wy);
  const t = clamp((wx * vx + wy * vy) / len2, 0, 1);
  return Math.hypot(p.x - (a.x + vx * t), p.y - (a.y + vy * t));
}

function dedupe(points, minDistance) {
  const out = [];
  for (const p of points) {
    const last = out[out.length - 1];
    if (!last || dist(p, last) >= minDistance) out.push(p);
  }
  if (out.length >= 2) {
    // Keep the true final point if the tail was very close to its predecessor.
    const last = points[points.length - 1];
    if (dist(out[out.length - 1], last) > 1e-9) out.push(last);
  }
  return out;
}

function resampleOpen(points, count) {
  if (points.length < 2) return points.slice();
  const lengths = [0];
  for (let i = 1; i < points.length; i++) lengths.push(lengths[i - 1] + dist(points[i - 1], points[i]));
  const total = lengths[lengths.length - 1];
  if (total < 1e-9) return [points[0]];
  const out = [];
  let seg = 0;
  for (let k = 0; k < count; k++) {
    const target = (total * k) / (count - 1);
    while (seg < lengths.length - 2 && lengths[seg + 1] < target) seg += 1;
    const segStart = lengths[seg];
    const segEnd = lengths[seg + 1];
    const t = segEnd - segStart < 1e-12 ? 0 : clamp((target - segStart) / (segEnd - segStart), 0, 1);
    const a = points[seg];
    const b = points[seg + 1];
    out.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
  }
  return out;
}

function resampleClosed(points, count) {
  if (points.length < 2) return points.slice();
  const contour = points.concat([points[0]]);
  const sampled = resampleOpen(contour, count);
  sampled.pop();
  return sampled;
}

/* ------------------------------------------------------------------ */
/* RDP simplification                                                  */
/* ------------------------------------------------------------------ */

function rdp(points, epsilon) {
  const n = points.length;
  if (n <= 2) return points.slice();
  const keep = new Uint8Array(n);
  keep[0] = 1;
  keep[n - 1] = 1;
  const stack = [[0, n - 1]];
  while (stack.length) {
    const [start, end] = stack.pop();
    let maxDistance = 0;
    let maxIndex = -1;
    const a = points[start];
    const b = points[end];
    for (let i = start + 1; i < end; i++) {
      const d = pointSegmentDistance(points[i], a, b);
      if (d > maxDistance) {
        maxDistance = d;
        maxIndex = i;
      }
    }
    if (maxIndex >= 0 && maxDistance > epsilon) {
      keep[maxIndex] = 1;
      stack.push([start, maxIndex], [maxIndex, end]);
    }
  }
  const out = [];
  for (let i = 0; i < n; i++) if (keep[i]) out.push(points[i]);
  return out;
}

function mergeClosedVertices(vertices, options) {
  const { minSide, turnTol } = options;
  let list = vertices.slice();
  let changed = true;
  let guard = 0;
  while (changed && list.length > 3 && guard < 20) {
    changed = false;
    guard += 1;
    for (let i = 0; i < list.length; i++) {
      const prev = list[(i - 1 + list.length) % list.length];
      const cur = list[i];
      const next = list[(i + 1) % list.length];
      const inVec = subtract(cur, prev);
      const outVec = subtract(next, cur);
      const turn = angleBetween(inVec, outVec);
      const sideIn = Math.hypot(inVec.x, inVec.y);
      const sideOut = Math.hypot(outVec.x, outVec.y);
      if (sideIn < minSide || sideOut < minSide || turn < turnTol) {
        list.splice(i, 1);
        changed = true;
        break;
      }
    }
  }
  return list;
}

function simplifyClosed(points, epsilon, unit) {
  // Start at the point farthest from the centroid so a rectangle begins at a
  // real corner rather than halfway along a side.
  let cx = 0;
  let cy = 0;
  for (const p of points) {
    cx += p.x;
    cy += p.y;
  }
  cx /= points.length;
  cy /= points.length;
  let startIndex = 0;
  let farthest = -1;
  for (let i = 0; i < points.length; i++) {
    const d = Math.hypot(points[i].x - cx, points[i].y - cy);
    if (d > farthest) {
      farthest = d;
      startIndex = i;
    }
  }
  const rotated = points.slice(startIndex).concat(points.slice(0, startIndex), [points[startIndex]]);
  let simple = rdp(rotated, epsilon);
  simple.pop(); // closing duplicate
  simple = mergeClosedVertices(simple, {
    minSide: Math.max(6 * unit, epsilon * 0.9),
    turnTol: 14 * DEG
  });
  return simple;
}

/* ------------------------------------------------------------------ */
/* Circle and ellipse fitting                                         */
/* ------------------------------------------------------------------ */

function solve3(matrix, rhs) {
  const [a, b, c, d, e, f, g, h, i] = matrix;
  const [j, k, l] = rhs;
  const det = a * (e * i - f * h) - b * (d * i - f * g) + c * (d * h - e * g);
  if (!Number.isFinite(det) || Math.abs(det) < 1e-12) return null;
  const x = (j * (e * i - f * h) - b * (k * i - f * l) + c * (k * h - e * l)) / det;
  const y = (a * (k * i - f * l) - j * (d * i - f * g) + c * (d * l - k * g)) / det;
  const z = (a * (e * l - k * h) - b * (d * l - k * g) + j * (d * h - e * g)) / det;
  return [x, y, z];
}

/** Kasa circle fit on raw points. Returns {cx, cy, r, meanErr, maxErr}. */
function fitCircle(points) {
  const n = points.length;
  if (n < 4) return null;
  let mx = 0;
  let my = 0;
  for (const p of points) {
    mx += p.x;
    my += p.y;
  }
  mx /= n;
  my /= n;
  let Sxx = 0;
  let Sxy = 0;
  let Syy = 0;
  let Sx = 0;
  let Sy = 0;
  let Sx3 = 0;
  let Sx2y = 0;
  let Sxy2 = 0;
  let Sy3 = 0;
  for (const p of points) {
    const x = p.x - mx;
    const y = p.y - my;
    const xx = x * x;
    const yy = y * y;
    Sxx += xx;
    Sxy += x * y;
    Syy += yy;
    Sx += x;
    Sy += y;
    Sx3 += xx * x;
    Sx2y += xx * y;
    Sxy2 += x * yy;
    Sy3 += yy * y;
  }
  const sol = solve3(
    [Sxx, Sxy, Sx, Sxy, Syy, Sy, Sx, Sy, n],
    [-(Sx3 + Sxy2), -(Sx2y + Sy3), -(Sxx + Syy)]
  );
  if (!sol) return null;
  const [D, E, F] = sol;
  const localCx = -D / 2;
  const localCy = -E / 2;
  const r2 = localCx * localCx + localCy * localCy - F;
  if (!Number.isFinite(r2) || r2 <= 0) return null;
  const r = Math.sqrt(r2);
  const cx = mx + localCx;
  const cy = my + localCy;
  let sumErr = 0;
  let maxErr = 0;
  for (const p of points) {
    const err = Math.abs(Math.hypot(p.x - cx, p.y - cy) - r);
    sumErr += err;
    if (err > maxErr) maxErr = err;
  }
  return { cx, cy, r, meanErr: sumErr / n, maxErr };
}

function unwrapSweep(points, cx, cy) {
  let prev = Math.atan2(points[0].y - cy, points[0].x - cx);
  const start = prev;
  let total = 0;
  let traveled = 0;
  for (let i = 1; i < points.length; i++) {
    let angle = Math.atan2(points[i].y - cy, points[i].x - cx);
    let delta = angle - prev;
    while (delta > Math.PI) delta -= Math.PI * 2;
    while (delta < -Math.PI) delta += Math.PI * 2;
    total += delta;
    traveled += Math.abs(delta);
    prev = angle;
  }
  return { start, sweep: total, traveled };
}

function arcPoints(cx, cy, r, start, sweep, count) {
  const out = [];
  for (let i = 0; i <= count; i++) {
    const angle = start + (sweep * i) / count;
    out.push({ x: cx + Math.cos(angle) * r, y: cy + Math.sin(angle) * r });
  }
  return out;
}

/**
 * Fit an ellipse to a near-closed loop using covariance of arc-length
 * samples. For uniformly sampled ellipse points, covariance eigenvalues are
 * a^2/2 and b^2/2, which gives a stable, simple axis estimate.
 */
function fitEllipse(points, zoom, unit) {
  if (points.length < 8) return null;
  const samples = resampleOpen(points, 120);
  let mx = 0;
  let my = 0;
  for (const p of samples) {
    mx += p.x;
    my += p.y;
  }
  mx /= samples.length;
  my /= samples.length;
  let cxx = 0;
  let cxy = 0;
  let cyy = 0;
  for (const p of samples) {
    const x = p.x - mx;
    const y = p.y - my;
    cxx += x * x;
    cxy += x * y;
    cyy += y * y;
  }
  cxx /= samples.length;
  cxy /= samples.length;
  cyy /= samples.length;
  const trace = cxx + cyy;
  const det = cxx * cyy - cxy * cxy;
  const disc = Math.sqrt(Math.max(0, (trace * trace) / 4 - det));
  let l1 = trace / 2 + disc;
  let l2 = trace / 2 - disc;
  if (!(l1 > 0) || !(l2 > 0)) return null;
  let a = Math.sqrt(2 * l1);
  let b = Math.sqrt(2 * l2);
  let rot = 0.5 * Math.atan2(2 * cxy, cxx - cyy);
  if (b > a) {
    const tmp = a;
    a = b;
    b = tmp;
    rot += Math.PI / 2;
  }
  if (a * zoom < 12 || b * zoom < 5) return null;
  if (a / Math.max(b, 1e-6) > 9) return null;

  const cos = Math.cos(rot);
  const sin = Math.sin(rot);
  let sumErr = 0;
  let maxErr = 0;
  const angles = [];
  for (const p of samples) {
    const dx = p.x - mx;
    const dy = p.y - my;
    const u = dx * cos + dy * sin;
    const v = -dx * sin + dy * cos;
    const rho = Math.hypot(u / a, v / b);
    const err = Math.abs(rho - 1);
    sumErr += err;
    if (err > maxErr) maxErr = err;
    angles.push(Math.atan2(v / b, u / a));
  }
  const meanErr = sumErr / samples.length;

  const sorted = angles.slice().sort((x, y) => x - y);
  let maxGap = 0;
  for (let i = 0; i < sorted.length; i++) {
    const next = i === sorted.length - 1 ? sorted[0] + Math.PI * 2 : sorted[i + 1];
    const gap = next - sorted[i];
    if (gap > maxGap) maxGap = gap;
  }
  if (maxGap > 76 * DEG) return null;
  if (meanErr > 0.115 || maxErr > 0.33) return null;

  const count = 144;
  const out = [];
  for (let i = 0; i < count; i++) {
    const t = (Math.PI * 2 * i) / count;
    const u = Math.cos(t) * a;
    const v = Math.sin(t) * b;
    out.push({
      x: mx + u * cos - v * sin,
      y: my + u * sin + v * cos
    });
  }
  return { points: out, cx: mx, cy: my, a, b, rot };
}

/* ------------------------------------------------------------------ */
/* Main recognizer                                                     */
/* ------------------------------------------------------------------ */

function openPolyline(points, unit, zoom, diagPx) {
  if (points.length < 3) return null;
  const eps = Math.max(2.2 * unit, 0.02 * (diagPx / zoom));
  let vertices = rdp(points, eps);
  if (vertices.length < 3 || vertices.length > 8) return null;
  // Drop nearly collinear intermediate vertices.
  let changed = true;
  let guard = 0;
  while (changed && vertices.length > 2 && guard < 12) {
    changed = false;
    guard += 1;
    for (let i = 1; i < vertices.length - 1; i++) {
      const inVec = subtract(vertices[i], vertices[i - 1]);
      const outVec = subtract(vertices[i + 1], vertices[i]);
      if (angleBetween(inVec, outVec) < 13 * DEG) {
        vertices.splice(i, 1);
        changed = true;
        break;
      }
    }
  }
  if (vertices.length < 3) return null;
  const minSide = Math.max(7 * unit, 0.035 * (diagPx / zoom));
  for (let i = 1; i < vertices.length; i++) {
    if (dist(vertices[i - 1], vertices[i]) < minSide) return null;
  }
  // At least one meaningful direction change.
  let sharpest = 0;
  for (let i = 1; i < vertices.length - 1; i++) {
    const turn = angleBetween(subtract(vertices[i], vertices[i - 1]), subtract(vertices[i + 1], vertices[i]));
    if (turn > sharpest) sharpest = turn;
  }
  if (sharpest < 22 * DEG) return null;
  return { kind: 'polyline', points: vertices.map((p) => ({ x: p.x, y: p.y })), closed: false, crisp: true };
}

function closedPolygon(vertices, unit) {
  const count = vertices.length;
  if (count !== 3 && count !== 4) return null;
  const lengths = [];
  for (let i = 0; i < count; i++) lengths.push(dist(vertices[i], vertices[(i + 1) % count]));
  const minSide = Math.max(8 * unit, 0);
  if (lengths.some((len) => len < minSide)) return null;
  const turns = [];
  for (let i = 0; i < count; i++) {
    const prev = vertices[(i - 1 + count) % count];
    const cur = vertices[i];
    const next = vertices[(i + 1) % count];
    turns.push(angleBetween(subtract(cur, prev), subtract(next, cur)));
  }
  if (turns.some((turn) => turn < 16 * DEG || turn > 162 * DEG)) return null;

  if (count === 3) {
    return {
      kind: 'triangle',
      points: vertices.concat([vertices[0]]).map((p) => ({ x: p.x, y: p.y })),
      closed: true,
      crisp: true
    };
  }

  const rightAngle = Math.PI / 2;
  const nearRight = turns.every((turn) => Math.abs(turn - rightAngle) <= 17 * DEG);
  if (nearRight) {
    // Average edge orientation modulo 90 degrees, then fit an oriented box.
    let sin4 = 0;
    let cos4 = 0;
    for (let i = 0; i < count; i++) {
      const edge = subtract(vertices[(i + 1) % count], vertices[i]);
      const theta = Math.atan2(edge.y, edge.x);
      sin4 += Math.sin(4 * theta);
      cos4 += Math.cos(4 * theta);
    }
    const base = Math.atan2(sin4, cos4) / 4;
    const ex = { x: Math.cos(base), y: Math.sin(base) };
    const ey = { x: -Math.sin(base), y: Math.cos(base) };
    let minU = Infinity;
    let maxU = -Infinity;
    let minV = Infinity;
    let maxV = -Infinity;
    // Use the original corners to derive extents; their noise averages out.
    for (const p of vertices) {
      const u = p.x * ex.x + p.y * ex.y;
      const v = p.x * ey.x + p.y * ey.y;
      if (u < minU) minU = u;
      if (u > maxU) maxU = u;
      if (v < minV) minV = v;
      if (v > maxV) maxV = v;
    }
    const uMid = (minU + maxU) / 2;
    const vMid = (minV + maxV) / 2;
    const center = add(scaleVec(ex, uMid), scaleVec(ey, vMid));
    const corner = (u, v) => add(center, add(scaleVec(ex, u - uMid), scaleVec(ey, v - vMid)));
    const corners = [corner(minU, minV), corner(maxU, minV), corner(maxU, maxV), corner(minU, maxV)];
    const width = maxU - minU;
    const height = maxV - minV;
    if (Math.min(width, height) < 6 * unit) return null;
    return {
      kind: 'rectangle',
      rectangle: true,
      points: corners.concat([corners[0]]),
      closed: true,
      crisp: true
    };
  }
  return {
    kind: 'quad',
    points: vertices.concat([vertices[0]]).map((p) => ({ x: p.x, y: p.y })),
    closed: true,
    crisp: true
  };
}

function lineShape(points, zoom, unit) {
  if (points.length < 2) return null;
  const first = points[0];
  const last = points[points.length - 1];
  const chord = dist(first, last);
  if (chord * zoom < 24) return null;
  const len = pathLength(points);
  if (len < 1e-9 || chord / len < 0.84) return null;
  let maxDeviation = 0;
  for (const p of points) {
    const dev = pointSegmentDistance(p, first, last);
    if (dev > maxDeviation) maxDeviation = dev;
  }
  const chordPx = chord * zoom;
  const tolerated = Math.max(4.5 / zoom, 0.035 * chord);
  if (maxDeviation > tolerated) return null;
  return {
    kind: 'line',
    points: [
      { x: first.x, y: first.y },
      { x: last.x, y: last.y }
    ],
    closed: false,
    crisp: true
  };
}

function arcShape(points, zoom, unit) {
  const fit = fitCircle(points);
  if (!fit) return null;
  const rPx = fit.r * zoom;
  if (rPx > 9000 || rPx < 8) return null;
  if (fit.meanErr * zoom > Math.max(1.7, 0.022 * rPx)) return null;
  if (fit.maxErr * zoom > Math.max(5.5, 0.11 * rPx)) return null;
  const sweepInfo = unwrapSweep(points, fit.cx, fit.cy);
  const sweepDeg = Math.abs(sweepInfo.sweep) / DEG;
  if (sweepDeg < 16 || sweepDeg > 348) return null;
  if (sweepInfo.traveled > Math.abs(sweepInfo.sweep) * 1.6) return null;
  const count = clamp(Math.round((sweepDeg / 360) * 160), 10, 180);
  const arc = arcPoints(fit.cx, fit.cy, fit.r, sweepInfo.start, sweepInfo.sweep, count);
  return { kind: 'arc', points: arc, closed: false, crisp: true };
}

/**
 * @param {number[]} rawPoints flat [x,y,pressure,...] world coordinates
 * @param {{zoom?: number, minSizePx?: number}} options
 * @returns {{kind: string, points: {x:number,y:number}[], closed: boolean, crisp: boolean}|null}
 */
export function recognizeShape(rawPoints, options = {}) {
  const zoom = Number.isFinite(options.zoom) && options.zoom > 0 ? options.zoom : 1;
  const unit = 1 / zoom;
  const minSizePx = Number.isFinite(options.minSizePx) ? options.minSizePx : 38;
  if (!Array.isArray(rawPoints) || rawPoints.length < 6) return null;
  const extracted = [];
  for (let i = 0; i + 2 < rawPoints.length; i += 3) {
    const x = rawPoints[i];
    const y = rawPoints[i + 1];
    if (Number.isFinite(x) && Number.isFinite(y)) extracted.push({ x, y });
  }
  if (extracted.length < 2) return null;
  let points = dedupe(extracted, 0.35 * unit);
  if (points.length < 2) return null;
  const box = boundsOf(points);
  const length = pathLength(points);
  if (box.diag * zoom < minSizePx || length * zoom < minSizePx) return null;

  const gap = dist(points[0], points[points.length - 1]);
  const closedTol = Math.max(14 * unit, 0.16 * box.diag);
  const isClosed = gap <= closedTol;

  if (isClosed) {
    const epsClosed = Math.max(3 * unit, 0.028 * box.diag);
    const simple = simplifyClosed(points, epsClosed, unit);
    if (simple.length === 3 || simple.length === 4) {
      const poly = closedPolygon(simple, unit);
      if (poly) return poly;
    }
    const ellipse = fitEllipse(points, zoom, unit);
    if (ellipse) {
      return { kind: 'ellipse', points: ellipse.points, closed: true, crisp: true };
    }
    return null;
  }

  const line = lineShape(points, zoom, unit);
  if (line) return line;

  const arc = arcShape(points, zoom, unit);
  if (arc) return arc;

  return openPolyline(points, unit, zoom, box.diag * zoom);
}

/** Geometry helper for the UI: where should a snapped shape pivot? */
export function shapePivot(shape) {
  if (!shape || !shape.points || !shape.points.length) return { x: 0, y: 0 };
  if (shape.closed) {
    let pts = shape.points;
    if (pts.length > 1) {
      const first = pts[0];
      const last = pts[pts.length - 1];
      if (Math.hypot(first.x - last.x, first.y - last.y) < 1e-6) pts = pts.slice(0, -1);
    }
    let sx = 0;
    let sy = 0;
    for (const p of pts) {
      sx += p.x;
      sy += p.y;
    }
    return { x: sx / pts.length, y: sy / pts.length };
  }
  const first = shape.points[0];
  return { x: first.x, y: first.y };
}

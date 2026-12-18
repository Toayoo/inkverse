import test from 'node:test';
import assert from 'node:assert/strict';
import { recognizeShape, shapePivot } from '../src/shapes.js';

function rng(seed = 1) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function toFlat(points) {
  const out = [];
  for (const p of points) out.push(p.x, p.y, 0.6);
  return out;
}

function noisyLine(a, b, count = 30, seed = 1) {
  const random = rng(seed);
  const pts = [];
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const len = Math.hypot(dx, dy);
  const nx = -dy / len;
  const ny = dx / len;
  for (let i = 0; i < count; i++) {
    const t = i / (count - 1);
    const n = (random() - 0.5) * 3;
    pts.push({ x: a[0] + dx * t + nx * n, y: a[1] + dy * t + ny * n });
  }
  return pts;
}

function noisyPolyline(vertices, seed = 2, perEdge = 12) {
  const random = rng(seed);
  const pts = [];
  for (let i = 0; i < vertices.length - 1; i++) {
    const a = vertices[i];
    const b = vertices[i + 1];
    for (let k = i === 0 ? 0 : 1; k <= perEdge; k++) {
      const t = k / perEdge;
      const jitter = k === perEdge ? 0 : (random() - 0.5) * 2.4;
      pts.push({ x: a[0] + (b[0] - a[0]) * t + jitter, y: a[1] + (b[1] - a[1]) * t + jitter });
    }
  }
  return pts;
}

function ellipsePoints({ cx, cy, a, b, rot = 0, from = 0, to = Math.PI * 2, count = 80, jitter = 2, seed = 3 }) {
  const random = rng(seed);
  const pts = [];
  const cos = Math.cos(rot);
  const sin = Math.sin(rot);
  for (let i = 0; i < count; i++) {
    const t = from + ((to - from) * i) / (count - 1);
    const rx = a * Math.cos(t) + (random() - 0.5) * jitter;
    const ry = b * Math.sin(t) + (random() - 0.5) * jitter;
    pts.push({ x: cx + rx * cos - ry * sin, y: cy + rx * sin + ry * cos });
  }
  return pts;
}

test('recognizes a wobbled straight line', () => {
  const shape = recognizeShape(toFlat(noisyLine([0, 0], [260, 40])), { zoom: 1 });
  assert.ok(shape);
  assert.equal(shape.kind, 'line');
  assert.ok(shape.points.length === 2);
  assert.ok(Math.abs(shape.points[1].x - 260) < 1 && Math.abs(shape.points[1].y - 40) < 1);
});

test('recognizes a circle/ellipse', () => {
  const circle = recognizeShape(toFlat(ellipsePoints({ cx: 0, cy: 0, a: 110, b: 110 })), { zoom: 1 });
  assert.ok(circle);
  assert.equal(circle.kind, 'ellipse');
  assert.equal(circle.closed, true);
  const ellipse = recognizeShape(toFlat(ellipsePoints({ cx: 30, cy: -10, a: 160, b: 80, rot: 0.35 })), { zoom: 1 });
  assert.ok(ellipse);
  assert.equal(ellipse.kind, 'ellipse');
  assert.ok(ellipse.points.length > 60);
});

test('recognizes a triangle and a rectangle as closed crisp shapes', () => {
  const triVerts = [[0, 0], [220, 15], [100, 170], [0, 0]];
  const triPts = noisyPolyline(triVerts, 7, 14);
  const tri = recognizeShape(toFlat(triPts), { zoom: 1 });
  assert.ok(tri, 'triangle should be recognized');
  assert.equal(tri.kind, 'triangle');
  assert.equal(tri.points.length, 4);
  assert.equal(tri.crisp, true);

  const rot = 18 * Math.PI / 180;
  const c = Math.cos(rot);
  const s = Math.sin(rot);
  const rawRect = [[0, 0], [260, 0], [260, 150], [0, 150], [0, 0]].map(([x, y]) => [x * c - y * s, x * s + y * c]);
  const rect = recognizeShape(toFlat(noisyPolyline(rawRect, 11, 10)), { zoom: 1 });
  assert.ok(rect, 'rectangle should be recognized');
  assert.equal(rect.kind, 'rectangle');
  assert.equal(rect.points.length, 5);
  assert.equal(rect.closed, true);
  const side0 = Math.hypot(rect.points[1].x - rect.points[0].x, rect.points[1].y - rect.points[0].y);
  const side1 = Math.hypot(rect.points[2].x - rect.points[1].x, rect.points[2].y - rect.points[1].y);
  assert.ok(Math.abs(side0 - 260) < 18, `width was ${side0}`);
  assert.ok(Math.abs(side1 - 150) < 18, `height was ${side1}`);
  assert.ok(Math.abs((rect.points[1].x - rect.points[0].x) * (rect.points[2].x - rect.points[1].x) + (rect.points[1].y - rect.points[0].y) * (rect.points[2].y - rect.points[1].y)) < 250, 'rectangle edges are perpendicular');
});

test('recognizes an open arc and a polyline arrow', () => {
  const arc = recognizeShape(toFlat(ellipsePoints({ cx: 0, cy: 0, a: 120, b: 120, from: 0.2, to: 2.5, count: 50, jitter: 1.5 })), { zoom: 1 });
  assert.ok(arc, 'arc should be recognized');
  assert.equal(arc.kind, 'arc');
  assert.ok(arc.points.length > 20);

  const arrow = noisyPolyline([[0, 0], [220, 10], [175, 50], [225, 12], [165, -30]], 13, 10);
  const poly = recognizeShape(toFlat(arrow), { zoom: 1 });
  assert.ok(poly, 'polyline arrow should be recognized');
  assert.equal(poly.kind, 'polyline');
  assert.ok(poly.points.length >= 4);
});

test('a wide arc stays an arc rather than closing into an ellipse', () => {
  const pts = ellipsePoints({ cx: 0, cy: 0, a: 140, b: 140, from: -0.5, to: 4.0, count: 70, jitter: 1.2 });
  const shape = recognizeShape(toFlat(pts), { zoom: 1 });
  assert.ok(shape);
  assert.equal(shape.kind, 'arc');
  assert.equal(shape.closed, false);
});

test('scribbles and tiny marks are left alone', () => {
  const random = rng(99);
  const scribble = [];
  for (let i = 0; i < 120; i++) {
    scribble.push({ x: i * 2 + random() * 8, y: Math.sin(i * 0.55) * 70 + Math.cos(i * 0.17) * 40 });
  }
  assert.equal(recognizeShape(toFlat(scribble), { zoom: 1 }), null);
  const tiny = noisyLine([0, 0], [14, 4], 8);
  assert.equal(recognizeShape(toFlat(tiny), { zoom: 1 }), null);
});

test('recognition respects zoom for thresholds', () => {
  const pts = noisyLine([0, 0], [20, 0], 12);
  assert.equal(recognizeShape(toFlat(pts), { zoom: 1 }), null);
  const shape = recognizeShape(toFlat(pts), { zoom: 3 });
  assert.ok(shape);
  assert.equal(shape.kind, 'line');
});

test('shapePivot centres closed forms and anchors open forms at the start', () => {
  const line = recognizeShape(toFlat(noisyLine([10, 20], [110, 20])), { zoom: 1 });
  assert.ok(Math.abs(shapePivot(line).x - 10) < 0.01);
  assert.ok(Math.abs(shapePivot(line).y - 20) < 2);
  const rect = recognizeShape(toFlat(noisyPolyline([[0, 0], [200, 0], [200, 100], [0, 100], [0, 0]], 15, 10)), { zoom: 1 });
  const pivot = shapePivot(rect);
  assert.ok(Math.abs(pivot.x - 100) < 10);
  assert.ok(Math.abs(pivot.y - 50) < 10);
});

function roundedRectPoints({ cx = 0, cy = 0, w = 260, h = 170, radius = 26, rotation = 0, count = 96, jitter = 2.2, seed = 21 }) {
  const random = rng(25);
  const r = Math.min(radius, w / 2 - 1, h / 2 - 1);
  const pts = [];
  const straightA = w - 2 * r;
  const straightB = h - 2 * r;
  const lengths = [straightA, Math.PI * r / 2, straightB, Math.PI * r / 2, straightA, Math.PI * r / 2, straightB, Math.PI * r / 2];
  const total = lengths.reduce((a, b) => a + b, 0);
  const corner = (cx0, cy0, a0) => {
    const out = [];
    for (let i = 0; i < 8; i++) {
      const a = a0 + (Math.PI / 2) * i / 7;
      out.push([cx0 + Math.cos(a) * r, cy0 + Math.sin(a) * r]);
    }
    return out;
  };
  // Build contour clockwise starting at top-left arc end.
  const contour = [];
  const push = (x, y) => contour.push([x, y]);
  push(-w / 2 + r, -h / 2);
  push(w / 2 - r, -h / 2);
  contour.push(...corner(w / 2 - r, -h / 2 + r, -Math.PI / 2));
  push(w / 2, h / 2 - r);
  contour.push(...corner(w / 2 - r, h / 2 - r, 0));
  push(-w / 2 + r, h / 2);
  contour.push(...corner(-w / 2 + r, h / 2 - r, Math.PI / 2));
  push(-w / 2, -h / 2 + r);
  contour.push(...corner(-w / 2 + r, -h / 2 + r, Math.PI));
  contour.push(contour[0]);
  const cos = Math.cos(rotation);
  const sin = Math.sin(rotation);
  for (let i = 0; i < count; i++) {
    const t = i / (count - 1);
    const f = t * (contour.length - 1);
    const idx = Math.min(contour.length - 2, Math.floor(f));
    const local = f - idx;
    const a = contour[idx];
    const b = contour[idx + 1];
    let x = a[0] + (b[0] - a[0]) * local;
    let y = a[1] + (b[1] - a[1]) * local;
    x += (random() - 0.5) * 2 * jitter;
    y += (random() - 0.5) * 2 * jitter;
    pts.push({ x: cx + x * cos - y * sin, y: cy + x * sin + y * cos });
  }
  return pts;
}

test('wobbly rounded rectangles stay rectangles instead of becoming ellipses', () => {
  for (const [w, h, radius, seed] of [[280, 170, 20, 1], [210, 190, 34, 2], [330, 150, 26, 3]]) {
    const pts = roundedRectPoints({ w, h, radius, rotation: 12 * Math.PI / 180, jitter: 2.6, seed });
    const shape = recognizeShape(toFlat(pts), { zoom: 1 });
    assert.ok(shape, `rounded rectangle ${w}x${h} should be recognized`);
    assert.equal(shape.kind, 'rectangle', `rounded rectangle ${w}x${h} was ${shape.kind}`);
    assert.equal(shape.points.length, 5);
  }
});

test('noisy rectangles with a small closing gap are not mistaken for ellipses', () => {
  const raw = [[0, 0], [250, 0], [250, 170], [0, 170], [0, 0]];
  const noisy = noisyPolyline(raw, 31, 12).map((p, i) => ({ x: p.x + Math.sin(i * 1.7) * 3.2, y: p.y + Math.cos(i * 1.9) * 3.2 }));
  const withGap = noisy.slice(0, -4);
  const shape = recognizeShape(toFlat(withGap), { zoom: 1 });
  assert.ok(shape, 'noisy rectangle with an open final edge should be recognized');
  assert.equal(shape.kind, 'rectangle');
  assert.equal(shape.closed, true);
});

test('a wavy rest does not get forced into a jagged polyline', () => {
  const pts = [];
  for (let i = 0; i <= 120; i++) {
    const t = i / 120;
    pts.push({ x: -180 + 360 * t, y: Math.sin(t * Math.PI * 5) * 42 });
  }
  const shape = recognizeShape(toFlat(pts), { zoom: 1 });
  assert.ok(!shape || shape.kind !== 'polyline');
});

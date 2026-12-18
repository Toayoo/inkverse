import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildStrokeGeometry,
  clampZoom,
  fitCameraToBounds,
  intersectRect,
  MAX_ZOOM,
  MIN_ZOOM,
  panByScreen,
  screenToWorld,
  subtractRect,
  strokePointBounds,
  viewWorldRect,
  worldToScreen,
  zoomAroundScreen
} from '../src/geometry.js';
import { strokeRadius, widthFactor } from '../src/brushes.js';

test('pressure changes pen width, but not highlighter width', () => {
  assert.ok(widthFactor('pen', 1) > widthFactor('pen', 0.2));
  assert.equal(widthFactor('highlighter', 0.1), 1);
  assert.equal(widthFactor('highlighter', 0.9), 1);
  assert.ok(strokeRadius('pen', 10, 1) > strokeRadius('pen', 10, 0.1));
  assert.equal(strokeRadius('highlighter', 30, 0.2), 15);
  assert.equal(widthFactor('pen', 9), 1);
  assert.equal(widthFactor('pen', -1), 0.32);
});

test('a single point becomes a round dot', () => {
  const geometry = buildStrokeGeometry([12, -8, 0.8], { tool: 'pen', size: 10, smoothing: 0.3 });
  assert.equal(geometry.kind, 'dot');
  assert.equal(geometry.x, 12);
  assert.equal(geometry.y, -8);
  assert.ok(geometry.r > 3);
  assert.ok(geometry.bounds[0] < 12 && geometry.bounds[2] > 12);
});

test('a two-point stroke builds a finite rounded polygon', () => {
  const geometry = buildStrokeGeometry([0, 0, 1, 100, 0, 1], { tool: 'pen', size: 10 });
  assert.equal(geometry.kind, 'poly');
  assert.ok(geometry.coords.length % 2 === 0);
  assert.ok(geometry.coords.length > 20);
  assert.ok(geometry.coords.every((value) => Number.isFinite(value)));
  assert.ok(geometry.bounds[0] <= -5);
  assert.ok(geometry.bounds[2] >= 105);
  assert.ok(geometry.maxRadius <= 5.001);
});

test('heavier pressure makes a larger outline', () => {
  const points = [0, 0, 0.1, 50, 0, 0.1, 100, 0, 0.1];
  const light = buildStrokeGeometry(points, { tool: 'pen', size: 12 });
  const heavy = buildStrokeGeometry([0, 0, 1, 50, 0, 1, 100, 0, 1], { tool: 'pen', size: 12 });
  assert.ok(heavy.maxRadius > light.maxRadius);
  const lightHeight = light.bounds[3] - light.bounds[1];
  const heavyHeight = heavy.bounds[3] - heavy.bounds[1];
  assert.ok(heavyHeight > lightHeight);
});

test('invalid points are ignored and empty input returns null', () => {
  assert.equal(buildStrokeGeometry([], { tool: 'pen', size: 4 }), null);
  assert.equal(buildStrokeGeometry([NaN, 2, 0.5], { tool: 'pen', size: 4 }), null);
  const geometry = buildStrokeGeometry([0, 0, 0.5, Infinity, 1, 1, 20, 0, 0.5], { tool: 'pen', size: 4 });
  assert.ok(geometry);
  assert.ok(geometry.bounds.every((value) => Number.isFinite(value)));
});

test('raw stroke bounds include the brush radius', () => {
  const bounds = strokePointBounds({ points: [0, 0, 0.5, 10, 20, 0.5], size: 8 });
  assert.ok(bounds[0] < 0 && bounds[1] < 0);
  assert.ok(bounds[2] > 10 && bounds[3] > 20);
  assert.equal(strokePointBounds({ points: [], size: 8 }), null);
});

test('camera transforms round-trip and keep the anchor while zooming', () => {
  const camera = { x: 10, y: -5, zoom: 2 };
  const width = 800;
  const height = 600;
  const world = screenToWorld(camera, 200, 300, width, height);
  const screen = worldToScreen(camera, world.x, world.y, width, height);
  assert.ok(Math.abs(screen.x - 200) < 1e-9);
  assert.ok(Math.abs(screen.y - 300) < 1e-9);
  const zoomed = zoomAroundScreen(camera, 200, 300, 4, width, height);
  const after = screenToWorld(zoomed, 200, 300, width, height);
  assert.ok(Math.abs(after.x - world.x) < 1e-9);
  assert.ok(Math.abs(after.y - world.y) < 1e-9);
  assert.equal(zoomed.zoom, 4);
});

test('panning and zoom clamping behave as expected', () => {
  const camera = { x: 0, y: 0, zoom: 2 };
  const moved = panByScreen(camera, 20, 40);
  assert.equal(moved.x, -10);
  assert.equal(moved.y, -20);
  assert.equal(clampZoom(0), MIN_ZOOM);
  assert.equal(clampZoom(100), MAX_ZOOM);
});

test('fitCameraToBounds centres content and respects padding and maxZoom', () => {
  const cam = fitCameraToBounds([-100, -50, 100, 50], 1000, 800, 64, 10);
  assert.equal(cam.x, 0);
  assert.equal(cam.y, 0);
  assert.ok(Math.abs(cam.zoom - Math.min(872 / 200, 672 / 100)) < 1e-9);
  const capped = fitCameraToBounds([-100, -50, 100, 50], 1000, 800, 64, 1.25);
  assert.equal(capped.zoom, 1.25);
  assert.deepEqual(fitCameraToBounds(null, 1000, 800), { x: 0, y: 0, zoom: 1 });
});

test('view rectangles and uncovered strips cover the new viewport', () => {
  const cam = { x: 100, y: 50, zoom: 2 };
  assert.deepEqual(viewWorldRect(cam, 400, 200), [0, 0, 200, 100]);
  assert.deepEqual(intersectRect([0, 0, 10, 10], [5, 5, 20, 20]), [5, 5, 10, 10]);
  assert.equal(intersectRect([0, 0, 10, 10], [20, 20, 30, 30]), null);
  const strips = subtractRect([0, 0, 100, 100], [20, 20, 80, 80]);
  assert.equal(strips.length, 4);
  const area = strips.reduce((sum, r) => sum + (r[2] - r[0]) * (r[3] - r[1]), 0);
  assert.equal(area, 100 * 100 - 60 * 60);
  assert.deepEqual(subtractRect([0, 0, 10, 10], [0, 0, 10, 10]), []);
  assert.deepEqual(subtractRect([0, 0, 10, 10], null), [[0, 0, 10, 10]]);
});

test('crisp shapes use hole-free circle and hull unions', () => {
  const geometry = buildStrokeGeometry(
    [20, 20, 0.7, 120, 20, 0.7, 120, 90, 0.7, 20, 90, 0.7, 20, 20, 0.7],
    { tool: 'pen', size: 8, crisp: true }
  );
  assert.equal(geometry.kind, 'union');
  assert.equal(geometry.circles.length, 5);
  assert.ok(geometry.quads.length >= 4);
  for (const quad of geometry.quads) {
    // Every quad must be consistently wound (positive area in screen coords).
    const area = (quad[0] * quad[3] - quad[2] * quad[1]) + (quad[2] * quad[5] - quad[4] * quad[3]) + (quad[4] * quad[7] - quad[6] * quad[5]) + (quad[6] * quad[1] - quad[0] * quad[7]);
    assert.ok(area > 0);
  }
  assert.ok(geometry.bounds[0] <= 16 && geometry.bounds[2] >= 124);
});

test('smooth freehand geometry includes same-winding join circles; flat tips omit end circles', () => {
  const round = buildStrokeGeometry([0, 0, 0.8, 80, 0, 0.8], { tool: 'pen', size: 10 });
  assert.equal(round.kind, 'poly');
  assert.ok(round.circles.length > 5);
  assert.equal(typeof round.clockwise, 'boolean');
  const flat = buildStrokeGeometry([0, 0, 0.8, 80, 0, 0.8], {
    tool: 'pen',
    size: 10,
    brush: { tip: 'flat', minWidth: 0.32, maxWidth: 1, pressureCurve: 0.85, grain: 0, taperStart: 0, taperEnd: 0, blend: 'source-over' }
  });
  assert.equal(flat.circles.length, round.circles.length - 2);
});

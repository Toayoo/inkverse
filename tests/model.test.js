import test from 'node:test';
import assert from 'node:assert/strict';
import {
  contentBounds,
  countStrokes,
  createLayer,
  createNotebook,
  duplicateNotebook,
  getActiveLayer,
  imageBounds,
  nextLayerName,
  normalizeBackground,
  normalizeCamera,
  normalizeFill,
  normalizeImage,
  normalizeLayer,
  normalizeNotebook,
  normalizeStroke,
  notebookTitle
} from '../src/model.js';

function sampleStroke(overrides = {}) {
  return {
    id: 'stroke-1',
    tool: 'pen',
    color: '#23262D',
    size: 5,
    opacity: 1,
    smoothing: 0.35,
    points: [0, 0, 0.5, 20, 10, 0.8, 40, 0, 0.4],
    ...overrides
  };
}

test('a new notebook has one layer, defaults and an infinite-camera origin', () => {
  const notebook = createNotebook();
  assert.equal(notebook.layers.length, 1);
  assert.equal(notebook.activeLayerId, notebook.layers[0].id);
  assert.equal(notebook.background.style, 'dots');
  assert.equal(notebook.background.color, '#F7F4EC');
  assert.deepEqual(notebook.camera, { x: 0, y: 0, zoom: 1 });
  assert.equal(countStrokes(notebook), 0);
  assert.equal(getActiveLayer(notebook), notebook.layers[0]);
});

test('stroke normalization filters invalid points and clamps brush values', () => {
  const stroke = normalizeStroke({
    tool: 'marker',
    color: '#2f7fea',
    size: 999,
    opacity: 0,
    smoothing: 9,
    points: [0, 0, 2, NaN, 2, 0.5, 10, 10, -3, 20, 20, 0.25]
  });
  assert.equal(stroke.tool, 'marker');
  assert.equal(stroke.color, '#2F7FEA');
  assert.equal(stroke.size, 400);
  assert.equal(stroke.opacity, 0.02);
  assert.equal(stroke.smoothing, 1);
  assert.deepEqual(stroke.points, [0, 0, 1, 10, 10, 0, 20, 20, 0.25]);
  assert.equal(normalizeStroke({ tool: 'pen', points: [] }), null);
  assert.equal(normalizeStroke({ tool: 'unknown', points: [0, 0, 0.5] }).tool, 'pen');
});

test('background, camera and layer normalization repair bad input', () => {
  assert.deepEqual(normalizeBackground({ style: 'nope', color: 'red', ink: '#abc', spacing: 9999 }), {
    style: 'dots',
    color: '#F7F4EC',
    ink: '#D8D1C2',
    spacing: 160
  });
  assert.deepEqual(normalizeCamera({ x: '1', y: NaN, zoom: 100 }), { x: 0, y: 0, zoom: 8 });
  const layer = normalizeLayer({ name: '   ', visible: false, opacity: 3, strokes: [sampleStroke(), { bad: true }] }, 2);
  assert.equal(layer.name, '图层 3');
  assert.equal(layer.visible, false);
  assert.equal(layer.opacity, 1);
  assert.equal(layer.strokes.length, 1);
});

test('notebook normalization keeps the active layer valid and upper-cases colours', () => {
  const notebook = normalizeNotebook({
    id: 'note-1',
    title: '   ',
    background: { style: 'grid', color: '#ffffff', ink: '#123abc', spacing: 40 },
    layers: [
      { id: 'a', name: '底层', strokes: [sampleStroke()] },
      { id: 'b', name: '', opacity: 0.5, strokes: [] }
    ],
    activeLayerId: 'missing',
    camera: { x: 3, y: 4, zoom: 2 },
    preview: 'data:image/jpeg;base64,abc'
  });
  assert.equal(notebook.id, 'note-1');
  assert.equal(notebook.title, '未命名笔记');
  assert.equal(notebook.activeLayerId, 'b');
  assert.equal(notebook.background.color, '#FFFFFF');
  assert.equal(notebook.background.ink, '#123ABC');
  assert.equal(notebook.schemaVersion, 3);
  assert.deepEqual(notebook.camera, { x: 3, y: 4, zoom: 2 });
  assert.equal(notebook.preview, 'data:image/jpeg;base64,abc');
  const imported = normalizeNotebook({ id: 'note-1', layers: [] }, { newId: true });
  assert.notEqual(imported.id, 'note-1');
  assert.equal(imported.layers.length, 1);
});

test('duplication makes independent layer, stroke and notebook ids', () => {
  const original = createNotebook('生物笔记');
  original.layers[0].strokes.push(sampleStroke());
  const copy = duplicateNotebook(original);
  assert.notEqual(copy.id, original.id);
  assert.equal(copy.title, '生物笔记 副本');
  assert.notEqual(copy.layers[0].id, original.layers[0].id);
  assert.notEqual(copy.layers[0].strokes[0].id, original.layers[0].strokes[0].id);
  assert.deepEqual(copy.layers[0].strokes[0].points, original.layers[0].strokes[0].points);
  assert.notEqual(copy.layers[0].strokes[0].points, original.layers[0].strokes[0].points);
  assert.notEqual(copy.activeLayerId, original.activeLayerId);
  copy.layers[0].strokes[0].points[0] = 999;
  assert.equal(original.layers[0].strokes[0].points[0], 0);
});

test('content bounds include visible layers only and nextLayerName avoids collisions', () => {
  const notebook = createNotebook();
  notebook.layers[0].strokes.push(sampleStroke());
  const hidden = createLayer('隐藏层');
  hidden.visible = false;
  hidden.strokes.push(sampleStroke({ points: [1000, 1000, 0.5] }));
  notebook.layers.push(hidden);
  const bounds = contentBounds(notebook);
  assert.ok(bounds[2] < 1000);
  assert.equal(contentBounds(notebook, { visibleOnly: false })[2] > 1000, true);
  const names = createNotebook();
  names.layers = [createLayer('图层 1'), createLayer('图层 2'), createLayer('图层 4')];
  assert.equal(nextLayerName(names), '图层 5');
  assert.equal(notebookTitle({ title: '  ' }), '未命名笔记');
});

test('stroke brush snapshots and crisp flags survive normalization', () => {
  const stroke = normalizeStroke({
    tool: 'custom_grain',
    crisp: true,
    brush: { minWidth: 0.2, pressureCurve: 2, grain: 0.8, tip: 'flat', taperStart: 0.4, taperEnd: 0.3, blend: 'multiply' },
    points: [0, 0, 0.5, 10, 10, 0.7]
  });
  assert.equal(stroke.tool, 'custom_grain');
  assert.equal(stroke.crisp, true);
  assert.equal(stroke.brush.grain, 0.8);
  assert.equal(stroke.brush.tip, 'flat');
  assert.equal(stroke.brush.blend, 'multiply');
  assert.equal(stroke.brush.erase, false);
  const old = normalizeStroke({ tool: 'pen', points: [0, 0, 0.5] });
  assert.equal(old.brush, undefined);
  assert.equal(old.crisp, undefined);
});

test('fill patches normalize and join content bounds and duplication', () => {
  const fill = normalizeFill({ id: 'fill-1', x: 100, y: 200, width: 40, height: 30, data: 'data:image/png;base64,AAAA' });
  assert.equal(fill.id, 'fill-1');
  assert.equal(normalizeFill({ x: 0, y: 0, width: 1, height: 1, data: 'not-an-image' }), null);
  assert.equal(normalizeFill({ x: 0, y: 0, width: 0, height: 1, data: 'data:image/png;base64,AAAA' }), null);
  const note = createNotebook('带填充');
  note.layers[0].fills.push(fill);
  note.layers[0].strokes.push(sampleStroke());
  const bounds = contentBounds(note);
  assert.ok(bounds[2] >= 140 && bounds[3] >= 230);
  const layer = normalizeLayer({ fills: [fill, { bad: true }] }, 0);
  assert.equal(layer.fills.length, 1);
  const copy = duplicateNotebook(note);
  assert.equal(copy.layers[0].fills.length, 1);
  assert.notEqual(copy.layers[0].fills[0].id, fill.id);
  assert.equal(copy.layers[0].fills[0].data, fill.data);
});

test('inserted images normalize, expand content bounds, and duplicate safely', () => {
  const image = normalizeImage({ id: 'img-1', x: -20, y: 40, width: 320, height: 180, data: 'data:image/png;base64,AAAA' });
  assert.ok(image);
  assert.equal(image.id, 'img-1');
  assert.equal(normalizeImage({ x: 0, y: 0, width: 10, height: 10, data: 'not-an-image' }), null);
  assert.equal(normalizeImage({ x: 0, y: 0, width: 0, height: 10, data: 'data:image/png;base64,AAAA' }), null);
  const note = createNotebook('带图片');
  note.layers[0].images.push(image);
  const bounds = contentBounds(note);
  assert.deepEqual(bounds, [-20, 40, 300, 220]);
  const layer = normalizeLayer({ images: [image, { bad: true }] }, 0);
  assert.equal(layer.images.length, 1);
  const copy = duplicateNotebook(note);
  assert.equal(copy.layers[0].images.length, 1);
  assert.notEqual(copy.layers[0].images[0].id, image.id);
  assert.equal(copy.layers[0].images[0].data, image.data);
});

test('image rotation normalizes and rotates its content bounds', () => {
  const image = normalizeImage({ x: -50, y: -25, width: 100, height: 50, rotation: Math.PI / 2, data: 'data:image/png;base64,AAAA' });
  assert.ok(Math.abs(image.rotation - Math.PI / 2) < 1e-9);
  const bounds = imageBounds(image);
  for (let i = 0; i < 4; i++) assert.ok(Math.abs(bounds[i] - [-25, -50, 25, 50][i]) < 1e-9);
  const fullTurn = normalizeImage({ x: 0, y: 0, width: 10, height: 10, rotation: Math.PI * 2, data: 'data:image/png;base64,AAAA' });
  assert.ok(Math.abs(fullTurn.rotation) < 1e-9);
});

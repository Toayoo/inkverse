import test from 'node:test';
import assert from 'node:assert/strict';
import { TOOL_ORDER, defaultToolSettings, TOOLS } from '../src/brushes.js';
import {
  customBrushSpec,
  createDefaultSettings,
  hexToHsv,
  hexToRgb,
  hsvToHex,
  hsvToRgb,
  isHexColor,
  normalizeSettings,
  rgbToHex,
  rgbToHsv
} from '../src/settings.js';

test('default settings contain a preset for every tool', () => {
  const settings = createDefaultSettings();
  assert.deepEqual(Object.keys(settings.tools), TOOL_ORDER);
  for (const id of TOOL_ORDER) {
    assert.equal(settings.tools[id].size, TOOLS[id].defaultSize);
    assert.equal(settings.tools[id].opacity, TOOLS[id].defaultOpacity);
    assert.equal(settings.tools[id].smoothing, TOOLS[id].defaultSmoothing);
  }
  assert.equal(settings.activeTool, 'pen');
  assert.equal(settings.fingerDraw, false);
  assert.equal(settings.pressure, true);
  assert.equal(settings.pressureStrength, 1.8);
  assert.equal(settings.simulatePressure, true);
  assert.equal(settings.speedSensitivity, 0.8);
  assert.equal(settings.selectionShape, 'rect');
  assert.equal(settings.shapeRecognition, true);
  assert.equal(settings.shapeHoldMs, 460);
  assert.equal(settings.fillReferenceAll, false);
  assert.deepEqual(settings.customBrushes, []);
  assert.equal(defaultToolSettings().eraser.size, 26);
  assert.equal(defaultToolSettings().objectEraser.size, 26);
});

test('settings normalization clamps sliders, repairs colours and de-duplicates recents', () => {
  const settings = normalizeSettings({
    activeTool: 'crayon',
    color: '#abc',
    tools: {
      pen: { size: 999, opacity: 0, smoothing: 2 },
      marker: { size: 'x', opacity: 0.5 }
    },
    recentColors: ['#fff000', '#ABC123', 'bad', '#abc123', '#fff000'],
    fingerDraw: 'yes',
    pressure: false,
    seenHint: 1
  });
  assert.equal(settings.activeTool, 'pen');
  assert.equal(settings.color, '#23262D');
  assert.equal(settings.tools.pen.size, 120);
  assert.equal(settings.tools.pen.opacity, 0.02);
  assert.equal(settings.tools.pen.smoothing, 1);
  assert.equal(settings.tools.marker.opacity, 0.5);
  assert.equal(settings.tools.marker.size, TOOLS.marker.defaultSize);
  assert.deepEqual(settings.recentColors, ['#FFF000', '#ABC123']);
  assert.equal(settings.fingerDraw, false);
  assert.equal(settings.pressure, false);
  assert.equal(settings.seenHint, false);
  assert.ok(isHexColor('#AABBCC'));
  assert.equal(isHexColor('#abc'), false);
  assert.equal(isHexColor('red'), false);
  assert.equal(normalizeSettings(null).activeTool, 'pen');
});

test('HSV and RGB colour helpers round-trip', () => {
  assert.deepEqual(rgbToHex(255, 128, 0), '#FF8000');
  assert.deepEqual(rgbToHsv(255, 0, 0), { h: 0, s: 1, v: 1 });
  assert.deepEqual(rgbToHsv(0, 255, 0), { h: 120, s: 1, v: 1 });
  assert.deepEqual(rgbToHsv(0, 0, 255), { h: 240, s: 1, v: 1 });
  assert.equal(hsvToHex(0, 1, 1), '#FF0000');
  assert.equal(hsvToHex(120, 1, 1), '#00FF00');
  assert.equal(hsvToHex(240, 1, 1), '#0000FF');
  assert.equal(hsvToHex(360, 1, 1), '#FF0000');
  const rgb = hsvToRgb(200, 0.5, 0.75);
  assert.ok(rgb.r >= 0 && rgb.r <= 255 && rgb.g >= 0 && rgb.g <= 255 && rgb.b >= 0 && rgb.b <= 255);
  for (const hex of ['#23262D', '#F7F4EC', '#FF7A45', '#12A594', '#8E4EC6', '#FFFFFF', '#000000', '#808080']) {
    const hsv = hexToHsv(hex);
    assert.equal(hsvToHex(hsv.h, hsv.s, hsv.v), hex);
    assert.equal(rgbToHex(hexToRgb(hex).r, hexToRgb(hex).g, hexToRgb(hex).b), hex);
  }
});

test('custom brushes normalize, stay editable and keep their instance settings', () => {
  const settings = normalizeSettings({
    activeTool: 'custom_grain',
    customBrushes: [
      {
        id: 'custom_grain',
        name: '  颗粒铅笔  ',
        grain: 9,
        minWidth: -2,
        pressureCurve: 99,
        tip: 'triangle',
        blend: 'screen',
        taperStart: 0.5,
        defaultSize: 20,
        defaultOpacity: 2,
        defaultSmoothing: 0.4
      },
      { id: 'custom_grain', name: '重复 id' }
    ],
    tools: { custom_grain: { size: 33, opacity: 0.5, smoothing: 0.2 } },
    shapeHoldMs: 9999,
    shapeRecognition: false,
    fillReferenceAll: true
  });
  assert.equal(settings.customBrushes.length, 2);
  assert.equal(settings.customBrushes[0].id, 'custom_grain');
  assert.notEqual(settings.customBrushes[1].id, settings.customBrushes[0].id);
  assert.equal(settings.activeTool, 'custom_grain');
  const brush = settings.customBrushes[0];
  assert.equal(brush.name, '颗粒铅笔');
  assert.equal(brush.grain, 1);
  assert.equal(brush.minWidth, 0.05);
  assert.equal(brush.pressureCurve, 4);
  assert.equal(brush.tip, 'round');
  assert.equal(brush.blend, 'source-over');
  assert.equal(brush.taperStart, 0.5);
  assert.equal(brush.defaultOpacity, 1);
  assert.deepEqual(settings.tools.custom_grain, { size: 33, opacity: 0.5, smoothing: 0.2 });
  assert.equal(settings.shapeHoldMs, 900);
  assert.equal(settings.shapeRecognition, false);
  assert.equal(settings.fillReferenceAll, true);
  const spec = customBrushSpec(brush);
  assert.equal(spec.erase, false);
  assert.equal(spec.grain, 1);
  assert.equal(spec.tip, 'round');
  assert.equal(spec.blend, 'source-over');
});

test('a deleted custom brush falls back to a built-in without crashing', () => {
  const settings = normalizeSettings({ activeTool: 'custom_missing', customBrushes: [] });
  assert.equal(settings.activeTool, 'pen');
  assert.equal(Object.keys(settings.tools).includes('custom_missing'), false);
});

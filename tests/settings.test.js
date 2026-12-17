import test from 'node:test';
import assert from 'node:assert/strict';
import { TOOL_ORDER, defaultToolSettings, TOOLS } from '../src/brushes.js';
import {
  createDefaultSettings,
  isHexColor,
  normalizeSettings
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
  assert.equal(defaultToolSettings().eraser.size, 26);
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

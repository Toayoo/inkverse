import { TOOL_ORDER, TOOLS, clampBrushSettings, defaultToolSettings } from './brushes.js';

export const DEFAULT_COLOR = '#23262D';

export const PALETTE = [
  '#23262D',
  '#5F6B7A',
  '#A4ADB8',
  '#FFFFFF',
  '#D93A3F',
  '#F0641A',
  '#F5A623',
  '#2F9E62',
  '#12A594',
  '#2F7FEA',
  '#4455D8',
  '#8E4EC6',
  '#D6409F',
  '#8D6E63'
];

export const PAPER_STYLES = [
  { id: 'plain', name: '空白' },
  { id: 'dots', name: '点阵' },
  { id: 'grid', name: '方格' },
  { id: 'lines', name: '横线' }
];

export function isHexColor(value) {
  return typeof value === 'string' && /^#[0-9a-fA-F]{6}$/.test(value);
}

export function hexToRgb(hex) {
  const safe = isHexColor(hex) ? hex : DEFAULT_COLOR;
  return {
    r: parseInt(safe.slice(1, 3), 16),
    g: parseInt(safe.slice(3, 5), 16),
    b: parseInt(safe.slice(5, 7), 16)
  };
}

export function createDefaultSettings() {
  return {
    activeTool: 'pen',
    color: DEFAULT_COLOR,
    recentColors: [DEFAULT_COLOR],
    tools: defaultToolSettings(),
    fingerDraw: false,
    pressure: true,
    seenHint: false
  };
}

export function normalizeSettings(raw) {
  const base = createDefaultSettings();
  const src = raw && typeof raw === 'object' ? raw : {};
  const tools = {};
  for (const id of TOOL_ORDER) {
    tools[id] = clampBrushSettings(id, src.tools && src.tools[id]);
  }
  const recent = [];
  if (Array.isArray(src.recentColors)) {
    for (const color of src.recentColors) {
      if (isHexColor(color) && !recent.includes(color.toUpperCase())) {
        recent.push(color.toUpperCase());
      }
    }
  }
  if (!recent.length) recent.push(DEFAULT_COLOR);
  return {
    activeTool: TOOL_ORDER.includes(src.activeTool) ? src.activeTool : base.activeTool,
    color: isHexColor(src.color) ? src.color.toUpperCase() : base.color,
    recentColors: recent.slice(0, 12),
    tools,
    fingerDraw: src.fingerDraw === true,
    pressure: src.pressure !== false,
    seenHint: src.seenHint === true
  };
}

export function describeTool(id) {
  return TOOLS[id] || TOOLS.pen;
}

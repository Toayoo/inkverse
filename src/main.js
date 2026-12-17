import { TOOL_ORDER, toolOf } from './brushes.js';
import { Capacitor } from '@capacitor/core';
import { Directory, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import {
  clamp,
  clampZoom,
  fitCameraToBounds,
  makeId,
  screenToWorld,
  zoomAroundScreen
} from './geometry.js';
import {
  contentBounds,
  countStrokes,
  createLayer,
  createNotebook,
  duplicateNotebook,
  getActiveLayer,
  getLayer,
  nextLayerName,
  normalizeCamera,
  normalizeNotebook,
  notebookTitle
} from './model.js';
import {
  SceneRenderer,
  drawBrushPreview,
  renderNotebookToCanvas
} from './renderer.js';
import {
  PAPER_STYLES,
  PALETTE,
  createDefaultSettings,
  isHexColor,
  normalizeSettings
} from './settings.js';
import { Store } from './store.js';

/* ------------------------------------------------------------------ */
/* Elements                                                            */
/* ------------------------------------------------------------------ */

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));

const dom = {
  stage: $('#stage'),
  canvas: $('#canvas'),
  noteTitle: $('#noteTitle'),
  saveState: $('#saveState'),
  saveLabel: $('#saveLabel'),
  btnLibrary: $('#btnLibrary'),
  btnUndo: $('#btnUndo'),
  btnRedo: $('#btnRedo'),
  btnExport: $('#btnExport'),
  btnMobilePanel: $('#btnMobilePanel'),
  toolButtons: $$('[data-tool]'),
  colorBtn: $('#colorBtn'),
  colorSwatch: $('#colorSwatch'),
  zoomOut: $('#zoomOut'),
  zoomIn: $('#zoomIn'),
  zoomLabel: $('#zoomLabel'),
  zoomFit: $('#zoomFit'),
  inspector: $('#inspector'),
  closeInspector: $('#btnCloseInspector'),
  tabButtons: $$('[data-tab]'),
  tabPanels: $$('[data-panel]'),
  brushToolIcon: $('#brushToolIcon'),
  brushToolName: $('#brushToolName'),
  brushToolDesc: $('#brushToolDesc'),
  brushPreview: $('#brushPreview'),
  brushSize: $('#brushSize'),
  brushSizeValue: $('#brushSizeValue'),
  brushOpacity: $('#brushOpacity'),
  brushOpacityValue: $('#brushOpacityValue'),
  brushSmoothing: $('#brushSmoothing'),
  brushSmoothingValue: $('#brushSmoothingValue'),
  brushPressureTip: $('#brushPressureTip'),
  colorPicker: $('#colorPicker'),
  bigSwatch: $('#bigSwatch'),
  colorHex: $('#colorHex'),
  palette: $('#palette'),
  recentColors: $('#recentColors'),
  layerOpacity: $('#layerOpacity'),
  layerOpacityValue: $('#layerOpacityValue'),
  layerList: $('#layerList'),
  btnAddLayer: $('#btnAddLayer'),
  btnDupLayer: $('#btnDupLayer'),
  btnLayerUp: $('#btnLayerUp'),
  btnLayerDown: $('#btnLayerDown'),
  btnDeleteLayer: $('#btnDeleteLayer'),
  paperOptions: $('#paperOptions'),
  paperColor: $('#paperColor'),
  gridColor: $('#gridColor'),
  gridColorField: $('#gridColorField'),
  paperSpacing: $('#paperSpacing'),
  spacingValue: $('#spacingValue'),
  spacingField: $('#spacingField'),
  switchFingerDraw: $('#switchFingerDraw'),
  switchPressure: $('#switchPressure'),
  btnClearAll: $('#btnClearAll'),
  hintCard: $('#hintCard'),
  dismissHint: $('#dismissHint'),
  closeHint: $('#closeHint'),
  toast: $('#toast'),
  cursorRing: $('#cursorRing'),
  libraryOverlay: $('#libraryOverlay'),
  libraryGrid: $('#libraryGrid'),
  libraryEmpty: $('#libraryEmpty'),
  librarySubtitle: $('#librarySubtitle'),
  btnNewNote: $('#btnNewNote'),
  btnImportNote: $('#btnImportNote'),
  btnCloseLibrary: $('#btnCloseLibrary'),
  exportOverlay: $('#exportOverlay'),
  exportViewPng: $('#exportViewPng'),
  exportAllPng: $('#exportAllPng'),
  exportBackup: $('#exportBackup'),
  closeExport: $('#closeExport'),
  modalOverlay: $('#modalOverlay'),
  modalTitle: $('#modalTitle'),
  modalMessage: $('#modalMessage'),
  modalInput: $('#modalInput'),
  modalCancel: $('#modalCancel'),
  modalConfirm: $('#modalConfirm'),
  importFile: $('#importFile')
};

/* ------------------------------------------------------------------ */
/* State                                                               */
/* ------------------------------------------------------------------ */

const store = new Store();
const renderer = new SceneRenderer(dom.canvas);
const notebooks = new Map();
const history = { undo: [], redo: [], limit: 80 };
const activePointers = new Map();

let note = null;
let camera = { x: 0, y: 0, zoom: 1 };
let settings = createDefaultSettings();
let mode = 'idle';
let draw = null;
let nav = null;
let activePenId = null;
let activeTab = 'brush';
let spaceDown = false;
let displayDirty = true;
let frameId = null;
let cameraAnim = null;
let wheelEndTimer = 0;
let cursorState = { x: 0, y: 0 };
let hintVisible = false;
let persistenceOk = true;
let saveDirty = false;
let saveTimer = null;
let settingsSaveTimer = null;
let saveChain = Promise.resolve();
let saveErrorShown = false;
let modalResolver = null;
let modalState = null;
let switching = false;
let exporting = false;
let resizeRaf = 0;
let stageRect = { left: 0, top: 0, width: 1, height: 1 };

/* ------------------------------------------------------------------ */
/* Small helpers                                                       */
/* ------------------------------------------------------------------ */

function refreshStageRect() {
  const rect = dom.stage.getBoundingClientRect();
  stageRect = { left: rect.left, top: rect.top, width: rect.width, height: rect.height };
  return stageRect;
}

function localPointFromEvent(event) {
  return { x: event.clientX - stageRect.left, y: event.clientY - stageRect.top };
}

function isTextInput(target) {
  if (!(target instanceof Element)) return false;
  if (target.isContentEditable) return true;
  return ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName);
}

function isInteractiveTarget(target) {
  if (!(target instanceof Element)) return false;
  return !!target.closest('button, a, input, textarea, select, [contenteditable], [role="button"], [role="switch"]');
}

function blurActiveElement() {
  const active = document.activeElement;
  if (active instanceof HTMLElement && active !== document.body) {
    active.blur();
  }
}

function formatDate(timestamp) {
  const date = new Date(Number.isFinite(timestamp) ? timestamp : Date.now());
  const now = new Date();
  const pad = (value) => String(value).padStart(2, '0');
  const sameDay =
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate();
  if (sameDay) return `今天 ${pad(date.getHours())}:${pad(date.getMinutes())}`;
  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  if (
    date.getFullYear() === yesterday.getFullYear() &&
    date.getMonth() === yesterday.getMonth() &&
    date.getDate() === yesterday.getDate()
  ) {
    return `昨天 ${pad(date.getHours())}:${pad(date.getMinutes())}`;
  }
  if (date.getFullYear() === now.getFullYear()) {
    return `${date.getMonth() + 1}月${date.getDate()}日`;
  }
  return `${date.getFullYear()}年${date.getMonth() + 1}月${date.getDate()}日`;
}

function timestampForFile(date = new Date()) {
  const pad = (value) => String(value).padStart(2, '0');
  return `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}-${pad(date.getHours())}${pad(date.getMinutes())}`;
}

function sanitizeFileName(name) {
  const cleaned = String(name || '')
    .replace(/[\\/:*?"<>|]/g, '_')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned.slice(0, 48) || 'inkverse';
}

function paintToBlob(canvas, type = 'image/png', quality = undefined) {
  return new Promise((resolve, reject) => {
    try {
      canvas.toBlob((blob) => {
        if (blob) resolve(blob);
        else reject(new Error('无法生成图片'));
      }, type, quality);
    } catch (error) {
      reject(error);
    }
  });
}

function updateToolRail() {
  for (const button of dom.toolButtons) {
    button.classList.toggle('active', button.dataset.tool === settings.activeTool);
  }
  dom.colorSwatch.style.background = settings.color;
}

function updateHistoryButtons() {
  dom.btnUndo.disabled = history.undo.length === 0;
  dom.btnRedo.disabled = history.redo.length === 0;
  dom.btnUndo.title = history.undo.length ? `撤销 ${history.undo[history.undo.length - 1].label || '上一步'} (⌘Z)` : '撤销 (⌘Z)';
  dom.btnRedo.title = history.redo.length ? `重做 ${history.redo[history.redo.length - 1].label || '上一步'} (⇧⌘Z)` : '重做 (⇧⌘Z)';
}

/* ------------------------------------------------------------------ */
/* Persistence                                                         */
/* ------------------------------------------------------------------ */

const SAVE_LABELS = {
  saved: '已保存',
  saving: '保存中…',
  error: '保存失败',
  offline: '仅本次会话'
};

function updateSaveState(kind) {
  dom.saveState.className = `save-state ${kind}`;
  dom.saveLabel.textContent = SAVE_LABELS[kind] || kind;
}

function scheduleSave(delay = 520, options = {}) {
  if (!note) return;
  if (!persistenceOk) {
    updateSaveState('offline');
    return;
  }
  saveDirty = true;
  if (!options.silent) updateSaveState('saving');
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    flushSave();
  }, delay);
}

function flushSave() {
  if (!persistenceOk) {
    updateSaveState('offline');
    return Promise.resolve();
  }
  if (!note) return Promise.resolve();
  clearTimeout(saveTimer);
  saveTimer = null;
  saveDirty = false;
  const snapshot = note;
  saveChain = saveChain.then(async () => {
    try {
      await store.putNotebook(snapshot);
      saveErrorShown = false;
      if (!saveDirty) updateSaveState('saved');
    } catch (error) {
      console.error('保存笔记失败', error);
      updateSaveState('error');
      if (!saveErrorShown) {
        saveErrorShown = true;
        toast('本地保存失败，请尽快在「导出」中备份笔记');
      }
    }
  });
  return saveChain;
}

function scheduleSettingsSave() {
  if (!persistenceOk) return;
  clearTimeout(settingsSaveTimer);
  settingsSaveTimer = setTimeout(() => {
    saveSettingsNow();
  }, 380);
}

async function saveSettingsNow() {
  clearTimeout(settingsSaveTimer);
  settingsSaveTimer = null;
  if (!persistenceOk) return;
  try {
    await store.setMeta('settings', settings);
  } catch (error) {
    console.warn('保存设置失败', error);
  }
}

async function saveActiveId() {
  if (!persistenceOk) return;
  try {
    await store.setMeta('activeId', note ? note.id : null);
  } catch (error) {
    console.warn('保存当前笔记失败', error);
  }
}

function flushAll() {
  flushSave();
  saveSettingsNow();
  saveActiveId();
}

/* ------------------------------------------------------------------ */
/* Rendering                                                           */
/* ------------------------------------------------------------------ */

function cancelFrame() {
  if (frameId !== null) {
    cancelAnimationFrame(frameId);
    frameId = null;
  }
}

function requestFrame() {
  if (frameId === null) frameId = requestAnimationFrame(processFrame);
}

function renderFull() {
  if (!note) return;
  renderer.render(note, camera);
  displayDirty = false;
  updateZoomLabel();
}

function processFrame() {
  frameId = null;
  if (!note || cameraAnim) return;
  if (mode === 'draw' && draw) {
    renderLiveFrame(draw);
    return;
  }
  if (mode === 'nav' && nav) {
    renderer.drawSnapshot(camera, nav.snapshotCamera, note.background.color);
    updateZoomLabel();
    return;
  }
  if (displayDirty) renderFull();
}

function markDisplayDirty() {
  if (cameraAnim) stopCameraAnim(true);
  displayDirty = true;
  if (mode === 'idle') requestFrame();
}

function ensureDisplay() {
  if (cameraAnim) stopCameraAnim(true);
  if (mode !== 'idle') return;
  cancelFrame();
  if (displayDirty) renderFull();
}

function renderLiveFrame(d) {
  if (!note || !d) return;
  const layer = getLayer(note, d.layerId);
  const canBackdrop =
    d.useBackdrop &&
    layer &&
    layer.visible &&
    layer.opacity >= 0.999 &&
    !toolOf(d.stroke.tool).erase;
  if (canBackdrop) {
    const ok = renderer.renderLiveOverBackdrop(camera, d.stroke);
    if (ok) return;
  }
  renderer.render(note, camera, { layerId: d.layerId, stroke: d.stroke });
  displayDirty = false;
}

function updateZoomLabel() {
  const percent = camera.zoom * 100;
  dom.zoomLabel.textContent = percent >= 99.5 ? `${Math.round(percent)}%` : `${percent < 10 ? percent.toFixed(1) : Math.round(percent)}%`;
}

function stopCameraAnim(applyTarget = false) {
  if (!cameraAnim) return;
  const anim = cameraAnim;
  cancelAnimationFrame(anim.raf);
  cameraAnim = null;
  if (applyTarget && note) {
    camera = { ...anim.to };
    renderer.render(note, camera);
    displayDirty = false;
    updateZoomLabel();
    note.camera = { ...camera };
    scheduleSave(700, { silent: true });
  }
}

function animateCameraTo(target, duration = 240) {
  if (!note || mode !== 'idle') return;
  if (cameraAnim) stopCameraAnim(true);
  ensureDisplay();
  const to = {
    x: Number.isFinite(target.x) ? target.x : camera.x,
    y: Number.isFinite(target.y) ? target.y : camera.y,
    zoom: clampZoom(target.zoom)
  };
  if (
    Math.abs(to.x - camera.x) < 1e-4 &&
    Math.abs(to.y - camera.y) < 1e-4 &&
    Math.abs(to.zoom - camera.zoom) < 1e-5
  ) {
    return;
  }
  renderer.captureSnapshot();
  const from = { ...camera };
  const snapCamera = { ...camera };
  const anim = {
    from,
    to,
    snapCamera,
    start: performance.now(),
    duration,
    raf: 0
  };
  cameraAnim = anim;
  const tick = (now) => {
    if (cameraAnim !== anim) return;
    const t = Math.min(1, (now - anim.start) / anim.duration);
    const ease = 1 - Math.pow(1 - t, 3);
    camera = {
      x: from.x + (to.x - from.x) * ease,
      y: from.y + (to.y - from.y) * ease,
      zoom: from.zoom * Math.pow(to.zoom / from.zoom, ease)
    };
    renderer.drawSnapshot(camera, snapCamera, note.background.color);
    updateZoomLabel();
    if (t < 1) {
      anim.raf = requestAnimationFrame(tick);
    } else {
      camera = { ...to };
      cameraAnim = null;
      renderFull();
      note.camera = { ...camera };
      scheduleSave(700, { silent: true });
    }
  };
  anim.raf = requestAnimationFrame(tick);
}

/* ------------------------------------------------------------------ */
/* History                                                             */
/* ------------------------------------------------------------------ */

function pushHistory(entry) {
  history.undo.push(entry);
  if (history.undo.length > history.limit) history.undo.shift();
  history.redo.length = 0;
  updateHistoryButtons();
}

function afterHistoryChange() {
  if (!note) return;
  note.updatedAt = Date.now();
  if (cameraAnim) stopCameraAnim(true);
  cancelFrame();
  displayDirty = true;
  renderFull();
  updateHistoryButtons();
  updateLayerUI();
  scheduleSave();
}

function undoAction() {
  if (mode !== 'idle' || !note) return;
  if (cameraAnim) stopCameraAnim(true);
  const entry = history.undo.pop();
  if (!entry) return;
  entry.undo();
  history.redo.push(entry);
  afterHistoryChange();
}

function redoAction() {
  if (mode !== 'idle' || !note) return;
  if (cameraAnim) stopCameraAnim(true);
  const entry = history.redo.pop();
  if (!entry) return;
  entry.redo();
  history.undo.push(entry);
  afterHistoryChange();
}

/* ------------------------------------------------------------------ */
/* Toast, cursor, hint, modal                                          */
/* ------------------------------------------------------------------ */

let toastTimer = 0;

function toast(message, duration = 2300) {
  dom.toast.textContent = message;
  dom.toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    dom.toast.classList.remove('show');
  }, duration);
}

function hideCursorRing() {
  dom.cursorRing.classList.remove('show');
}

function updateCursorRing(event) {
  if (!note || mode !== 'idle' || event.pointerType === 'touch') {
    hideCursorRing();
    return;
  }
  const point = localPointFromEvent(event);
  if (
    point.x < 0 ||
    point.y < 0 ||
    point.x > stageRect.width ||
    point.y > stageRect.height
  ) {
    hideCursorRing();
    return;
  }
  cursorState = point;
  const toolSettings = settings.tools[settings.activeTool];
  const diameter = clamp(toolSettings.size * camera.zoom, 8, 220);
  dom.cursorRing.style.left = `${point.x}px`;
  dom.cursorRing.style.top = `${point.y}px`;
  dom.cursorRing.style.width = `${diameter}px`;
  dom.cursorRing.style.height = `${diameter}px`;
  dom.cursorRing.classList.add('show');
}

function showHint() {
  if (settings.seenHint) return;
  dom.hintCard.classList.remove('hidden');
  hintVisible = true;
}

function hideHint() {
  if (!hintVisible) return;
  dom.hintCard.classList.add('hidden');
  hintVisible = false;
  if (!settings.seenHint) {
    settings.seenHint = true;
    scheduleSettingsSave();
  }
}

function openModal(options) {
  return new Promise((resolve) => {
    modalResolver = resolve;
    modalState = {
      hasInput: !!options.input,
      cancelValue: options.input ? null : false
    };
    dom.modalTitle.textContent = options.title || '';
    dom.modalMessage.textContent = options.message || '';
    dom.modalMessage.classList.toggle('hidden', !options.message);
    dom.modalInput.classList.toggle('hidden', !options.input);
    if (options.input) {
      dom.modalInput.value = options.value || '';
      dom.modalInput.placeholder = options.placeholder || '';
    }
    dom.modalCancel.textContent = options.cancelText || '取消';
    dom.modalConfirm.textContent = options.confirmText || '确定';
    dom.modalConfirm.className = options.danger ? 'btn danger' : 'btn primary';
    dom.modalCancel.classList.toggle('hidden', options.hideCancel === true);
    dom.modalOverlay.classList.remove('hidden');
    requestAnimationFrame(() => {
      if (options.input) {
        dom.modalInput.focus();
        dom.modalInput.select();
      } else {
        dom.modalConfirm.focus();
      }
    });
  });
}

function closeModal(result) {
  if (!modalResolver) return;
  const resolve = modalResolver;
  modalResolver = null;
  modalState = null;
  blurActiveElement();
  dom.modalOverlay.classList.add('hidden');
  resolve(result);
}

function confirmDialog(options) {
  return openModal({ ...options, input: false }).then((value) => value === true);
}

function promptDialog(options) {
  return openModal({ ...options, input: true }).then((value) => (typeof value === 'string' ? value : null));
}

/* ------------------------------------------------------------------ */
/* Brush UI                                                            */
/* ------------------------------------------------------------------ */

function activeToolSettings() {
  return settings.tools[settings.activeTool];
}

function drawPreview() {
  const toolSettings = activeToolSettings();
  drawBrushPreview(dom.brushPreview, {
    tool: settings.activeTool,
    size: toolSettings.size,
    opacity: toolSettings.opacity,
    smoothing: toolSettings.smoothing,
    color: settings.color,
    pressure: settings.pressure
  });
}

function updateBrushPressureTip() {
  dom.brushPressureTip.textContent = settings.pressure
    ? '压感已开启：力度会改变笔迹粗细，可在「设置」中关闭。'
    : '压感已关闭：新笔迹使用固定粗细，可在「设置」中重新开启。';
}

function updateBrushUI() {
  if (!note) return;
  const spec = toolOf(settings.activeTool);
  const toolSettings = activeToolSettings();
  dom.brushToolIcon.setAttribute('href', `#${spec.icon}`);
  dom.brushToolName.textContent = spec.name;
  dom.brushToolDesc.textContent = spec.description;
  dom.brushSize.value = String(toolSettings.size);
  dom.brushSizeValue.textContent = String(toolSettings.size);
  dom.brushOpacity.value = String(Math.round(toolSettings.opacity * 100));
  dom.brushOpacityValue.textContent = `${Math.round(toolSettings.opacity * 100)}%`;
  dom.brushSmoothing.value = String(Math.round(toolSettings.smoothing * 100));
  dom.brushSmoothingValue.textContent = `${Math.round(toolSettings.smoothing * 100)}%`;
  updateBrushPressureTip();
  drawPreview();
}

function selectTool(toolId) {
  if (!TOOL_ORDER.includes(toolId) || mode !== 'idle') return;
  if (settings.activeTool !== toolId) {
    settings.activeTool = toolId;
    scheduleSettingsSave();
  }
  updateToolRail();
  updateBrushUI();
}

/* ------------------------------------------------------------------ */
/* Color UI                                                            */
/* ------------------------------------------------------------------ */

function addRecentColor(hex) {
  const upper = hex.toUpperCase();
  const next = [upper, ...settings.recentColors.filter((color) => color !== upper)].slice(0, 12);
  settings.recentColors = next;
}

function buildPalette() {
  dom.palette.replaceChildren();
  for (const color of PALETTE) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'swatch';
    button.dataset.color = color.toUpperCase();
    button.style.background = color;
    button.title = color;
    button.setAttribute('aria-label', `颜色 ${color}`);
    button.addEventListener('click', () => {
      applyColor(color, { recent: true });
    });
    dom.palette.append(button);
  }
}

function renderRecentColors() {
  dom.recentColors.replaceChildren();
  if (!settings.recentColors.length) {
    const empty = document.createElement('span');
    empty.className = 'swatch-empty';
    empty.textContent = '还没有最近使用过的颜色';
    dom.recentColors.append(empty);
    return;
  }
  for (const color of settings.recentColors) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'swatch';
    button.dataset.color = color.toUpperCase();
    button.style.background = color;
    button.title = color;
    button.setAttribute('aria-label', `最近使用的颜色 ${color}`);
    button.addEventListener('click', () => {
      applyColor(color, { recent: true });
    });
    dom.recentColors.append(button);
  }
}

function updateColorUI() {
  const current = settings.color.toUpperCase();
  dom.colorSwatch.style.background = current;
  dom.bigSwatch.style.background = current;
  dom.colorHex.textContent = current;
  if (dom.colorPicker.value.toUpperCase() !== current) dom.colorPicker.value = current;
  for (const swatch of $$('.swatch', dom.palette)) {
    swatch.classList.toggle('active', swatch.dataset.color === current);
  }
  renderRecentColors();
  for (const swatch of $$('.swatch', dom.recentColors)) {
    swatch.classList.toggle('active', swatch.dataset.color === current);
  }
}

function applyColor(color, options = {}) {
  if (!isHexColor(color)) return;
  settings.color = color.toUpperCase();
  if (options.recent) addRecentColor(settings.color);
  updateToolRail();
  updateColorUI();
  if (note) drawPreview();
  scheduleSettingsSave();
}

/* ------------------------------------------------------------------ */
/* Layers UI                                                           */
/* ------------------------------------------------------------------ */

function validLayerId(noteRef, preferred) {
  if (noteRef.layers.some((layer) => layer.id === preferred)) return preferred;
  return noteRef.layers[noteRef.layers.length - 1].id;
}

function layerButton(icon, label, handler, className = '') {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = className;
  button.setAttribute('aria-label', label);
  button.title = label;
  button.innerHTML = `<svg class="icon"><use href="#${icon}"></use></svg>`;
  button.addEventListener('click', (event) => {
    event.stopPropagation();
    handler(event);
  });
  return button;
}

function updateLayerUI() {
  if (!note) return;
  const layer = getActiveLayer(note);
  const activeIndex = note.layers.indexOf(layer);
  const opacity = layer ? Math.round(layer.opacity * 100) : 100;
  dom.layerOpacity.value = String(opacity);
  dom.layerOpacityValue.textContent = `${opacity}%`;
  dom.layerOpacity.disabled = !layer;
  dom.btnLayerUp.disabled = !layer || activeIndex >= note.layers.length - 1;
  dom.btnLayerDown.disabled = !layer || activeIndex <= 0;
  dom.btnDeleteLayer.disabled = note.layers.length <= 1;
  dom.btnDupLayer.disabled = !layer;

  dom.layerList.replaceChildren();
  for (let index = note.layers.length - 1; index >= 0; index--) {
    const current = note.layers[index];
    const row = document.createElement('div');
    row.className = `layer-row${current.id === note.activeLayerId ? ' active' : ''}${current.visible ? '' : ' is-hidden'}`;
    row.dataset.layerId = current.id;
    row.addEventListener('click', () => selectLayer(current.id));

    const eye = layerButton(
      current.visible ? 'i-eye' : 'i-eye-off',
      current.visible ? '隐藏图层' : '显示图层',
      () => toggleLayerVisibility(current.id),
      'layer-eye'
    );
    const name = document.createElement('button');
    name.type = 'button';
    name.className = 'layer-name';
    name.textContent = current.name;
    name.title = `${current.name} · ${current.strokes.length} 笔`;
    name.addEventListener('click', (event) => {
      event.stopPropagation();
      selectLayer(current.id);
    });
    const edit = layerButton('i-edit', '重命名图层', () => renameLayer(current.id), 'layer-edit');
    row.append(eye, name, edit);
    dom.layerList.append(row);
  }
}

function selectLayer(id) {
  if (!note || !note.layers.some((layer) => layer.id === id)) return;
  if (note.activeLayerId === id) return;
  note.activeLayerId = id;
  updateLayerUI();
  scheduleSave(450, { silent: true });
}

function afterLayerMutation() {
  if (!note) return;
  note.updatedAt = Date.now();
  updateLayerUI();
  markDisplayDirty();
  scheduleSave();
}

function toggleLayerVisibility(id) {
  if (!note) return;
  const layer = getLayer(note, id);
  if (!layer) return;
  const before = layer.visible;
  layer.visible = !before;
  pushHistory({
    label: before ? '隐藏图层' : '显示图层',
    undo: () => {
      layer.visible = before;
    },
    redo: () => {
      layer.visible = !before;
    }
  });
  afterLayerMutation();
}

function addLayer() {
  if (!note || mode !== 'idle') return;
  const active = getActiveLayer(note);
  const index = active ? note.layers.indexOf(active) + 1 : note.layers.length;
  const previousActive = note.activeLayerId;
  const layer = createLayer(nextLayerName(note));
  note.layers.splice(index, 0, layer);
  note.activeLayerId = layer.id;
  pushHistory({
    label: '新建图层',
    undo: () => {
      const currentIndex = note.layers.indexOf(layer);
      if (currentIndex >= 0) note.layers.splice(currentIndex, 1);
      note.activeLayerId = validLayerId(note, previousActive);
    },
    redo: () => {
      note.layers.splice(Math.min(index, note.layers.length), 0, layer);
      note.activeLayerId = layer.id;
    }
  });
  afterLayerMutation();
}

function duplicateLayer() {
  if (!note || mode !== 'idle') return;
  const source = getActiveLayer(note);
  if (!source) return;
  const index = note.layers.indexOf(source) + 1;
  const previousActive = note.activeLayerId;
  const copy = {
    id: makeId('layer'),
    name: `${source.name} 副本`,
    visible: source.visible,
    opacity: source.opacity,
    strokes: source.strokes.map((stroke) => ({
      ...stroke,
      id: makeId('stroke'),
      points: stroke.points.slice()
    }))
  };
  note.layers.splice(index, 0, copy);
  note.activeLayerId = copy.id;
  pushHistory({
    label: '复制图层',
    undo: () => {
      const currentIndex = note.layers.indexOf(copy);
      if (currentIndex >= 0) note.layers.splice(currentIndex, 1);
      note.activeLayerId = validLayerId(note, previousActive);
    },
    redo: () => {
      note.layers.splice(Math.min(index, note.layers.length), 0, copy);
      note.activeLayerId = copy.id;
    }
  });
  afterLayerMutation();
}

function moveLayer(direction) {
  if (!note || mode !== 'idle') return;
  const layer = getActiveLayer(note);
  if (!layer) return;
  const from = note.layers.indexOf(layer);
  const to = from + direction;
  if (to < 0 || to >= note.layers.length) return;
  const layers = note.layers;
  const swap = (a, b) => {
    if (a < 0 || b < 0 || a >= layers.length || b >= layers.length) return;
    const temp = layers[a];
    layers[a] = layers[b];
    layers[b] = temp;
  };
  swap(from, to);
  pushHistory({
    label: direction > 0 ? '图层上移' : '图层下移',
    undo: () => swap(from, to),
    redo: () => swap(from, to)
  });
  afterLayerMutation();
}

function deleteActiveLayer() {
  if (!note || mode !== 'idle') return;
  if (note.layers.length <= 1) {
    toast('至少保留一个图层');
    return;
  }
  const layer = getActiveLayer(note);
  if (!layer) return;
  const layers = note.layers;
  const index = layers.indexOf(layer);
  const previousActive = note.activeLayerId;
  layers.splice(index, 1);
  const next = layers[Math.min(index, layers.length - 1)];
  note.activeLayerId = next.id;
  const nextId = next.id;
  pushHistory({
    label: `删除图层「${layer.name}」`,
    undo: () => {
      layers.splice(Math.min(index, layers.length), 0, layer);
      note.activeLayerId = previousActive;
    },
    redo: () => {
      const currentIndex = layers.indexOf(layer);
      if (currentIndex >= 0) layers.splice(currentIndex, 1);
      note.activeLayerId = layers.some((item) => item.id === nextId)
        ? nextId
        : layers[Math.min(index, layers.length - 1)].id;
    }
  });
  afterLayerMutation();
  toast(`已删除「${layer.name}」· 可撤销`, 1900);
}

async function renameLayer(id) {
  if (!note) return;
  const layer = getLayer(note, id);
  if (!layer) return;
  const result = await promptDialog({
    title: '重命名图层',
    message: '',
    value: layer.name,
    placeholder: '图层名称',
    confirmText: '保存'
  });
  if (typeof result !== 'string' || !note) return;
  const nextName = result.trim().slice(0, 48);
  if (!nextName || nextName === layer.name) return;
  const previousName = layer.name;
  layer.name = nextName;
  pushHistory({
    label: '重命名图层',
    undo: () => {
      layer.name = previousName;
    },
    redo: () => {
      layer.name = nextName;
    }
  });
  afterLayerMutation();
}

/* ------------------------------------------------------------------ */
/* Paper UI                                                            */
/* ------------------------------------------------------------------ */

function buildPaperOptions() {
  dom.paperOptions.replaceChildren();
  for (const style of PAPER_STYLES) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'paper-option';
    button.dataset.paper = style.id;
    button.innerHTML = `<span class="paper-thumb ${style.id}"></span><span>${style.name}</span>`;
    button.addEventListener('click', () => setPaperStyle(style.id));
    dom.paperOptions.append(button);
  }
}

function updatePaperUI() {
  if (!note) return;
  const background = note.background;
  for (const button of $$('.paper-option', dom.paperOptions)) {
    button.classList.toggle('active', button.dataset.paper === background.style);
  }
  dom.paperColor.value = background.color.toLowerCase();
  dom.gridColor.value = background.ink.toLowerCase();
  dom.paperSpacing.value = String(background.spacing);
  dom.spacingValue.textContent = String(background.spacing);
  const plain = background.style === 'plain';
  dom.gridColorField.classList.toggle('disabled-field', plain);
  dom.gridColor.disabled = plain;
  dom.paperSpacing.disabled = plain;
  dom.spacingField.classList.toggle('disabled-field', plain);
}

function setPaperStyle(style) {
  if (!note || mode !== 'idle') return;
  if (!PAPER_STYLES.some((entry) => entry.id === style)) return;
  if (note.background.style === style) return;
  note.background.style = style;
  note.updatedAt = Date.now();
  updatePaperUI();
  markDisplayDirty();
  scheduleSave();
}

function updatePaperColor(value) {
  if (!note || !isHexColor(value)) return;
  note.background.color = value.toUpperCase();
  note.updatedAt = Date.now();
  markDisplayDirty();
  scheduleSave(380);
}

function updateGridColor(value) {
  if (!note || !isHexColor(value)) return;
  note.background.ink = value.toUpperCase();
  note.updatedAt = Date.now();
  markDisplayDirty();
  scheduleSave(380);
}

function updatePaperSpacing(value) {
  if (!note) return;
  const spacing = clamp(Math.round(Number(value)), 12, 96);
  note.background.spacing = spacing;
  note.updatedAt = Date.now();
  dom.spacingValue.textContent = String(spacing);
  markDisplayDirty();
  scheduleSave(380);
}

/* ------------------------------------------------------------------ */
/* Settings UI                                                         */
/* ------------------------------------------------------------------ */

function updateSettingsUI() {
  dom.switchFingerDraw.setAttribute('aria-checked', settings.fingerDraw ? 'true' : 'false');
  dom.switchPressure.setAttribute('aria-checked', settings.pressure ? 'true' : 'false');
  updateBrushPressureTip();
}

/* ------------------------------------------------------------------ */
/* Inspector                                                           */
/* ------------------------------------------------------------------ */

function refreshInspectorTab() {
  if (activeTab === 'brush') updateBrushUI();
  else if (activeTab === 'color') updateColorUI();
  else if (activeTab === 'layers') updateLayerUI();
  else if (activeTab === 'paper') updatePaperUI();
  else if (activeTab === 'settings') updateSettingsUI();
}

function openInspector(tab = activeTab, options = {}) {
  const allowed = ['brush', 'color', 'layers', 'paper', 'settings'];
  const nextTab = allowed.includes(tab) ? tab : 'brush';
  const isOpen = dom.inspector.classList.contains('open');
  if (options.toggle && isOpen && activeTab === nextTab) {
    closeInspector();
    return;
  }
  activeTab = nextTab;
  dom.inspector.classList.add('open');
  dom.inspector.setAttribute('aria-hidden', 'false');
  for (const button of dom.tabButtons) {
    button.classList.toggle('active', button.dataset.tab === activeTab);
  }
  for (const panel of dom.tabPanels) {
    panel.classList.toggle('active', panel.dataset.panel === activeTab);
  }
  const body = $('.inspector-body', dom.inspector);
  if (body) body.scrollTop = 0;
  refreshInspectorTab();
  hideCursorRing();
  hideHint();
}

function closeInspector() {
  dom.inspector.classList.remove('open');
  dom.inspector.setAttribute('aria-hidden', 'true');
  hideCursorRing();
}

function updateAllNotebookUI() {
  if (!note) return;
  dom.noteTitle.value = note.title || '';
  document.title = `${notebookTitle(note)} · 墨界 Inkverse`;
  updateHistoryButtons();
  updateToolRail();
  updateBrushUI();
  updateColorUI();
  updateLayerUI();
  updatePaperUI();
  updateSettingsUI();
  updateZoomLabel();
  hideCursorRing();
}

/* ------------------------------------------------------------------ */
/* Canvas preview, notebook switching                                  */
/* ------------------------------------------------------------------ */

function capturePreview() {
  if (!note || !renderer.canvas.width) return;
  try {
    const source = renderer.canvas;
    const width = 560;
    const height = Math.max(1, Math.round((source.height / source.width) * width));
    const preview = document.createElement('canvas');
    preview.width = width;
    preview.height = height;
    const context = preview.getContext('2d');
    context.imageSmoothingEnabled = true;
    context.imageSmoothingQuality = 'high';
    context.drawImage(source, 0, 0, width, height);
    note.preview = preview.toDataURL('image/jpeg', 0.74);
  } catch (error) {
    console.warn('生成预览失败', error);
  }
}

function setActiveNotebook(target) {
  if (!target) return;
  if (cameraAnim) stopCameraAnim(true);
  cancelFrame();
  draw = null;
  nav = null;
  activePointers.clear();
  activePenId = null;
  mode = 'idle';
  history.undo.length = 0;
  history.redo.length = 0;
  note = target;
  camera = { ...normalizeCamera(target.camera) };
  updateAllNotebookUI();
  displayDirty = true;
  renderFull();
  updateHistoryButtons();
  saveActiveId();
}

async function switchToNotebook(target, options = {}) {
  if (!target) return;
  if (target === note) {
    if (options.closeLibrary) closeLibraryOverlay();
    return;
  }
  if (switching) return;
  switching = true;
  try {
    if (cameraAnim) stopCameraAnim(true);
    ensureDisplay();
    if (note) {
      note.preview = note.preview || null;
      capturePreview();
    }
    if (persistenceOk) await flushSave();
    setActiveNotebook(target);
    if (options.closeLibrary) closeLibraryOverlay();
  } finally {
    switching = false;
  }
}

function renderLibraryGrid() {
  dom.libraryGrid.replaceChildren();
  const notes = [...notebooks.values()].sort((a, b) => b.updatedAt - a.updatedAt);
  dom.librarySubtitle.textContent = `${notes.length} 篇笔记 · 无限画布`;
  dom.libraryEmpty.classList.toggle('hidden', notes.length > 0);
  for (const item of notes) {
    const title = notebookTitle(item);
    const card = document.createElement('article');
    card.className = `note-card${item.id === note.id ? ' current' : ''}`;

    const preview = document.createElement('button');
    preview.type = 'button';
    preview.className = 'note-preview';
    preview.setAttribute('aria-label', `打开「${title}」`);
    if (item.preview) {
      const image = document.createElement('img');
      image.src = item.preview;
      image.alt = '';
      image.loading = 'lazy';
      preview.append(image);
    } else {
      const placeholder = document.createElement('span');
      placeholder.className = 'placeholder';
      placeholder.innerHTML = '<svg class="icon" aria-hidden="true"><use href="#i-paper"></use></svg><span>空白无限画布</span>';
      preview.append(placeholder);
    }
    if (item.id === note.id) {
      const badge = document.createElement('span');
      badge.className = 'note-current-badge';
      badge.textContent = '当前';
      preview.append(badge);
    }
    preview.addEventListener('click', () => {
      switchToNotebook(item, { closeLibrary: true });
    });

    const body = document.createElement('div');
    body.className = 'note-body';
    const primary = document.createElement('button');
    primary.type = 'button';
    primary.className = 'note-primary';
    const heading = document.createElement('h3');
    heading.textContent = title;
    const meta = document.createElement('p');
    meta.textContent = `${item.layers.length} 个图层 · ${countStrokes(item)} 笔 · ${formatDate(item.updatedAt)}`;
    primary.append(heading, meta);
    primary.addEventListener('click', () => {
      switchToNotebook(item, { closeLibrary: true });
    });

    const actions = document.createElement('div');
    actions.className = 'note-actions';
    const copy = document.createElement('button');
    copy.type = 'button';
    copy.className = 'icon-btn';
    copy.innerHTML = '<svg class="icon"><use href="#i-copy"></use></svg>';
    copy.title = '创建副本';
    copy.setAttribute('aria-label', `复制「${title}」`);
    copy.addEventListener('click', (event) => {
      event.stopPropagation();
      duplicateNote(item.id);
    });
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'icon-btn danger';
    remove.innerHTML = '<svg class="icon"><use href="#i-trash"></use></svg>';
    remove.title = notebooks.size <= 1 ? '至少保留一篇笔记' : '删除笔记';
    remove.setAttribute('aria-label', `删除「${title}」`);
    remove.disabled = notebooks.size <= 1;
    remove.addEventListener('click', (event) => {
      event.stopPropagation();
      deleteNotebook(item.id);
    });
    actions.append(copy, remove);
    body.append(primary, actions);
    card.append(preview, body);
    dom.libraryGrid.append(card);
  }
}

function openLibraryOverlay() {
  if (!note || mode !== 'idle' || switching) return;
  if (cameraAnim) stopCameraAnim(true);
  ensureDisplay();
  capturePreview();
  hideCursorRing();
  hideHint();
  dom.libraryOverlay.classList.remove('hidden');
  renderLibraryGrid();
  if (persistenceOk) {
    flushSave();
  }
}

function closeLibraryOverlay() {
  dom.libraryOverlay.classList.add('hidden');
}

async function createNewNotebook() {
  if (switching) return;
  if (cameraAnim) stopCameraAnim(true);
  ensureDisplay();
  if (note) capturePreview();
  if (persistenceOk) await flushSave();
  const fresh = createNotebook('未命名笔记');
  notebooks.set(fresh.id, fresh);
  if (persistenceOk) {
    try {
      await store.putNotebook(fresh);
    } catch (error) {
      console.error('创建笔记失败', error);
      toast('新笔记暂时只保存在本次会话中');
    }
  }
  setActiveNotebook(fresh);
  closeLibraryOverlay();
  await saveActiveId();
}

async function duplicateNote(id) {
  const source = notebooks.get(id);
  if (!source || switching) return;
  const copy = duplicateNotebook(source);
  notebooks.set(copy.id, copy);
  if (persistenceOk) {
    try {
      await store.putNotebook(copy);
    } catch (error) {
      console.error('复制失败', error);
      toast('复制失败，请重试');
      notebooks.delete(copy.id);
      return;
    }
  }
  renderLibraryGrid();
  toast(`已创建「${copy.title}」`);
}

async function deleteNotebook(id) {
  const target = notebooks.get(id);
  if (!target || switching) return;
  if (notebooks.size <= 1) {
    toast('至少保留一篇笔记');
    return;
  }
  const confirmed = await confirmDialog({
    title: '删除这篇笔记？',
    message: `「${notebookTitle(target)}」将被永久删除，无法撤销。`,
    confirmText: '删除',
    danger: true
  });
  if (!confirmed || !notebooks.has(id)) return;
  const wasCurrent = target === note;
  let replacement = null;
  if (wasCurrent) {
    replacement = [...notebooks.values()]
      .filter((item) => item.id !== id)
      .sort((a, b) => b.updatedAt - a.updatedAt)[0];
  }
  notebooks.delete(id);
  if (wasCurrent && replacement) {
    clearTimeout(saveTimer);
    saveTimer = null;
    saveDirty = false;
    setActiveNotebook(replacement);
  }
  let deleteFailed = false;
  if (persistenceOk) {
    try {
      await saveChain.catch(() => {});
      await store.deleteNotebook(id);
    } catch (error) {
      console.error('删除失败', error);
      deleteFailed = true;
      notebooks.set(id, target);
      toast('删除失败，请重试');
    }
  }
  renderLibraryGrid();
  if (!deleteFailed) {
    toast(`已删除「${notebookTitle(target)}」`);
  }
}

/* ------------------------------------------------------------------ */
/* Export / import                                                     */
/* ------------------------------------------------------------------ */

function openExportOverlay() {
  if (!note || mode !== 'idle') return;
  hideCursorRing();
  dom.exportOverlay.classList.remove('hidden');
}

function closeExportOverlay() {
  dom.exportOverlay.classList.add('hidden');
}

async function deliverBlob(blob, filename, title) {
  if (Capacitor.isNativePlatform()) {
    try {
      const base64 = await blobToBase64(blob);
      const written = await Filesystem.writeFile({
        path: filename,
        data: base64,
        directory: Directory.Cache,
        recursive: true
      });
      await Share.share({
        title: title || filename,
        files: [written.uri],
        dialogTitle: '分享或存储到「文件」'
      });
      return 'shared';
    } catch (error) {
      if (error && /cancel/i.test(String(error.message || ''))) return 'cancelled';
      console.error('原生分享失败', error);
      throw error;
    }
  }
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.rel = 'noopener';
  link.style.display = 'none';
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 15000);
  return 'downloaded';
}

function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const comma = result.indexOf(',');
      resolve(comma >= 0 ? result.slice(comma + 1) : result);
    };
    reader.onerror = () => reject(reader.error || new Error('无法读取文件'));
    reader.readAsDataURL(blob);
  });
}

function reportExportResult(result, label) {
  if (result === 'downloaded') toast(`已导出${label}`);
  else if (result === 'shared') toast(`已打开分享面板`);
}

async function exportCurrentViewPng() {
  if (!note || exporting) return;
  exporting = true;
  closeExportOverlay();
  try {
    ensureDisplay();
    renderFull();
    await new Promise((resolve) => setTimeout(resolve, 30));
    const blob = await paintToBlob(renderer.canvas, 'image/png');
    const filename = `${sanitizeFileName(notebookTitle(note))}-${timestampForFile()}.png`;
    const result = await deliverBlob(blob, filename, '墨界笔记');
    reportExportResult(result, '当前视图 PNG');
  } catch (error) {
    console.error('导出失败', error);
    toast('导出失败，请重试');
  } finally {
    exporting = false;
  }
}

function exportSizeForBounds(bounds) {
  const margin = 72;
  const worldW = Math.max(1, bounds[2] - bounds[0] + margin * 2);
  const worldH = Math.max(1, bounds[3] - bounds[1] + margin * 2);
  let scale = Math.min(2, 4096 / worldW, 4096 / worldH);
  scale = Math.min(scale, Math.sqrt(12_000_000 / (worldW * worldH)));
  scale = Math.max(scale, 0.00001);
  const width = Math.max(1, Math.round(worldW * scale));
  const height = Math.max(1, Math.round(worldH * scale));
  return { scale, width, height };
}

async function exportAllContentPng() {
  if (!note || exporting) return;
  exporting = true;
  closeExportOverlay();
  try {
    const bounds = contentBounds(note, { visibleOnly: true });
    if (!bounds) {
      toast('可见图层上还没有内容');
      return;
    }
    toast('正在生成全部内容…', 1800);
    await new Promise((resolve) => setTimeout(resolve, 50));
    const { scale, width, height } = exportSizeForBounds(bounds);
    const exportCamera = {
      x: (bounds[0] + bounds[2]) / 2,
      y: (bounds[1] + bounds[3]) / 2,
      zoom: scale
    };
    const canvas = renderNotebookToCanvas(note, exportCamera, width, height, 1);
    const blob = await paintToBlob(canvas, 'image/png');
    const filename = `${sanitizeFileName(notebookTitle(note))}-all-${timestampForFile()}.png`;
    const result = await deliverBlob(blob, filename, '墨界笔记');
    reportExportResult(result, '全部内容 PNG');
  } catch (error) {
    console.error('导出全部内容失败', error);
    toast('生成大图失败，请重试');
  } finally {
    exporting = false;
  }
}

async function exportBackupFile() {
  if (!note || exporting) return;
  exporting = true;
  closeExportOverlay();
  try {
    const clean = { ...note, preview: null };
    const payload = {
      format: 'inkverse-notebook',
      version: 1,
      exportedAt: new Date().toISOString(),
      notebook: clean
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const filename = `${sanitizeFileName(notebookTitle(note))}-${timestampForFile()}.inkverse.json`;
    const result = await deliverBlob(blob, filename, '墨界笔记备份');
    reportExportResult(result, '备份文件');
  } catch (error) {
    console.error('导出备份失败', error);
    toast('导出备份失败，请重试');
  } finally {
    exporting = false;
  }
}

async function handleImportFile(file) {
  if (!file) return;
  try {
    const text = await file.text();
    let data;
    try {
      data = JSON.parse(text);
    } catch {
      throw new Error('文件不是有效的 JSON');
    }
    const raw = data && data.format === 'inkverse-notebook'
      ? data.notebook
      : data && data.notebook && typeof data.notebook === 'object'
        ? data.notebook
        : data;
    if (!raw || typeof raw !== 'object' || !Array.isArray(raw.layers)) {
      throw new Error('不是墨界笔记备份');
    }
    const imported = normalizeNotebook(raw, { newId: true });
    imported.title = notebookTitle(imported);
    imported.createdAt = Date.now();
    imported.updatedAt = Date.now();
    notebooks.set(imported.id, imported);
    if (persistenceOk) {
      try {
        await store.putNotebook(imported);
      } catch (error) {
        console.error('导入保存失败', error);
        toast('导入的笔记暂时只保存在本次会话中');
      }
    }
    await switchToNotebook(imported, { closeLibrary: true });
    toast(`已导入「${notebookTitle(imported)}」`);
  } catch (error) {
    console.error('导入失败', error);
    toast('无法导入：请选择墨界导出的笔记备份文件');
  } finally {
    dom.importFile.value = '';
  }
}

/* ------------------------------------------------------------------ */
/* Clearing data                                                       */
/* ------------------------------------------------------------------ */

async function clearAllData() {
  const confirmed = await confirmDialog({
    title: '清除全部数据？',
    message: '所有笔记、图层、笔迹和设置都会被永久删除，无法恢复。\n建议先到「导出」里保存备份。',
    confirmText: '全部清除',
    danger: true
  });
  if (!confirmed || switching) return;
  if (cameraAnim) stopCameraAnim(true);
  cancelFrame();
  draw = null;
  nav = null;
  activePointers.clear();
  activePenId = null;
  mode = 'idle';
  clearTimeout(saveTimer);
  saveTimer = null;
  clearTimeout(settingsSaveTimer);
  settingsSaveTimer = null;
  saveDirty = false;
  if (persistenceOk) {
    try {
      await saveChain.catch(() => {});
      await store.clearAll();
    } catch (error) {
      console.error('清除本地数据失败', error);
      toast('清除本地数据失败');
      return;
    }
  }
  notebooks.clear();
  settings = createDefaultSettings();
  const fresh = createNotebook('我的无限笔记');
  notebooks.set(fresh.id, fresh);
  note = fresh;
  camera = { ...fresh.camera };
  history.undo.length = 0;
  history.redo.length = 0;
  if (persistenceOk) {
    try {
      await store.putNotebook(fresh);
      await store.setMeta('activeId', fresh.id);
      await store.setMeta('settings', settings);
    } catch (error) {
      console.error('写入默认数据失败', error);
    }
  }
  updateAllNotebookUI();
  displayDirty = true;
  renderFull();
  updateHistoryButtons();
  updateSaveState(persistenceOk ? 'saved' : 'offline');
  if (!settings.seenHint) showHint();
  toast('已清除全部数据');
}

/* ------------------------------------------------------------------ */
/* Pointer input                                                       */
/* ------------------------------------------------------------------ */

function pressureForEvent(event) {
  if (event.pointerType === 'pen' && settings.pressure) {
    const raw = Number(event.pressure);
    return clamp(Number.isFinite(raw) && raw > 0 ? raw : 0.3, 0.02, 1);
  }
  return 0.5;
}

function startDrawFromEvent(event) {
  if (!note || mode !== 'idle') return;
  const layer = getActiveLayer(note);
  if (!layer) return;
  if (!layer.visible) {
    toast('当前图层被隐藏了，请在图层面板中显示或切换图层');
    return;
  }
  const tool = settings.activeTool;
  const spec = toolOf(tool);
  const toolSettings = activeToolSettings();
  const point = localPointFromEvent(event);
  const world = screenToWorld(camera, point.x, point.y, renderer.cssW, renderer.cssH);
  const pressure = pressureForEvent(event);
  const stroke = {
    id: makeId('stroke'),
    tool,
    color: settings.color,
    size: toolSettings.size,
    opacity: toolSettings.opacity,
    smoothing: toolSettings.smoothing,
    points: [world.x, world.y, pressure]
  };
  const useBackdrop =
    !spec.erase &&
    layer.opacity >= 0.999 &&
    !layer.strokes.some((item) => toolOf(item.tool).erase);
  draw = {
    pointerId: event.pointerId,
    pointerType: event.pointerType || 'mouse',
    stroke,
    layerId: layer.id,
    useBackdrop,
    lastX: world.x,
    lastY: world.y,
    lastP: pressure,
    lastClientX: point.x,
    lastClientY: point.y
  };
  mode = 'draw';
  renderer.captureBackdrop();
  hideCursorRing();
  hideHint();
  requestFrame();
}

function appendDrawEvent(d, event, pressureOverride = null, minDistance = 0.6) {
  const point = {
    x: event.clientX - stageRect.left,
    y: event.clientY - stageRect.top
  };
  if (!Number.isFinite(point.x) || !Number.isFinite(point.y)) return;
  const distance = Math.hypot(point.x - d.lastClientX, point.y - d.lastClientY);
  if (distance < minDistance) return;
  const world = screenToWorld(camera, point.x, point.y, renderer.cssW, renderer.cssH);
  const rawPressure = pressureOverride === null ? pressureForEvent(event) : pressureOverride;
  const pressure = d.lastP + (rawPressure - d.lastP) * 0.65;
  d.stroke.points.push(world.x, world.y, pressure);
  d.lastX = world.x;
  d.lastY = world.y;
  d.lastP = pressure;
  d.lastClientX = point.x;
  d.lastClientY = point.y;
}

function finishDraw(commit = true, finalEvent = null, options = {}) {
  if (!draw) return;
  const d = draw;
  cancelFrame();
  if (finalEvent) appendDrawEvent(d, finalEvent, d.lastP, 0.25);
  if (commit) {
    renderLiveFrame(d);
    const layer = getLayer(note, d.layerId) || null;
    if (layer) {
      layer.strokes.push(d.stroke);
      note.updatedAt = Date.now();
      pushHistory({
        label: toolOf(d.stroke.tool).name,
        undo: () => {
          const index = layer.strokes.lastIndexOf(d.stroke);
          if (index >= 0) layer.strokes.splice(index, 1);
        },
        redo: () => {
          layer.strokes.push(d.stroke);
        }
      });
      scheduleSave();
    }
    draw = null;
    mode = 'idle';
    if (!options.keepPointer && activePointers.has(d.pointerId)) activePointers.delete(d.pointerId);
    if (d.pointerType === 'pen') activePenId = null;
    updateHistoryButtons();
  } else {
    draw = null;
    mode = 'idle';
    if (!options.keepPointer && activePointers.has(d.pointerId)) activePointers.delete(d.pointerId);
    if (d.pointerType === 'pen') activePenId = null;
    renderFull();
  }
}

function setPanBase() {
  if (!nav) return;
  const pointer = activePointers.values().next().value;
  if (!pointer) return;
  nav.kind = 'pan';
  nav.startCam = { ...camera };
  nav.startZoom = camera.zoom;
  nav.startScreen = { x: pointer.x, y: pointer.y };
}

function setPinchBase() {
  if (!nav) return;
  const pointers = [...activePointers.values()];
  if (pointers.length < 2) {
    setPanBase();
    return;
  }
  const [a, b] = pointers;
  const distance = Math.hypot(a.x - b.x, a.y - b.y);
  if (distance < 5) {
    setPanBase();
    return;
  }
  const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  nav.kind = 'pinch';
  nav.startZoom = camera.zoom;
  nav.startDist = distance;
  nav.anchor = screenToWorld(camera, mid.x, mid.y, renderer.cssW, renderer.cssH);
}

function beginNavigation() {
  if (!note) return;
  if (mode === 'idle') {
    ensureDisplay();
    renderer.captureSnapshot();
    mode = 'nav';
    nav = { kind: 'pan', snapshotCamera: { ...camera } };
  }
  if (!nav) return;
  if (activePointers.size >= 2) setPinchBase();
  else setPanBase();
  hideCursorRing();
  hideHint();
  requestFrame();
}

function updateNavigationCamera() {
  if (!nav) return;
  if (nav.kind === 'pinch') {
    const pointers = [...activePointers.values()];
    if (pointers.length < 2) {
      setPanBase();
      return;
    }
    const [a, b] = pointers;
    const distance = Math.hypot(a.x - b.x, a.y - b.y);
    if (distance < 1 || !Number.isFinite(nav.startDist) || nav.startDist < 1) return;
    const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    const zoom = clampZoom(nav.startZoom * (distance / nav.startDist));
    camera = {
      x: nav.anchor.x - (mid.x - renderer.cssW / 2) / zoom,
      y: nav.anchor.y - (mid.y - renderer.cssH / 2) / zoom,
      zoom
    };
    return;
  }
  if (nav.kind === 'pan') {
    const pointer = activePointers.values().next().value;
    if (!pointer) return;
    camera = {
      x: nav.startCam.x - (pointer.x - nav.startScreen.x) / nav.startZoom,
      y: nav.startCam.y - (pointer.y - nav.startScreen.y) / nav.startZoom,
      zoom: nav.startZoom
    };
  }
}

function finishNavigation(options = {}) {
  if (!nav) return;
  const render = options.render !== false;
  const save = options.save !== false;
  clearTimeout(wheelEndTimer);
  wheelEndTimer = 0;
  cancelFrame();
  nav = null;
  mode = 'idle';
  activePointers.clear();
  if (save && note) {
    note.camera = { ...camera };
    scheduleSave(700, { silent: true });
  }
  if (render) {
    displayDirty = true;
    renderFull();
  }
  updateHistoryButtons();
}

function capturePointer(event) {
  try {
    dom.canvas.setPointerCapture(event.pointerId);
  } catch {
    // Pointer capture is best effort; window-level pointerup still ends strokes.
  }
}

function onCanvasPointerDown(event) {
  if (!note) return;
  if (event.pointerType === 'pen' && mode === 'draw') return;
  if (event.pointerType === 'touch' && activePenId !== null) {
    event.preventDefault();
    return;
  }
  if (event.pointerType === 'mouse' && ![0, 1, 2].includes(event.button)) return;
  blurActiveElement();
  if (cameraAnim) stopCameraAnim(true);
  if (mode === 'nav' && nav && nav.kind === 'wheel') finishNavigation();
  refreshStageRect();
  const point = localPointFromEvent(event);

  if (event.pointerType === 'pen') {
    if (mode === 'nav') finishNavigation();
    if (mode !== 'idle') {
      event.preventDefault();
      return;
    }
    ensureDisplay();
    activePointers.clear();
    activePenId = event.pointerId;
    capturePointer(event);
    startDrawFromEvent(event);
    event.preventDefault();
    return;
  }

  if (event.pointerType === 'touch') {
    if (mode === 'draw' && draw && draw.pointerType !== 'touch') {
      event.preventDefault();
      return;
    }
    if (mode === 'nav' && activePointers.size >= 2) {
      event.preventDefault();
      return;
    }
    if (mode === 'idle') ensureDisplay();
    activePointers.set(event.pointerId, { x: point.x, y: point.y });
    capturePointer(event);
    if (mode === 'draw' && draw && draw.pointerType === 'touch') {
      finishDraw(false, null, { keepPointer: true });
      beginNavigation();
    } else if (mode === 'idle') {
      if (settings.fingerDraw && !spaceDown && activePointers.size === 1) {
        startDrawFromEvent(event);
        if (mode !== 'draw') activePointers.delete(event.pointerId);
      } else {
        beginNavigation();
      }
    } else if (mode === 'nav') {
      if (activePointers.size >= 2) setPinchBase();
      else setPanBase();
      requestFrame();
    }
    event.preventDefault();
    return;
  }

  if (event.pointerType === 'mouse') {
    if (event.button === 0 && !spaceDown) {
      if (mode !== 'idle') {
        event.preventDefault();
        return;
      }
      ensureDisplay();
      capturePointer(event);
      startDrawFromEvent(event);
      event.preventDefault();
      return;
    }
    if (mode === 'idle') {
      ensureDisplay();
      activePointers.set(event.pointerId, { x: point.x, y: point.y });
      capturePointer(event);
      beginNavigation();
    }
    event.preventDefault();
  }
}

function onCanvasPointerMove(event) {
  if (!note) return;
  if (mode === 'draw' && draw && event.pointerId === draw.pointerId) {
    const coalesced = typeof event.getCoalescedEvents === 'function' ? event.getCoalescedEvents() : null;
    const events = coalesced && coalesced.length ? coalesced : [event];
    let last = null;
    for (const item of events) {
      appendDrawEvent(draw, item, null, 0.6);
      last = item;
    }
    if (!last || last.clientX !== event.clientX || last.clientY !== event.clientY) {
      appendDrawEvent(draw, event, null, 0.6);
    }
    requestFrame();
    event.preventDefault();
    return;
  }
  if (mode === 'nav' && nav && nav.kind !== 'wheel' && activePointers.has(event.pointerId)) {
    const pointer = activePointers.get(event.pointerId);
    const point = localPointFromEvent(event);
    pointer.x = point.x;
    pointer.y = point.y;
    updateNavigationCamera();
    requestFrame();
    event.preventDefault();
    return;
  }
  if (event.pointerType !== 'touch') {
    if (mode === 'idle') updateCursorRing(event);
    else hideCursorRing();
  }
}

function onWindowPointerEnd(event, isCancel = false) {
  if (mode === 'draw' && draw && event.pointerId === draw.pointerId) {
    finishDraw(true, isCancel ? null : event);
    return;
  }
  if (mode === 'nav' && nav && nav.kind !== 'wheel' && activePointers.has(event.pointerId)) {
    activePointers.delete(event.pointerId);
    if (activePointers.size === 0) {
      finishNavigation();
    } else if (activePointers.size === 1) {
      setPanBase();
      requestFrame();
    }
    return;
  }
  if (event.pointerType === 'pen' && activePenId === event.pointerId) {
    activePenId = null;
  }
}

function onCanvasWheel(event) {
  if (!note || mode === 'draw') return;
  if (mode === 'nav' && nav && nav.kind !== 'wheel') return;
  if (event.ctrlKey || event.metaKey || mode === 'idle') {
    if (mode === 'idle') {
      if (cameraAnim) stopCameraAnim(true);
      ensureDisplay();
      renderer.captureSnapshot();
      nav = { kind: 'wheel', snapshotCamera: { ...camera } };
      mode = 'nav';
      activePointers.clear();
      hideCursorRing();
      hideHint();
    }
  }
  if (!nav || nav.kind !== 'wheel') return;
  event.preventDefault();
  refreshStageRect();
  const point = localPointFromEvent(event);
  let dx = event.deltaX || 0;
  let dy = event.deltaY || 0;
  if (event.deltaMode === 1) {
    dx *= 16;
    dy *= 16;
  } else if (event.deltaMode === 2) {
    dx *= renderer.cssW;
    dy *= renderer.cssH;
  }
  if (event.ctrlKey || event.metaKey) {
    const zoom = clampZoom(camera.zoom * Math.exp(-dy * 0.0025));
    camera = zoomAroundScreen(camera, point.x, point.y, zoom, renderer.cssW, renderer.cssH);
  } else {
    camera = {
      x: camera.x + dx / camera.zoom,
      y: camera.y + dy / camera.zoom,
      zoom: camera.zoom
    };
  }
  requestFrame();
  clearTimeout(wheelEndTimer);
  wheelEndTimer = setTimeout(() => {
    wheelEndTimer = 0;
    if (mode === 'nav' && nav && nav.kind === 'wheel') finishNavigation();
  }, 150);
}

/* ------------------------------------------------------------------ */
/* Resize                                                              */
/* ------------------------------------------------------------------ */

function applyResizeNow() {
  const rect = dom.stage.getBoundingClientRect();
  if (rect.width < 2 || rect.height < 2) return;
  const dpr = Math.min(2, Math.max(1, window.devicePixelRatio || 1));
  const widthChanged = Math.abs(renderer.cssW - rect.width) > 0.01 || Math.abs(renderer.cssH - rect.height) > 0.01;
  const dprChanged = Math.abs(renderer.dpr - dpr) > 0.001;
  if (!widthChanged && !dprChanged) {
    refreshStageRect();
    return;
  }
  if (mode === 'draw' && draw) {
    finishDraw(true, null);
  } else if (mode === 'nav' && nav) {
    finishNavigation({ render: false, save: true });
  }
  if (cameraAnim) stopCameraAnim(true);
  refreshStageRect();
  renderer.resize(rect.width, rect.height, dpr);
  displayDirty = true;
  if (note && mode === 'idle') {
    renderFull();
  }
}

function requestResize() {
  if (resizeRaf) return;
  resizeRaf = requestAnimationFrame(() => {
    resizeRaf = 0;
    applyResizeNow();
  });
}

/* ------------------------------------------------------------------ */
/* Keyboard                                                            */
/* ------------------------------------------------------------------ */

function adjustBrushSize(delta) {
  if (!note) return;
  const toolSettings = activeToolSettings();
  toolSettings.size = clamp(Math.round(toolSettings.size + delta), 1, 120);
  updateBrushUI();
  scheduleSettingsSave();
}

function downloadShortcut() {
  if (!note) return;
  flushSave();
  saveSettingsNow();
  toast('笔记已保存在本机 · 导出备份请用右上角「导出」');
}

function onKeyDown(event) {
  if (!dom.modalOverlay.classList.contains('hidden')) {
    if (event.key === 'Escape') {
      event.preventDefault();
      closeModal(modalState ? modalState.cancelValue : null);
    }
    return;
  }
  if (!dom.exportOverlay.classList.contains('hidden')) {
    if (event.key === 'Escape') {
      event.preventDefault();
      closeExportOverlay();
    }
    return;
  }
  if (!dom.libraryOverlay.classList.contains('hidden')) {
    if (event.key === 'Escape') {
      event.preventDefault();
      closeLibraryOverlay();
    }
    return;
  }
  if (event.key === 'Escape') {
    if (dom.inspector.classList.contains('open')) {
      closeInspector();
      event.preventDefault();
    } else if (hintVisible) {
      hideHint();
      event.preventDefault();
    }
    return;
  }
  if (isTextInput(event.target)) return;
  const key = event.key.toLowerCase();
  if (event.metaKey || event.ctrlKey) {
    if (key === 'z') {
      event.preventDefault();
      if (event.shiftKey) redoAction();
      else undoAction();
      return;
    }
    if (key === 'y') {
      event.preventDefault();
      redoAction();
      return;
    }
    if (key === 's') {
      event.preventDefault();
      downloadShortcut();
      return;
    }
    return;
  }
  if (event.altKey) return;
  if (event.code === 'Space') {
    if (isInteractiveTarget(event.target)) return;
    if (!spaceDown) {
      spaceDown = true;
      hideCursorRing();
    }
    event.preventDefault();
    return;
  }
  if (mode !== 'idle') return;
  if (key === 'b') selectTool('pen');
  else if (key === 'p') selectTool('pencil');
  else if (key === 'm') selectTool('marker');
  else if (key === 'h') selectTool('highlighter');
  else if (key === 'e') selectTool('eraser');
  else if (key === 'f') fitContent();
  else if (key === '[') adjustBrushSize(-1);
  else if (key === ']') adjustBrushSize(1);
  else if (key === '+' || key === '=') zoomBy(1.25);
  else if (key === '-') zoomBy(0.8);
  else if (key === '0') animateCameraTo({ ...camera, zoom: 1 });
  else return;
  event.preventDefault();
}

function onKeyUp(event) {
  if (event.code === 'Space') {
    spaceDown = false;
  }
}

/* ------------------------------------------------------------------ */
/* Camera actions                                                      */
/* ------------------------------------------------------------------ */

function zoomBy(factor) {
  if (!note || mode !== 'idle') return;
  const target = { ...camera, zoom: clampZoom(camera.zoom * factor) };
  animateCameraTo(target, 200);
}

function fitContent() {
  if (!note || mode !== 'idle') return;
  if (cameraAnim) stopCameraAnim(true);
  ensureDisplay();
  const bounds = contentBounds(note, { visibleOnly: true });
  const target = bounds
    ? fitCameraToBounds(bounds, renderer.cssW, renderer.cssH, 78, 1.25)
    : { x: 0, y: 0, zoom: 1 };
  animateCameraTo(target, 260);
}

/* ------------------------------------------------------------------ */
/* Data loading                                                        */
/* ------------------------------------------------------------------ */

async function loadData() {
  let opened = false;
  let createdFresh = false;
  try {
    await store.open();
    opened = true;
  } catch (error) {
    console.error('打开本地数据库失败', error);
    persistenceOk = false;
  }
  if (opened) {
    try {
      const rawNotes = await store.allNotebooks();
      for (const raw of rawNotes) {
        const normalized = normalizeNotebook(raw);
        notebooks.set(normalized.id, normalized);
      }
      const storedSettings = await store.getMeta('settings', null);
      settings = normalizeSettings(storedSettings);
      const activeId = await store.getMeta('activeId', null);
      if (notebooks.size) {
        note = notebooks.get(activeId) || [...notebooks.values()].sort((a, b) => b.updatedAt - a.updatedAt)[0];
      }
      if (navigator.storage && typeof navigator.storage.persist === 'function') {
        navigator.storage.persist().catch(() => {});
      }
    } catch (error) {
      console.error('读取本地数据失败', error);
      persistenceOk = false;
    }
  }
  if (!notebooks.size) {
    const fresh = createNotebook('我的无限笔记');
    notebooks.set(fresh.id, fresh);
    note = fresh;
    createdFresh = true;
  }
  if (persistenceOk) {
    if (createdFresh) {
      try {
        await store.putNotebook(note);
        await store.setMeta('activeId', note.id);
        await store.setMeta('settings', settings);
      } catch (error) {
        console.error('初始化本地数据失败', error);
        persistenceOk = false;
      }
    }
  }
  if (!persistenceOk) {
    updateSaveState('offline');
  }
  camera = { ...normalizeCamera(note.camera) };
}

/* ------------------------------------------------------------------ */
/* Service worker & debug hook                                         */
/* ------------------------------------------------------------------ */

function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  if (Capacitor.isNativePlatform()) return;
  const secure = location.protocol === 'https:' || ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
  if (!secure) return;
  const register = () => {
    navigator.serviceWorker.register('./sw.js').catch((error) => {
      console.warn('Service Worker 注册失败（不影响在线使用）', error);
    });
  };
  if (document.readyState === 'complete') register();
  else window.addEventListener('load', register, { once: true });
}

function installDebugApi() {
  if (!new URLSearchParams(location.search).has('debug')) return;
  window.__inkverse = {
    get note() {
      return note;
    },
    get camera() {
      return camera;
    },
    get settings() {
      return settings;
    },
    get mode() {
      return mode;
    },
    get history() {
      return history;
    },
    get notebooks() {
      return [...notebooks.values()];
    },
    render() {
      cancelFrame();
      if (cameraAnim) stopCameraAnim(true);
      displayDirty = true;
      renderFull();
    },
    save() {
      return flushSave();
    },
    undo: undoAction,
    redo: redoAction
  };
}

/* ------------------------------------------------------------------ */
/* Event bindings                                                      */
/* ------------------------------------------------------------------ */

function bindEvents() {
  dom.btnLibrary.addEventListener('click', openLibraryOverlay);
  dom.btnUndo.addEventListener('click', undoAction);
  dom.btnRedo.addEventListener('click', redoAction);
  dom.btnExport.addEventListener('click', openExportOverlay);
  dom.btnMobilePanel.addEventListener('click', () => {
    openInspector(activeTab, { toggle: true });
  });

  for (const button of $$('[data-open-tab]')) {
    button.addEventListener('click', () => {
      openInspector(button.dataset.openTab, { toggle: true });
    });
  }

  for (const button of dom.toolButtons) {
    button.addEventListener('click', () => selectTool(button.dataset.tool));
  }
  dom.colorBtn.addEventListener('click', () => openInspector('color', { toggle: true }));

  dom.noteTitle.addEventListener('input', () => {
    if (!note) return;
    note.title = dom.noteTitle.value;
    note.updatedAt = Date.now();
    document.title = `${notebookTitle(note)} · 墨界 Inkverse`;
    scheduleSave(450);
  });
  dom.noteTitle.addEventListener('blur', () => {
    if (!note) return;
    const value = dom.noteTitle.value.trim();
    if (!value) {
      note.title = '未命名笔记';
      dom.noteTitle.value = '未命名笔记';
    } else if (note.title !== value) {
      note.title = value;
      dom.noteTitle.value = value;
    }
    note.updatedAt = Date.now();
    document.title = `${notebookTitle(note)} · 墨界 Inkverse`;
    scheduleSave(300);
  });
  dom.noteTitle.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') dom.noteTitle.blur();
  });

  dom.zoomOut.addEventListener('click', () => zoomBy(0.8));
  dom.zoomIn.addEventListener('click', () => zoomBy(1.25));
  dom.zoomFit.addEventListener('click', fitContent);
  dom.zoomLabel.addEventListener('click', () => {
    if (!note || mode !== 'idle') return;
    animateCameraTo({ ...camera, zoom: 1 }, 200);
  });

  dom.closeInspector.addEventListener('click', closeInspector);
  for (const button of dom.tabButtons) {
    button.addEventListener('click', () => openInspector(button.dataset.tab));
  }

  dom.brushSize.addEventListener('input', () => {
    activeToolSettings().size = clamp(Math.round(Number(dom.brushSize.value)), 1, 120);
    updateBrushUI();
    scheduleSettingsSave();
  });
  dom.brushOpacity.addEventListener('input', () => {
    activeToolSettings().opacity = clamp(Number(dom.brushOpacity.value) / 100, 0.02, 1);
    updateBrushUI();
    scheduleSettingsSave();
  });
  dom.brushSmoothing.addEventListener('input', () => {
    activeToolSettings().smoothing = clamp(Number(dom.brushSmoothing.value) / 100, 0, 1);
    updateBrushUI();
    scheduleSettingsSave();
  });

  dom.colorPicker.addEventListener('input', () => {
    applyColor(dom.colorPicker.value, { recent: false });
  });
  dom.colorPicker.addEventListener('change', () => {
    applyColor(dom.colorPicker.value, { recent: true });
  });

  dom.layerOpacity.addEventListener('input', () => {
    if (!note) return;
    const layer = getActiveLayer(note);
    if (!layer) return;
    layer.opacity = clamp(Number(dom.layerOpacity.value) / 100, 0, 1);
    dom.layerOpacityValue.textContent = `${Math.round(layer.opacity * 100)}%`;
    note.updatedAt = Date.now();
    markDisplayDirty();
    scheduleSave(420);
  });
  dom.btnAddLayer.addEventListener('click', addLayer);
  dom.btnDupLayer.addEventListener('click', duplicateLayer);
  dom.btnLayerUp.addEventListener('click', () => moveLayer(1));
  dom.btnLayerDown.addEventListener('click', () => moveLayer(-1));
  dom.btnDeleteLayer.addEventListener('click', deleteActiveLayer);

  dom.paperColor.addEventListener('input', () => updatePaperColor(dom.paperColor.value));
  dom.gridColor.addEventListener('input', () => updateGridColor(dom.gridColor.value));
  dom.paperSpacing.addEventListener('input', () => updatePaperSpacing(dom.paperSpacing.value));

  dom.switchFingerDraw.addEventListener('click', () => {
    settings.fingerDraw = !settings.fingerDraw;
    updateSettingsUI();
    scheduleSettingsSave();
    toast(settings.fingerDraw ? '单指绘画已开启 · 双指仍可移动画布' : '已关闭单指绘画 · 单指拖动画布');
  });
  dom.switchPressure.addEventListener('click', () => {
    settings.pressure = !settings.pressure;
    updateSettingsUI();
    updateBrushUI();
    scheduleSettingsSave();
    toast(settings.pressure ? 'Apple Pencil 压感已开启' : '压感已关闭 · 新笔迹使用固定粗细');
  });
  dom.btnClearAll.addEventListener('click', clearAllData);

  dom.dismissHint.addEventListener('click', hideHint);
  dom.closeHint.addEventListener('click', hideHint);

  dom.btnNewNote.addEventListener('click', createNewNotebook);
  dom.btnImportNote.addEventListener('click', () => dom.importFile.click());
  dom.btnCloseLibrary.addEventListener('click', closeLibraryOverlay);
  dom.importFile.addEventListener('change', () => {
    const file = dom.importFile.files && dom.importFile.files[0];
    handleImportFile(file);
  });

  dom.exportViewPng.addEventListener('click', exportCurrentViewPng);
  dom.exportAllPng.addEventListener('click', exportAllContentPng);
  dom.exportBackup.addEventListener('click', exportBackupFile);
  dom.closeExport.addEventListener('click', closeExportOverlay);
  dom.exportOverlay.addEventListener('pointerdown', (event) => {
    if (event.target === dom.exportOverlay) closeExportOverlay();
  });

  dom.modalCancel.addEventListener('click', () => {
    closeModal(modalState ? modalState.cancelValue : null);
  });
  dom.modalConfirm.addEventListener('click', () => {
    if (!modalState) return;
    closeModal(modalState.hasInput ? dom.modalInput.value : true);
  });
  dom.modalInput.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      if (modalState) closeModal(dom.modalInput.value);
    }
  });
  dom.modalOverlay.addEventListener('pointerdown', (event) => {
    if (event.target === dom.modalOverlay) {
      closeModal(modalState ? modalState.cancelValue : null);
    }
  });

  dom.canvas.addEventListener('pointerdown', onCanvasPointerDown);
  dom.canvas.addEventListener('pointermove', onCanvasPointerMove);
  dom.canvas.addEventListener('pointerleave', (event) => {
    if (event.pointerType !== 'touch') hideCursorRing();
  });
  dom.canvas.addEventListener('pointerenter', (event) => {
    if (event.pointerType !== 'touch' && mode === 'idle') updateCursorRing(event);
  });
  dom.canvas.addEventListener('wheel', onCanvasWheel, { passive: false });
  dom.canvas.addEventListener('contextmenu', (event) => event.preventDefault());
  // The off-screen inspector can add horizontal overflow to the stage. Older
  // WebKit versions do not support overflow: clip, so keep the stage pinned to
  // its origin; otherwise a focus change can scroll the whole canvas sideways.
  dom.stage.addEventListener(
    'scroll',
    () => {
      if (dom.stage.scrollLeft !== 0) dom.stage.scrollLeft = 0;
      if (dom.stage.scrollTop !== 0) dom.stage.scrollTop = 0;
    },
    { passive: true }
  );
  window.addEventListener('pointerup', (event) => onWindowPointerEnd(event, false));
  window.addEventListener('pointercancel', (event) => onWindowPointerEnd(event, true));
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', () => {
    spaceDown = false;
    hideCursorRing();
  });

  for (const type of ['gesturestart', 'gesturechange', 'gestureend']) {
    document.addEventListener(type, (event) => event.preventDefault(), { passive: false });
  }
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flushAll();
  });
  window.addEventListener('pagehide', flushAll);

  window.addEventListener('resize', requestResize);
  if (typeof ResizeObserver === 'function') {
    const observer = new ResizeObserver(requestResize);
    observer.observe(dom.stage);
  }
  if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', requestResize);
  }

}

/* ------------------------------------------------------------------ */
/* Boot                                                                */
/* ------------------------------------------------------------------ */

async function init() {
  bindEvents();
  buildPalette();
  buildPaperOptions();
  await loadData();
  installDebugApi();
  applyResizeNow();
  updateAllNotebookUI();
  if (!note.preview) capturePreview();
  displayDirty = true;
  renderFull();
  updateSaveState(persistenceOk ? 'saved' : 'offline');
  if (!settings.seenHint) showHint();
  registerServiceWorker();
  document.documentElement.dataset.inkverseReady = 'true';
  if (!persistenceOk) {
    toast('浏览器未允许本地存储，本次笔记不会自动保留，请及时导出备份', 5000);
  }
}

init().catch((error) => {
  console.error('墨界启动失败', error);
  document.documentElement.dataset.inkverseReady = 'error';
});

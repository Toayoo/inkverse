import {
  BUILTIN_BRUSH_ORDER,
  ERASER_ORDER,
  TOOL_ORDER,
  brushSnapshot,
  brushSpecOf,
  toolOf
} from './brushes.js';
import { Capacitor } from '@capacitor/core';
import { Directory, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import {
  boundsIntersect,
  clamp,
  clampZoom,
  fitCameraToBounds,
  makeId,
  screenToWorld,
  strokePointBounds,
  unionBounds,
  viewWorldRect,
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
  imageBounds,
  nextImageLayerName,
  nextLayerName,
  normalizeCamera,
  normalizeNotebook,
  notebookTitle
} from './model.js';
import {
  SceneRenderer,
  clearFillImageCache,
  drawBrushPreview,
  invalidateStrokeRenderCache,
  preloadFillImages,
  registerFillImage,
  renderInkMask,
  renderNotebookToCanvas
} from './renderer.js';
import {
  PAPER_STYLES,
  PALETTE,
  createDefaultSettings,
  customBrushSpec,
  hexToRgb,
  isHexColor,
  normalizeSettings,
  rgbToHex
} from './settings.js';
import { Store } from './store.js';
import { ColorWheel } from './color-wheel.js';
import { buildFillPatchRGBA, floodFillRegion, FILL_ALPHA_THRESHOLD } from './fill.js';
import { recognizeShape, shapePivot } from './shapes.js';
import { hitTestStroke } from './erase.js';
import {
  applyPressureGain,
  chooseEventPressure,
  penPressureOrNull,
  simulatedPressureTarget,
  stepSimulatedPressure,
  usableNativeForce,
  usableTouchForce
} from './pressure.js';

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
  btnInsertImage: $('#btnInsertImage'),
  imagePicker: $('#imagePicker'),
  imageSelection: $('#imageSelection'),
  imageSelectionFrame: $('#imageSelectionFrame'),
  imageCropBox: $('#imageCropBox'),
  selectionGroup: $('#selectionGroup'),
  selectionGroupFrame: $('#selectionGroupFrame'),
  selectionGroupLabel: $('#selectionGroupLabel'),
  selectionMarquee: $('#selectionMarquee'),
  selectionLasso: $('#selectionLasso'),
  selectionLassoPath: $('#selectionLassoPath'),
  selectionToolbar: $('#selectionToolbar'),
  selectionStatus: $('#selectionStatus'),
  btnSelectRect: $('#btnSelectRect'),
  btnSelectLasso: $('#btnSelectLasso'),
  btnCropImage: $('#btnCropImage'),
  btnCropApply: $('#btnCropApply'),
  btnCropCancel: $('#btnCropCancel'),
  btnDeselect: $('#btnDeselect'),
  selectToolButton: null,
  brushBar: $('#brushBar'),
  toolButtons: [],
  quickColorWell: $('#quickColorWell'),
  quickColorSwatch: $('#quickColorSwatch'),
  quickEyedropper: $('#quickEyedropper'),
  quickRecentColors: $('#quickRecentColors'),
  quickSize: $('#quickSize'),
  quickSizeValue: $('#quickSizeValue'),
  quickOpacity: $('#quickOpacity'),
  quickOpacityValue: $('#quickOpacityValue'),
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
  brushCustomHint: $('#brushCustomHint'),
  btnDupBrush: $('#btnDupBrush'),
  btnEditBrush: $('#btnEditBrush'),
  btnDeleteBrush: $('#btnDeleteBrush'),
  colorPicker: $('#colorPicker'),
  bigSwatch: $('#bigSwatch'),
  colorHex: $('#colorHex'),
  colorRing: $('#colorRing'),
  colorSquare: $('#colorSquare'),
  rgbR: $('#rgbR'),
  rgbRValue: $('#rgbRValue'),
  rgbG: $('#rgbG'),
  rgbGValue: $('#rgbGValue'),
  rgbB: $('#rgbB'),
  rgbBValue: $('#rgbBValue'),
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
  pressureStrength: $('#pressureStrength'),
  pressureStrengthValue: $('#pressureStrengthValue'),
  pressureStrengthField: $('#pressureStrengthField'),
  switchSimulatePressure: $('#switchSimulatePressure'),
  speedSensitivity: $('#speedSensitivity'),
  speedSensitivityValue: $('#speedSensitivityValue'),
  speedSensitivityField: $('#speedSensitivityField'),
  pressureSourceHint: $('#pressureSourceHint'),
  pressureDiag: $('#pressureDiag'),
  switchShapeRecognition: $('#switchShapeRecognition'),
  shapeHold: $('#shapeHold'),
  shapeHoldValue: $('#shapeHoldValue'),
  shapeHoldField: $('#shapeHoldField'),
  switchFillReferenceAll: $('#switchFillReferenceAll'),
  btnClearAll: $('#btnClearAll'),
  hintCard: $('#hintCard'),
  dismissHint: $('#dismissHint'),
  closeHint: $('#closeHint'),
  toast: $('#toast'),
  cursorRing: $('#cursorRing'),
  fillGhost: $('#fillGhost'),
  fillGhostSwatch: $('#fillGhostSwatch'),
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
  exportBusy: $('#exportBusy'),
  exportBusyLabel: $('#exportBusyLabel'),
  closeExport: $('#closeExport'),
  brushEditorOverlay: $('#brushEditorOverlay'),
  btnCloseBrushEditor: $('#btnCloseBrushEditor'),
  brushEditPreview: $('#brushEditPreview'),
  brushEditName: $('#brushEditName'),
  brushEditTip: $('#brushEditTip'),
  brushEditMinWidth: $('#brushEditMinWidth'),
  brushEditMinWidthValue: $('#brushEditMinWidthValue'),
  brushEditCurve: $('#brushEditCurve'),
  brushEditCurveValue: $('#brushEditCurveValue'),
  brushEditGrain: $('#brushEditGrain'),
  brushEditGrainValue: $('#brushEditGrainValue'),
  brushEditTaperStart: $('#brushEditTaperStart'),
  brushEditTaperStartValue: $('#brushEditTaperStartValue'),
  brushEditTaperEnd: $('#brushEditTaperEnd'),
  brushEditTaperEndValue: $('#brushEditTaperEndValue'),
  brushEditBlend: $('#brushEditBlend'),
  brushEditCancel: $('#brushEditCancel'),
  brushEditSave: $('#brushEditSave'),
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
let modalCloseTimer = 0;
let exportCloseTimer = 0;
let libraryCloseTimer = 0;
let brushEditorCloseTimer = 0;
let hintHideTimer = 0;
let switching = false;
let exporting = false;
let resizeRaf = 0;
let stageRect = { left: 0, top: 0, width: 1, height: 1 };
let colorWheel = null;
let eyedropperActive = false;
let fillDrag = null;
let suppressColorClick = false;
let colorClickSuppressTimer = 0;
let brushEditId = null;
let brushEditDraft = null;
let exportBusyLabel = '';
let imageSelectMode = false;
let selectedImageRef = null;
let imageDrag = null;
let selectionGroup = null;
let marquee = null;
let lasso = null;
let cropState = null;
let cropDrag = null;
let pressureUiTimer = 0;

/**
 * Native iOS pressure bridge. The Swift shell forwards normalized
 * UITouch.force values through `window.__inkverseNativeForce`; the browser
 * preview simply never calls it and keeps using PointerEvent pressure.
 */
const nativePressureState = {
  shell: typeof window !== 'undefined' && window.__inkverseNativeShell === true,
  gotNative: false,
  force: 0.5,
  phase: 'idle',
  lastAt: -Infinity,
  raw: 0,
  max: 0,
  lastSource: 'none'
};

if (typeof window !== 'undefined') {
  window.__inkverseNativeForce = function handleNativeForce(force, phase, raw, maxForce) {
    const now = performance.now();
    nativePressureState.shell = true;
    nativePressureState.gotNative = true;
    const value = Number(force);
    const nextPhase = typeof phase === 'string' && phase ? phase : 'moved';
    nativePressureState.lastAt = now;
    nativePressureState.phase = nextPhase;
    nativePressureState.raw = Number.isFinite(Number(raw)) ? Number(raw) : 0;
    nativePressureState.max = Number.isFinite(Number(maxForce)) ? Number(maxForce) : 0;
    if (Number.isFinite(value)) {
      const normalized = clamp(value, 0.02, 1);
      nativePressureState.force = normalized;
      recordForceSample('native', normalized);
    }
    schedulePressureUI();
  };
}

/**
 * Secondary force source: WebKit's DOM TouchEvent. Safari exposes Pencil /
 * stylus force through `Touch.force` even when PointerEvent.pressure is flat.
 */
const touchPressureState = {
  gotTouch: false,
  force: 0.5,
  phase: 'idle',
  lastAt: -Infinity,
  raw: 0
};

/**
 * Rolling per-source diagnostics. Values are normalized 0..1 before being
 * recorded. `capable` means we have actually seen the source vary; a stylus
 * whose force is a fixed constant will never become capable and should not
 * mask another source that does vary.
 */
const forceStats = {
  native: { seen: 0, min: 1, max: 0, last: null, capable: false, windowStart: 0 },
  touch: { seen: 0, min: 1, max: 0, last: null, capable: false, windowStart: 0 },
  web: { seen: 0, min: 1, max: 0, last: null, capable: false, windowStart: 0 },
  sim: { seen: 0, min: 1, max: 0, last: null, capable: false, windowStart: 0 }
};

const simulatedPressureState = {
  active: false,
  lastX: 0,
  lastY: 0,
  lastT: 0,
  speed: 0,
  pressure: 0.82
};

function recordForceSample(source, force) {
  const stats = forceStats[source];
  const value = Number(force);
  if (!stats || !Number.isFinite(value) || value <= 0) return;
  const normalized = clamp(value, 0.02, 1);
  const now = performance.now();
  if (!stats.seen || now - stats.windowStart > 1200) {
    stats.windowStart = now;
    stats.min = normalized;
    stats.max = normalized;
    stats.seen = 1;
  } else {
    stats.min = Math.min(stats.min, normalized);
    stats.max = Math.max(stats.max, normalized);
    stats.seen += 1;
  }
  stats.last = normalized;
  if (stats.max - stats.min >= 0.025) stats.capable = true;
}

function schedulePressureUI() {
  if (pressureUiTimer) return;
  pressureUiTimer = setTimeout(() => {
    pressureUiTimer = 0;
    updatePressureSourceUI();
  }, 80);
}

function normalizeDomTouchForce(force) {
  const value = Number(force);
  if (!Number.isFinite(value) || value <= 0) return null;
  // W3C Touch.force is normalized 0..1; tolerate raw-force WebKit builds too.
  const normalized = value > 1.05 ? value / 4.1667 : value;
  return clamp(normalized, 0.02, 1);
}

function onTouchForceEvent(event) {
  const all = [];
  if (event.touches) for (const item of event.touches) all.push(item);
  if (event.changedTouches) for (const item of event.changedTouches) all.push(item);
  if (!all.length) return;
  let chosen = null;
  for (const item of all) {
    if (item && item.touchType === 'stylus') {
      chosen = item;
      break;
    }
  }
  if (!chosen) {
    for (const item of all) {
      if (!item) continue;
      // Some WebKit builds omit touchType. Only accept a positive force then.
      if (item.touchType === undefined && Number.isFinite(item.force) && item.force > 0.001) {
        if (!chosen || item.force > chosen.force) chosen = item;
      }
    }
  }
  const isEnd = event.type === 'touchend' || event.type === 'touchcancel';
  if (!chosen) return;
  const now = performance.now();
  if (isEnd) {
    touchPressureState.gotTouch = true;
    touchPressureState.phase = 'ended';
    touchPressureState.lastAt = now;
    schedulePressureUI();
    return;
  }
  const normalized = normalizeDomTouchForce(chosen.force);
  if (normalized === null) return;
  touchPressureState.gotTouch = true;
  touchPressureState.raw = Number(chosen.force) || 0;
  touchPressureState.force = normalized;
  touchPressureState.phase = event.type === 'touchstart' ? 'began' : 'moved';
  touchPressureState.lastAt = now;
  recordForceSample('touch', normalized);
  schedulePressureUI();
}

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

function motionMs(ms) {
  try {
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return 0;
  } catch {
    // Ignore media-query failures.
  }
  return ms;
}

function isCustomBrushId(id) {
  return settings.customBrushes.some((brush) => brush.id === id);
}

function toolSpecForId(id) {
  const custom = settings.customBrushes.find((brush) => brush.id === id);
  if (custom) return customBrushSpec(custom);
  return toolOf(id);
}

function activeBrushSpec() {
  return toolSpecForId(settings.activeTool);
}

function isSelectableTool(id) {
  return TOOL_ORDER.includes(id) || isCustomBrushId(id);
}

function strokeIsInlineEraser(stroke) {
  return brushSpecOf(stroke.tool, stroke.brush).erase === true;
}

function layerHasInlineEraser(layer) {
  return layer.strokes.some(strokeIsInlineEraser);
}

/**
 * Raster fill patches and inserted images decode asynchronously after loading
 * a notebook. Kick off decoding and repaint once they are ready.
 */
function requestFillPreload(target = note) {
  if (!target || !target.layers) return;
  let hasAssets = false;
  for (const layer of target.layers) {
    if ((layer.fills && layer.fills.length) || (layer.images && layer.images.length)) {
      hasAssets = true;
      break;
    }
  }
  if (!hasAssets) return;
  preloadFillImages(target)
    .then(() => {
      if (note !== target || mode !== 'idle') return;
      displayDirty = true;
      requestFrame();
    })
    .catch((error) => console.warn('图层图像加载失败', error));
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
    if (draw.objectErase) {
      if (displayDirty) renderFull();
      return;
    }
    renderLiveFrame(draw);
    return;
  }
  if (mode === 'nav' && nav) {
    renderer.renderNavigation(note, camera, nav.snapshotCamera);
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
    brushSpecOf(d.stroke.tool, d.stroke.brush).erase !== true;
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
  updateImageSelectionUI();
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
    renderer.renderNavigation(note, camera, snapCamera);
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
  validateImageSelection();
  displayDirty = true;
  renderFull();
  updateHistoryButtons();
  updateLayerUI();
  validateImageSelection();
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
  if (!note || mode !== 'idle' || event.pointerType === 'touch' || eyedropperActive) {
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
  clearTimeout(hintHideTimer);
  hintHideTimer = 0;
  dom.hintCard.classList.remove('is-hiding');
  dom.hintCard.classList.remove('hidden');
  hintVisible = true;
}

function hideHint() {
  if (!hintVisible) return;
  hintVisible = false;
  if (!settings.seenHint) {
    settings.seenHint = true;
    scheduleSettingsSave();
  }
  clearTimeout(hintHideTimer);
  dom.hintCard.classList.add('is-hiding');
  const wait = motionMs(170);
  if (wait <= 0) {
    dom.hintCard.classList.add('hidden');
    dom.hintCard.classList.remove('is-hiding');
    hintHideTimer = 0;
  } else {
    hintHideTimer = setTimeout(() => {
      hintHideTimer = 0;
      dom.hintCard.classList.add('hidden');
      dom.hintCard.classList.remove('is-hiding');
    }, wait);
  }
}

function openModal(options) {
  return new Promise((resolve) => {
    clearTimeout(modalCloseTimer);
    modalCloseTimer = 0;
    dom.modalOverlay.classList.remove('hidden', 'is-closing');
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
  clearTimeout(modalCloseTimer);
  dom.modalOverlay.classList.add('is-closing');
  const wait = motionMs(185);
  if (wait <= 0) {
    dom.modalOverlay.classList.add('hidden');
    dom.modalOverlay.classList.remove('is-closing');
    modalCloseTimer = 0;
  } else {
    modalCloseTimer = setTimeout(() => {
      modalCloseTimer = 0;
      dom.modalOverlay.classList.add('hidden');
      dom.modalOverlay.classList.remove('is-closing');
    }, wait);
  }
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
  let current = settings.tools[settings.activeTool];
  if (!current) {
    const spec = activeBrushSpec();
    current = {
      size: spec.defaultSize || 5,
      opacity: spec.defaultOpacity ?? 0.92,
      smoothing: spec.defaultSmoothing ?? 0.35
    };
    settings.tools[settings.activeTool] = current;
  }
  return current;
}

function drawPreview() {
  const toolSettings = activeToolSettings();
  const spec = activeBrushSpec();
  drawBrushPreview(dom.brushPreview, {
    tool: settings.activeTool,
    spec,
    size: toolSettings.size,
    opacity: toolSettings.opacity,
    smoothing: toolSettings.smoothing,
    color: settings.color,
    pressure: settings.pressure
  });
}

function updateBrushPressureTip() {
  dom.brushPressureTip.textContent = settings.pressure
    ? '压感已开启：真实笔压优先；没有真实力度时按速度模拟粗细（慢→粗、快→细），只有甩笔才收锋。'
    : '压感已关闭：新笔迹使用固定粗细，可在「设置」中重新开启。';
}

function updateBrushUI() {
  if (!note) return;
  const spec = activeBrushSpec();
  const toolSettings = activeToolSettings();
  const custom = isCustomBrushId(settings.activeTool);
  const objectEraser = spec.objectEraser === true;
  dom.brushToolIcon.setAttribute('href', `#${spec.icon}`);
  dom.brushToolName.textContent = spec.name;
  dom.brushToolDesc.textContent = custom
    ? `自制笔刷 · 颗粒 ${Math.round((spec.grain || 0) * 100)}%${spec.tip === 'flat' ? ' · 平头' : ''}`
    : spec.description;
  dom.brushSize.value = String(toolSettings.size);
  dom.brushSizeValue.textContent = String(toolSettings.size);
  dom.brushOpacity.value = String(Math.round(toolSettings.opacity * 100));
  dom.brushOpacityValue.textContent = `${Math.round(toolSettings.opacity * 100)}%`;
  dom.brushSmoothing.value = String(Math.round(toolSettings.smoothing * 100));
  dom.brushSmoothingValue.textContent = `${Math.round(toolSettings.smoothing * 100)}%`;
  dom.brushOpacity.disabled = objectEraser;
  dom.brushSmoothing.disabled = objectEraser;
  dom.brushOpacity.closest('.range-field')?.classList.toggle('disabled-field', objectEraser);
  dom.brushSmoothing.closest('.range-field')?.classList.toggle('disabled-field', objectEraser);
  dom.quickSize.value = String(toolSettings.size);
  dom.quickSizeValue.textContent = String(toolSettings.size);
  dom.quickOpacity.value = String(Math.round(toolSettings.opacity * 100));
  dom.quickOpacityValue.textContent = `${Math.round(toolSettings.opacity * 100)}%`;
  dom.quickOpacity.disabled = objectEraser;
  dom.quickOpacity.closest('.quick-slider')?.classList.toggle('disabled-field', objectEraser);
  const canCustomize = !spec.erase && !spec.objectEraser;
  dom.btnDupBrush.classList.toggle('hidden', !canCustomize);
  dom.btnEditBrush.classList.toggle('hidden', !custom);
  dom.btnDeleteBrush.classList.toggle('hidden', !custom);
  dom.brushCustomHint.classList.toggle('hidden', !canCustomize);
  updateBrushPressureTip();
  drawPreview();
}

function updateToolRail() {
  for (const button of dom.toolButtons) {
    button.classList.toggle('active', !imageSelectMode && button.dataset.tool === settings.activeTool);
  }
  if (dom.selectToolButton) dom.selectToolButton.classList.toggle('active', imageSelectMode);
  dom.quickColorSwatch.style.background = settings.color;
}

function buildBrushBar() {
  if (!dom.brushBar) return;
  dom.brushBar.replaceChildren();
  const selectButton = document.createElement('button');
  selectButton.type = 'button';
  selectButton.className = 'brush-quick brush-quick-select';
  selectButton.title = '选择：点图片可移动/缩放/拉伸/旋转；用 Pencil 或鼠标在空白处拖出矩形或自由套索，可多选并移动笔迹';
  selectButton.setAttribute('aria-label', '选择工具');
  selectButton.innerHTML = '<svg class="icon" aria-hidden="true"><use href="#i-select"></use></svg><span class="quick-label">选择</span>';
  selectButton.addEventListener('click', () => {
    if (mode !== 'idle') return;
    if (imageSelectMode) {
      setImageSelectMode(false);
      return;
    }
    if (!note) return;
    setImageSelectMode(true);
    toast('选择：点图片调整；用 Pencil/鼠标在空白处拖出矩形或自由套索（下方切换），可多选并移动笔迹', 3400);
  });
  dom.selectToolButton = selectButton;
  dom.brushBar.append(selectButton);
  const divider = document.createElement('span');
  divider.className = 'brush-bar-divider';
  divider.setAttribute('aria-hidden', 'true');
  dom.brushBar.append(divider);
  const ids = [...BUILTIN_BRUSH_ORDER, ...ERASER_ORDER, ...settings.customBrushes.map((brush) => brush.id)];
  for (const id of ids) {
    const spec = toolSpecForId(id);
    const custom = isCustomBrushId(id);
    const button = document.createElement('button');
    button.type = 'button';
    button.className = `brush-quick${custom ? ' is-custom' : ''}${settings.activeTool === id ? ' active' : ''}`;
    button.dataset.tool = id;
    button.title = custom ? `自制笔刷：${spec.name}` : `${spec.name} · ${spec.description || ''}`;
    button.setAttribute('aria-label', custom ? `自制笔刷 ${spec.name}` : spec.name);
    button.innerHTML = `<svg class="icon" aria-hidden="true"><use href="#${spec.icon}"></use></svg><span class="quick-label"></span>`;
    $('.quick-label', button).textContent = spec.name;
    button.addEventListener('click', () => selectTool(id));
    dom.brushBar.append(button);
  }
  const addButton = document.createElement('button');
  addButton.type = 'button';
  addButton.className = 'brush-quick brush-quick-add';
  addButton.title = '制作自制笔刷：先选一个内置笔刷，再在笔刷面板里复制';
  addButton.setAttribute('aria-label', '制作自制笔刷');
  addButton.innerHTML = '<svg class="icon" aria-hidden="true"><use href="#i-plus"></use></svg><span class="quick-label">自制</span>';
  addButton.addEventListener('click', () => {
    openInspector('brush');
    toast('先选一支笔，再点「复制为自制笔刷」', 2400);
  });
  dom.brushBar.append(addButton);
  dom.toolButtons = $$('[data-tool]', dom.brushBar);
  updateToolRail();
}

function selectTool(toolId) {
  if (!isSelectableTool(toolId) || mode !== 'idle') return;
  if (imageSelectMode) setImageSelectMode(false);
  if (eyedropperActive) setEyedropperActive(false);
  if (settings.activeTool !== toolId) {
    settings.activeTool = toolId;
    scheduleSettingsSave();
  }
  updateToolRail();
  updateBrushUI();
}

function uniqueBrushName(base) {
  const names = new Set(settings.customBrushes.map((brush) => brush.name));
  const stem = (String(base || '自制笔刷').trim() || '自制笔刷').slice(0, 19);
  if (!names.has(stem)) return stem;
  for (let i = 2; i < 100; i++) {
    const candidate = `${stem} ${i}`.slice(0, 24);
    if (!names.has(candidate)) return candidate;
  }
  return `${stem.slice(0, 16)} ${Date.now().toString(36).slice(-3)}`;
}

function createCustomBrushFromActive() {
  if (!note || mode !== 'idle') return;
  const spec = activeBrushSpec();
  if (spec.erase || spec.objectEraser) {
    toast('橡皮不能复制为自制笔刷');
    return;
  }
  if (settings.customBrushes.length >= 40) {
    toast('自制笔刷最多 40 支，先删除不用的吧');
    return;
  }
  const toolSettings = activeToolSettings();
  const sourceCustom = settings.customBrushes.find((brush) => brush.id === settings.activeTool);
  const baseTool = sourceCustom
    ? sourceCustom.baseTool || 'pen'
    : BUILTIN_BRUSH_ORDER.includes(settings.activeTool)
      ? settings.activeTool
      : 'pen';
  const custom = {
    id: makeId('custom'),
    name: uniqueBrushName(`${spec.name} 副本`),
    baseTool,
    minWidth: spec.minWidth,
    pressureCurve: spec.pressureCurve,
    grain: spec.grain || 0,
    tip: spec.tip === 'flat' ? 'flat' : 'round',
    taperStart: spec.taperStart || 0,
    taperEnd: spec.taperEnd || 0,
    blend: spec.blend === 'multiply' ? 'multiply' : 'source-over',
    defaultSize: toolSettings.size,
    defaultOpacity: toolSettings.opacity,
    defaultSmoothing: toolSettings.smoothing
  };
  settings.customBrushes.push(custom);
  settings.tools[custom.id] = {
    size: toolSettings.size,
    opacity: toolSettings.opacity,
    smoothing: toolSettings.smoothing
  };
  settings.activeTool = custom.id;
  scheduleSettingsSave();
  buildBrushBar();
  updateBrushUI();
  if (activeTab === 'brush') refreshInspectorTab();
  toast(`已创建「${custom.name}」· 可调整参数后保存`, 2000);
  openBrushEditor(custom.id);
}

async function deleteActiveCustomBrush() {
  if (!note || mode !== 'idle') return;
  const id = settings.activeTool;
  if (!isCustomBrushId(id)) return;
  const target = settings.customBrushes.find((brush) => brush.id === id);
  if (!target) return;
  const confirmed = await confirmDialog({
    title: `删除「${target.name}」？`,
    message: '只会删除这支笔刷，已经用它画好的笔迹不会改变。',
    confirmText: '删除',
    danger: true
  });
  if (!confirmed || !isCustomBrushId(id)) return;
  settings.customBrushes = settings.customBrushes.filter((brush) => brush.id !== id);
  delete settings.tools[id];
  if (settings.activeTool === id) settings.activeTool = 'pen';
  if (brushEditId === id) closeBrushEditorOverlay();
  scheduleSettingsSave();
  buildBrushBar();
  updateBrushUI();
  if (activeTab === 'brush') refreshInspectorTab();
  toast(`已删除自制笔刷「${target.name}」· 旧笔迹不受影响`, 2000);
}

function closeBrushEditorOverlay(callback = null) {
  if (dom.brushEditorOverlay.classList.contains('hidden')) {
    if (callback) callback();
    return;
  }
  clearTimeout(brushEditorCloseTimer);
  dom.brushEditorOverlay.classList.add('is-closing');
  const wait = motionMs(185);
  const finish = () => {
    brushEditorCloseTimer = 0;
    dom.brushEditorOverlay.classList.add('hidden');
    dom.brushEditorOverlay.classList.remove('is-closing');
    brushEditId = null;
    brushEditDraft = null;
    if (callback) callback();
  };
  if (wait <= 0) finish();
  else brushEditorCloseTimer = setTimeout(finish, wait);
}

function updateBrushEditorLabels() {
  if (!brushEditDraft) return;
  dom.brushEditMinWidthValue.textContent = `${Math.round(brushEditDraft.minWidth * 100)}%`;
  dom.brushEditCurveValue.textContent = Number(brushEditDraft.pressureCurve).toFixed(2);
  dom.brushEditGrainValue.textContent = `${Math.round(brushEditDraft.grain * 100)}%`;
  dom.brushEditTaperStartValue.textContent = `${Math.round(brushEditDraft.taperStart * 100)}%`;
  dom.brushEditTaperEndValue.textContent = `${Math.round(brushEditDraft.taperEnd * 100)}%`;
}

function syncBrushEditorDraft() {
  if (!brushEditDraft) return;
  brushEditDraft.name = dom.brushEditName.value.trim().slice(0, 24);
  brushEditDraft.minWidth = clamp(Number(dom.brushEditMinWidth.value) / 100, 0.05, 1);
  brushEditDraft.pressureCurve = clamp(Number(dom.brushEditCurve.value), 0.2, 3);
  brushEditDraft.grain = clamp(Number(dom.brushEditGrain.value) / 100, 0, 1);
  brushEditDraft.taperStart = clamp(Number(dom.brushEditTaperStart.value) / 100, 0, 1);
  brushEditDraft.taperEnd = clamp(Number(dom.brushEditTaperEnd.value) / 100, 0, 1);
  brushEditDraft.blend = dom.brushEditBlend.value === 'multiply' ? 'multiply' : 'source-over';
  updateBrushEditorLabels();
}

function updateBrushEditorPreview() {
  if (!brushEditDraft || !brushEditId) return;
  const toolSettings = settings.tools[brushEditId] || {
    size: brushEditDraft.defaultSize || 6,
    opacity: brushEditDraft.defaultOpacity || 0.9,
    smoothing: brushEditDraft.defaultSmoothing || 0.35
  };
  const spec = customBrushSpec(brushEditDraft);
  drawBrushPreview(dom.brushEditPreview, {
    tool: brushEditId,
    spec,
    size: toolSettings.size,
    opacity: toolSettings.opacity,
    smoothing: toolSettings.smoothing,
    color: settings.color,
    pressure: settings.pressure
  });
}

function openBrushEditor(id) {
  const custom = settings.customBrushes.find((brush) => brush.id === id);
  if (!custom) return;
  brushEditId = id;
  brushEditDraft = { ...custom };
  clearTimeout(brushEditorCloseTimer);
  brushEditorCloseTimer = 0;
  dom.brushEditorOverlay.classList.remove('hidden', 'is-closing');
  dom.brushEditName.value = custom.name;
  dom.brushEditMinWidth.value = String(Math.round(custom.minWidth * 100));
  dom.brushEditCurve.value = String(custom.pressureCurve);
  dom.brushEditGrain.value = String(Math.round(custom.grain * 100));
  dom.brushEditTaperStart.value = String(Math.round(custom.taperStart * 100));
  dom.brushEditTaperEnd.value = String(Math.round(custom.taperEnd * 100));
  dom.brushEditBlend.value = custom.blend;
  for (const button of $$('button[data-tip]', dom.brushEditTip)) {
    button.classList.toggle('active', button.dataset.tip === custom.tip);
  }
  updateBrushEditorLabels();
  updateBrushEditorPreview();
  requestAnimationFrame(() => dom.brushEditName.focus({ preventScroll: true }));
}

function saveBrushEditor() {
  if (!brushEditDraft || !brushEditId) return;
  syncBrushEditorDraft();
  const custom = settings.customBrushes.find((brush) => brush.id === brushEditId);
  if (!custom) {
    closeBrushEditorOverlay();
    return;
  }
  const name = brushEditDraft.name || uniqueBrushName(custom.name);
  custom.name = name.slice(0, 24);
  custom.minWidth = brushEditDraft.minWidth;
  custom.pressureCurve = brushEditDraft.pressureCurve;
  custom.grain = brushEditDraft.grain;
  custom.tip = brushEditDraft.tip;
  custom.taperStart = brushEditDraft.taperStart;
  custom.taperEnd = brushEditDraft.taperEnd;
  custom.blend = brushEditDraft.blend;
  // Keep the stored defaults in step with the saved definition.
  const instance = settings.tools[custom.id] || {};
  custom.defaultSize = instance.size ?? custom.defaultSize;
  custom.defaultOpacity = instance.opacity ?? custom.defaultOpacity;
  custom.defaultSmoothing = instance.smoothing ?? custom.defaultSmoothing;
  scheduleSettingsSave();
  buildBrushBar();
  updateBrushUI();
  closeBrushEditorOverlay(() => {
    if (activeTab === 'brush') refreshInspectorTab();
    toast(`已保存自制笔刷「${custom.name}」`, 1800);
  });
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

function renderQuickRecentColors() {
  if (!dom.quickRecentColors) return;
  dom.quickRecentColors.replaceChildren();
  const colors = settings.recentColors.slice(0, 4);
  for (const color of colors) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'quick-recent-dot';
    button.style.background = color;
    button.title = color;
    button.setAttribute('aria-label', `最近使用颜色 ${color}`);
    button.addEventListener('click', () => applyColor(color, { recent: true }));
    dom.quickRecentColors.append(button);
  }
  dom.quickRecentColors.classList.toggle('hidden', colors.length === 0);
}

function updateColorUI() {
  const current = settings.color.toUpperCase();
  dom.quickColorSwatch.style.background = current;
  dom.bigSwatch.style.background = current;
  dom.colorHex.textContent = current;
  if (dom.colorPicker.value.toUpperCase() !== current) dom.colorPicker.value = current;
  const rgb = hexToRgb(current);
  if (dom.rgbR) {
    dom.rgbR.value = String(rgb.r);
    dom.rgbG.value = String(rgb.g);
    dom.rgbB.value = String(rgb.b);
    dom.rgbRValue.textContent = String(rgb.r);
    dom.rgbGValue.textContent = String(rgb.g);
    dom.rgbBValue.textContent = String(rgb.b);
  }
  if (colorWheel) colorWheel.setColor(current);
  for (const swatch of $$('.swatch', dom.palette)) {
    swatch.classList.toggle('active', swatch.dataset.color === current);
  }
  renderRecentColors();
  renderQuickRecentColors();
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

function setEyedropperActive(next) {
  if (next && imageSelectMode) setImageSelectMode(false);
  eyedropperActive = !!next;
  dom.quickEyedropper.classList.toggle('active', eyedropperActive);
  dom.quickEyedropper.setAttribute('aria-pressed', eyedropperActive ? 'true' : 'false');
  dom.stage.classList.toggle('eyedropper-active', eyedropperActive);
  if (eyedropperActive) hideCursorRing();
}

function toggleEyedropper() {
  if (!note || mode !== 'idle') return;
  const next = !eyedropperActive;
  setEyedropperActive(next);
  if (next) toast('吸管：点画布任意位置取色', 1800);
}

function sampleEyedropperAt(point) {
  if (!note) return;
  ensureDisplay();
  const hex = renderer.pickColor(point.x, point.y);
  applyColor(hex, { recent: true });
  setEyedropperActive(false);
  toast(`已取色 ${hex}`, 1500);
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
    name.title = `${current.name} · ${current.strokes.length} 笔${current.fills && current.fills.length ? ` · ${current.fills.length} 处填充` : ''}${current.images && current.images.length ? ` · ${current.images.length} 张图片` : ''}`;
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
  if (selectedImageRef || selectionGroup || cropState) clearSelectionState();
  updateLayerUI();
  scheduleSave(450, { silent: true });
}

function afterLayerMutation() {
  if (!note) return;
  note.updatedAt = Date.now();
  updateLayerUI();
  validateImageSelection();
  markDisplayDirty();
  scheduleSave();
  requestFillPreload();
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
    })),
    fills: (source.fills || []).map((fill) => ({ ...fill, id: makeId('fill') })),
    images: (source.images || []).map((image) => ({ ...image, id: makeId('image') }))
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
  requestFillPreload();
}

const IMAGE_MAX_EDGE = 1600;
const IMAGE_MAX_DATA_CHARS = 20_000_000;

function decodeImageFile(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('图片解码失败'));
    };
    img.src = url;
  });
}

/**
 * Read a picked photo/file, orient it through the browser's image decoder,
 * cap its resolution, and re-encode to a compact data URL. Re-encoding also
 * normalizes HEIC/HEIF from the iPad photo library into a format every layer
 * renderer and backup understands.
 */
async function prepareInsertedImage(file) {
  const img = await decodeImageFile(file);
  const naturalW = img.naturalWidth || img.width;
  const naturalH = img.naturalHeight || img.height;
  if (!naturalW || !naturalH) throw new Error('图片尺寸无效');
  const fit = Math.min(1, IMAGE_MAX_EDGE / naturalW, IMAGE_MAX_EDGE / naturalH);
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(naturalW * fit));
  canvas.height = Math.max(1, Math.round(naturalH * fit));
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  const type = String(file.type || '').toLowerCase();
  const keepAlpha = type === 'image/png' || type === 'image/webp' || type === 'image/gif' || type === 'image/svg+xml';
  if (!keepAlpha) {
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  let data = keepAlpha ? canvas.toDataURL('image/png') : canvas.toDataURL('image/jpeg', 0.9);
  if (data.length > IMAGE_MAX_DATA_CHARS) {
    // Very large/PNG-heavy input: flatten to a white-backed JPEG as a fallback.
    ctx.globalCompositeOperation = 'destination-over';
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.globalCompositeOperation = 'source-over';
    data = canvas.toDataURL('image/jpeg', 0.82);
  }
  if (!data.startsWith('data:image/') || data.length > IMAGE_MAX_DATA_CHARS) {
    throw new Error('图片过大');
  }
  return { canvas, naturalW, naturalH, data };
}

function insertImageLayer(prepared) {
  if (!note || mode !== 'idle') return;
  const active = getActiveLayer(note);
  const index = active ? note.layers.indexOf(active) + 1 : note.layers.length;
  const previousActive = note.activeLayerId;
  const layer = createLayer(nextImageLayerName(note));
  const cssW = renderer.cssW || stageRect.width || window.innerWidth || 900;
  const cssH = renderer.cssH || stageRect.height || window.innerHeight || 700;
  const maxW = Math.max(120, cssW * 0.68);
  const maxH = Math.max(120, cssH * 0.62);
  let scale = Math.min(1, maxW / prepared.naturalW, maxH / prepared.naturalH);
  const longest = Math.max(prepared.naturalW, prepared.naturalH);
  if (longest * scale < 160) {
    scale = Math.min(160 / longest, maxW / prepared.naturalW, maxH / prepared.naturalH);
  }
  // Screen target -> world size at the current zoom, centred on what the user
  // is looking at right now.
  const width = (prepared.naturalW * scale) / camera.zoom;
  const height = (prepared.naturalH * scale) / camera.zoom;
  const image = {
    id: makeId('image'),
    x: camera.x - width / 2,
    y: camera.y - height / 2,
    width,
    height,
    data: prepared.data
  };
  layer.images.push(image);
  registerFillImage(image, prepared.canvas);
  note.layers.splice(index, 0, layer);
  note.activeLayerId = layer.id;
  note.updatedAt = Date.now();
  pushHistory({
    label: '插入图片',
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
  selectImageObject(layer, image);
  toast(`已插入图片「${layer.name}」· 拖动移动，四角等比、四边拉伸、上方旋转；下方工具条可裁剪`, 3600);
}

async function insertImageFromFile(file) {
  if (!file || !note || mode !== 'idle') return;
  const type = String(file.type || '').toLowerCase();
  const looksLikeImage = type.startsWith('image/') || /\.(png|jpe?g|webp|gif|heic|heif|bmp|tiff?|avif)$/i.test(file.name || '');
  if (!looksLikeImage) {
    toast('请选择图片文件（JPG、PNG、HEIC 等）');
    return;
  }
  if (file.size > 80_000_000) {
    toast('图片文件太大（上限约 80 MB），请先缩小一点');
    return;
  }
  if (dom.btnInsertImage) dom.btnInsertImage.disabled = true;
  try {
    const prepared = await prepareInsertedImage(file);
    if (!note || mode !== 'idle') return;
    insertImageLayer(prepared);
  } catch (error) {
    console.warn('插入图片失败', error);
    toast('无法读取这张图片，请换一张 JPG / PNG 图片再试', 3600);
  } finally {
    if (dom.btnInsertImage) dom.btnInsertImage.disabled = false;
    if (dom.imagePicker) dom.imagePicker.value = '';
  }
}

/* ------------------------------------------------------------------ */
/* Image selection & transform                                         */
/* ------------------------------------------------------------------ */

﻿function getSelectedImageEntry() {
  if (!note || !selectedImageRef) return null;
  const layer = getLayer(note, selectedImageRef.layerId);
  if (!layer) return null;
  const image = (layer.images || []).find((item) => item.id === selectedImageRef.imageId);
  return image ? { layer, image } : null;
}

function imageInsidePoint(image, world) {
  const cx = image.x + image.width / 2;
  const cy = image.y + image.height / 2;
  const rotation = -(Number.isFinite(image.rotation) ? image.rotation : 0);
  const dx = world.x - cx;
  const dy = world.y - cy;
  const cos = Math.cos(rotation);
  const sin = Math.sin(rotation);
  const lx = dx * cos - dy * sin;
  const ly = dx * sin + dy * cos;
  return Math.abs(lx) <= image.width / 2 && Math.abs(ly) <= image.height / 2;
}

function hitTestImageAt(world) {
  if (!note) return null;
  for (let li = note.layers.length - 1; li >= 0; li--) {
    const layer = note.layers[li];
    if (!layer.visible || layer.opacity <= 0.001) continue;
    const images = layer.images || [];
    for (let ii = images.length - 1; ii >= 0; ii--) {
      if (imageInsidePoint(images[ii], world)) return { layer, image: images[ii] };
    }
  }
  return null;
}

function getSelectionGroupEntries() {
  if (!note || !selectionGroup || !Array.isArray(selectionGroup.items)) return [];
  const entries = [];
  for (const item of selectionGroup.items) {
    const layer = getLayer(note, item.layerId);
    if (!layer || !layer.visible) continue;
    if (item.kind === 'image') {
      const image = (layer.images || []).find((entry) => entry.id === item.imageId);
      if (image) entries.push({ kind: 'image', layer, layerId: layer.id, image, imageId: image.id });
    } else if (item.kind === 'stroke') {
      const stroke = (layer.strokes || []).find((entry) => entry.id === item.strokeId);
      if (stroke) entries.push({ kind: 'stroke', layer, layerId: layer.id, stroke, strokeId: stroke.id });
    }
  }
  return entries;
}

function selectionGroupBounds() {
  let bounds = null;
  for (const entry of getSelectionGroupEntries()) {
    const itemBounds = entry.kind === 'image' ? imageBounds(entry.image) : strokePointBounds(entry.stroke);
    if (itemBounds) bounds = unionBounds(bounds, itemBounds);
  }
  return bounds;
}

function selectionCounts(entries) {
  let strokes = 0;
  let images = 0;
  for (const entry of entries) {
    if (entry.kind === 'image') images += 1;
    else strokes += 1;
  }
  return { strokes, images };
}

function clearSelectionState() {
  selectedImageRef = null;
  selectionGroup = null;
  cropState = null;
  cropDrag = null;
  marquee = null;
  lasso = null;
  imageDrag = null;
  if (dom.selectionMarquee) dom.selectionMarquee.classList.add('hidden');
  hideLassoPath();
  updateImageSelectionUI();
}

function cancelTransientSelectionDrags() {
  if (imageDrag) endImageDrag(null, true);
  if (cropDrag) endCropDrag(null, true);
  if (lasso) endLasso(null, true);
  if (marquee) endMarquee(null, true);
}

function setSelectionItems(items) {
  selectedImageRef = null;
  selectionGroup = null;
  cropState = null;
  cropDrag = null;
  marquee = null;
  lasso = null;
  imageDrag = null;
  hideLassoPath();
  if (!items || !items.length) {
    updateImageSelectionUI();
    return;
  }
  if (items.length === 1 && items[0].kind === 'image') {
    selectedImageRef = { layerId: items[0].layerId, imageId: items[0].imageId };
  } else {
    selectionGroup = { items: items.map((item) => ({ ...item })) };
  }
  imageSelectMode = true;
  dom.stage.classList.add('select-mode');
  updateImageSelectionUI();
  updateToolRail();
}

function updateSelectionGroupUI() {
  const root = dom.selectionGroup;
  const frame = dom.selectionGroupFrame;
  if (!root || !frame) return;
  if (!imageSelectMode || selectedImageRef || cropState || !selectionGroup) {
    root.classList.add('hidden');
    return;
  }
  const bounds = selectionGroupBounds();
  if (!bounds) {
    root.classList.add('hidden');
    return;
  }
  const zoom = camera.zoom;
  const x = (bounds[0] - camera.x) * zoom + renderer.cssW / 2;
  const y = (bounds[1] - camera.y) * zoom + renderer.cssH / 2;
  const width = (bounds[2] - bounds[0]) * zoom;
  const height = (bounds[3] - bounds[1]) * zoom;
  root.classList.remove('hidden');
  frame.style.left = `${x}px`;
  frame.style.top = `${y}px`;
  frame.style.width = `${Math.max(1, width)}px`;
  frame.style.height = `${Math.max(1, height)}px`;
  if (dom.selectionGroupLabel) {
    const entries = getSelectionGroupEntries();
    const { strokes, images } = selectionCounts(entries);
    dom.selectionGroupLabel.textContent = `已选 ${entries.length} 项${images ? ` · ${images} 张图片` : ''}${strokes ? ` · ${strokes} 笔` : ''}`;
  }
}

function updateSelectionToolbar() {
  const bar = dom.selectionToolbar;
  if (!bar) return;
  const show = imageSelectMode;
  if (!show) {
    bar.classList.add('hidden');
    return;
  }
  bar.classList.remove('hidden');
  const cropping = !!cropState;
  dom.btnCropApply?.classList.toggle('hidden', !cropping);
  dom.btnCropCancel?.classList.toggle('hidden', !cropping);
  dom.btnSelectRect?.classList.toggle('hidden', cropping);
  dom.btnSelectLasso?.classList.toggle('hidden', cropping);
  dom.btnSelectRect?.classList.toggle('active', settings.selectionShape !== 'lasso');
  dom.btnSelectLasso?.classList.toggle('active', settings.selectionShape === 'lasso');
  dom.btnSelectRect?.setAttribute('aria-pressed', settings.selectionShape !== 'lasso' ? 'true' : 'false');
  dom.btnSelectLasso?.setAttribute('aria-pressed', settings.selectionShape === 'lasso' ? 'true' : 'false');
  dom.btnCropImage?.classList.toggle('hidden', cropping || !(selectedImageRef && !selectionGroup));
  dom.btnDeselect?.classList.toggle('hidden', cropping);
  if (!dom.selectionStatus) return;
  if (cropping) {
    dom.selectionStatus.textContent = '裁剪：拖动四角调整保留区域';
  } else if (selectedImageRef) {
    dom.selectionStatus.textContent = '图片：拖动移动 · 四角等比缩放 · 四边拉伸 · 上方圆点旋转';
  } else if (selectionGroup) {
    const entries = getSelectionGroupEntries();
    const { strokes, images } = selectionCounts(entries);
    dom.selectionStatus.textContent = `已选 ${entries.length} 项${images ? `（${images} 张图片` : '（'}${images && strokes ? '，' : ''}${strokes ? `${strokes} 笔` : ''}）· 拖动选区移动`;
  } else {
    dom.selectionStatus.textContent = settings.selectionShape === 'lasso'
      ? '自由套索：在空白处拖动，圈住笔迹或图片'
      : '矩形框选：在空白处拖动，框住笔迹或图片';
  }
}

function updateImageSelectionUI() {
  const root = dom.imageSelection;
  const frame = dom.imageSelectionFrame;
  const cropBox = dom.imageCropBox;
  if (root && frame) {
    const entry = imageSelectMode ? getSelectedImageEntry() : null;
    if (!entry || !entry.layer.visible) {
      root.classList.add('hidden');
      root.classList.remove('is-cropping');
      if (cropBox) cropBox.classList.add('hidden');
    } else {
      const { image } = entry;
      const zoom = camera.zoom;
      const width = image.width * zoom;
      const height = image.height * zoom;
      const cx = (image.x + image.width / 2 - camera.x) * zoom + renderer.cssW / 2;
      const cy = (image.y + image.height / 2 - camera.y) * zoom + renderer.cssH / 2;
      root.classList.remove('hidden');
      frame.style.left = `${cx - width / 2}px`;
      frame.style.top = `${cy - height / 2}px`;
      frame.style.width = `${Math.max(1, width)}px`;
      frame.style.height = `${Math.max(1, height)}px`;
      frame.style.transform = `rotate(${Number.isFinite(image.rotation) ? image.rotation : 0}rad)`;
      const cropping = !!cropState && cropState.imageId === image.id && cropState.layerId === entry.layer.id;
      root.classList.toggle('is-cropping', cropping);
      if (cropBox) {
        cropBox.classList.toggle('hidden', !cropping);
        if (cropping) {
          const rect = cropState.rect;
          cropBox.style.left = `${rect.x * 100}%`;
          cropBox.style.top = `${rect.y * 100}%`;
          cropBox.style.width = `${rect.w * 100}%`;
          cropBox.style.height = `${rect.h * 100}%`;
        }
      }
    }
  }
  updateSelectionGroupUI();
  updateSelectionToolbar();
}

function validateImageSelection() {
  const selectedEntry = getSelectedImageEntry();
  if (selectedImageRef && (!selectedEntry || !selectedEntry.layer.visible)) {
    selectedImageRef = null;
    imageDrag = null;
  }
  if (selectionGroup) {
    const items = getSelectionGroupEntries().map((entry) => (
      entry.kind === 'image'
        ? { kind: 'image', layerId: entry.layer.id, imageId: entry.image.id }
        : { kind: 'stroke', layerId: entry.layer.id, strokeId: entry.stroke.id }
    ));
    if (!items.length) {
      selectionGroup = null;
      imageDrag = null;
    } else if (items.length !== selectionGroup.items.length) {
      selectionGroup = { items };
    }
  }
  if (cropState) {
    const entry = getSelectedImageEntry();
    if (!entry || entry.image.id !== cropState.imageId || entry.layer.id !== cropState.layerId) {
      cropState = null;
      cropDrag = null;
    }
  }
  if (marquee && !imageSelectMode) marquee = null;
  if (lasso && !imageSelectMode) {
    lasso = null;
    hideLassoPath();
  }
  updateImageSelectionUI();
}

function setImageSelectMode(next) {
  const active = !!next;
  if (active) {
    if (!note || mode !== 'idle') return;
    if (eyedropperActive) setEyedropperActive(false);
    if (draw) clearShapeTimer(draw);
    hideCursorRing();
  } else {
    imageDrag = null;
    marquee = null;
    lasso = null;
    cropDrag = null;
    cropState = null;
    if (dom.selectionMarquee) dom.selectionMarquee.classList.add('hidden');
    hideLassoPath();
  }
  imageSelectMode = active;
  dom.stage.classList.toggle('select-mode', imageSelectMode);
  if (imageSelectMode) ensureDisplay();
  updateImageSelectionUI();
  updateToolRail();
}

function selectImageObject(layer, image) {
  if (!note || !layer || !image || mode !== 'idle') return;
  selectedImageRef = { layerId: layer.id, imageId: image.id };
  selectionGroup = null;
  cropState = null;
  cropDrag = null;
  marquee = null;
  lasso = null;
  imageDrag = null;
  imageSelectMode = true;
  dom.stage.classList.add('select-mode');
  hideCursorRing();
  if (note.activeLayerId !== layer.id) {
    note.activeLayerId = layer.id;
    updateLayerUI();
    scheduleSave(450, { silent: true });
  }
  updateImageSelectionUI();
  updateToolRail();
}

function snapshotImageState(image) {
  return {
    x: image.x,
    y: image.y,
    width: image.width,
    height: image.height,
    rotation: Number.isFinite(image.rotation) ? image.rotation : 0
  };
}

function restoreImageState(image, state) {
  image.x = state.x;
  image.y = state.y;
  image.width = state.width;
  image.height = state.height;
  image.rotation = state.rotation;
}

function beginImageDrag(kind, event, layer, image, world) {
  refreshStageRect();
  const center = { x: image.x + image.width / 2, y: image.y + image.height / 2 };
  const vx = world.x - center.x;
  const vy = world.y - center.y;
  const rotation = Number.isFinite(image.rotation) ? image.rotation : 0;
  const cos = Math.cos(-rotation);
  const sin = Math.sin(-rotation);
  imageDrag = {
    kind,
    pointerId: event.pointerId,
    layerId: layer.id,
    image,
    before: snapshotImageState(image),
    startWorld: { x: world.x, y: world.y },
    center,
    rotation,
    startLocal: { x: vx * cos - vy * sin, y: vx * sin + vy * cos },
    startDistance: Math.hypot(vx, vy),
    startAngle: Math.atan2(vy, vx),
    moved: false
  };
}

function snapshotGroupDragItems(entries) {
  return entries.map((entry) => (
    entry.kind === 'image'
      ? { kind: 'image', image: entry.image, before: snapshotImageState(entry.image) }
      : { kind: 'stroke', stroke: entry.stroke, before: entry.stroke.points.slice() }
  ));
}

function applyGroupDragSnapshot(snapshotItems) {
  for (const item of snapshotItems) {
    if (item.kind === 'image') {
      restoreImageState(item.image, item.state);
    } else {
      item.stroke.points = item.points.slice();
      invalidateStrokeRenderCache(item.stroke);
    }
  }
}

function beginGroupMoveDrag(event) {
  if (!note || mode !== 'idle') return false;
  if (imageDrag || cropState) return false;
  const entries = getSelectionGroupEntries();
  if (!entries.length) return false;
  refreshStageRect();
  const point = localPointFromEvent(event);
  const world = screenToWorld(camera, point.x, point.y, renderer.cssW, renderer.cssH);
  imageDrag = {
    kind: 'group-move',
    pointerId: event.pointerId,
    startWorld: { x: world.x, y: world.y },
    items: snapshotGroupDragItems(entries),
    moved: false
  };
  return true;
}

function onSelectionGroupPointerDown(event) {
  if (!note || mode !== 'idle' || !imageSelectMode || imageDrag || cropState) return;
  if (event.pointerType === 'mouse' && event.button !== 0) return;
  event.preventDefault();
  event.stopPropagation();
  if (!beginGroupMoveDrag(event)) return;
  try {
    dom.selectionGroupFrame.setPointerCapture(event.pointerId);
  } catch {
    // Window-level pointer events still finish the move.
  }
}

function updateImageDrag(event) {
  const d = imageDrag;
  if (!d || event.pointerId !== d.pointerId || !note) return false;
  refreshStageRect();
  const point = localPointFromEvent(event);
  const world = screenToWorld(camera, point.x, point.y, renderer.cssW, renderer.cssH);
  if (d.kind === 'group-move') {
    const dx = world.x - d.startWorld.x;
    const dy = world.y - d.startWorld.y;
    if (Math.abs(dx) < 1e-6 && Math.abs(dy) < 1e-6 && !d.moved) return false;
    d.moved = true;
    for (const item of d.items) {
      if (item.kind === 'image') {
        item.image.x = item.before.x + dx;
        item.image.y = item.before.y + dy;
      } else {
        const points = item.stroke.points;
        const before = item.before;
        for (let i = 0; i + 2 < points.length; i += 3) {
          points[i] = before[i] + dx;
          points[i + 1] = before[i + 1] + dy;
        }
        invalidateStrokeRenderCache(item.stroke);
      }
    }
    note.updatedAt = Date.now();
    displayDirty = true;
    requestFrame();
    updateImageSelectionUI();
    return true;
  }
  const image = d.image;
  const before = d.before;
  let changed = false;
  if (d.kind === 'move') {
    const nx = before.x + (world.x - d.startWorld.x);
    const ny = before.y + (world.y - d.startWorld.y);
    if (Math.abs(nx - image.x) > 1e-6 || Math.abs(ny - image.y) > 1e-6) changed = true;
    image.x = nx;
    image.y = ny;
  } else if (d.kind === 'scale' || d.kind === 'scale-x' || d.kind === 'scale-y') {
    const vx = world.x - d.center.x;
    const vy = world.y - d.center.y;
    const cos = Math.cos(-d.rotation);
    const sin = Math.sin(-d.rotation);
    const localX = vx * cos - vy * sin;
    const localY = vx * sin + vy * cos;
    const zoom = camera.zoom || 1;
    let width = before.width;
    let height = before.height;
    if (d.kind === 'scale') {
      const dist = Math.hypot(vx, vy);
      if (d.startDistance > 1e-4 && dist > 1e-4) {
        const minDim = Math.min(before.width, before.height);
        const maxDim = Math.max(before.width, before.height);
        const minScale = Math.min(1, (20 / zoom) / Math.max(1e-4, minDim));
        const maxScale = Math.max(1, (14000 / zoom) / Math.max(1e-4, maxDim));
        const ratio = clamp(dist / d.startDistance, minScale, maxScale);
        width = before.width * ratio;
        height = before.height * ratio;
      }
    } else if (d.kind === 'scale-x') {
      const start = Math.abs(d.startLocal.x);
      if (start > 1e-4) {
        const minScale = Math.min(1, (20 / zoom) / Math.max(1e-4, before.width));
        const maxScale = Math.max(1, (14000 / zoom) / Math.max(1e-4, before.width));
        const ratio = clamp(Math.abs(localX) / start, minScale, maxScale);
        width = before.width * ratio;
      }
    } else {
      const start = Math.abs(d.startLocal.y);
      if (start > 1e-4) {
        const minScale = Math.min(1, (20 / zoom) / Math.max(1e-4, before.height));
        const maxScale = Math.max(1, (14000 / zoom) / Math.max(1e-4, before.height));
        const ratio = clamp(Math.abs(localY) / start, minScale, maxScale);
        height = before.height * ratio;
      }
    }
    if (Math.abs(width - image.width) > 1e-6 || Math.abs(height - image.height) > 1e-6) changed = true;
    image.width = width;
    image.height = height;
    image.x = d.center.x - width / 2;
    image.y = d.center.y - height / 2;
  } else if (d.kind === 'rotate') {
    const angle = Math.atan2(world.y - d.center.y, world.x - d.center.x);
    const rotation = before.rotation + (angle - d.startAngle);
    if (Math.abs(rotation - image.rotation) > 1e-6) changed = true;
    image.rotation = rotation;
  }
  if (!changed) return false;
  d.moved = true;
  note.updatedAt = Date.now();
  displayDirty = true;
  requestFrame();
  updateImageSelectionUI();
  return true;
}

function endImageDrag(event = null, isCancel = false) {
  const d = imageDrag;
  if (!d) return false;
  if (!isCancel && event) updateImageDrag(event);
  if (d.kind === 'group-move') {
    const beforeSnapshot = d.items.map((item) => (
      item.kind === 'image'
        ? { kind: 'image', image: item.image, state: item.before }
        : { kind: 'stroke', stroke: item.stroke, points: item.before.slice() }
    ));
    const afterSnapshot = d.items.map((item) => (
      item.kind === 'image'
        ? { kind: 'image', image: item.image, state: snapshotImageState(item.image) }
        : { kind: 'stroke', stroke: item.stroke, points: item.stroke.points.slice() }
    ));
    imageDrag = null;
    if (isCancel) {
      applyGroupDragSnapshot(beforeSnapshot);
      note.updatedAt = Date.now();
      displayDirty = true;
      requestFrame();
      updateImageSelectionUI();
    } else if (d.moved) {
      pushHistory({
        label: '移动选区',
        undo: () => applyGroupDragSnapshot(beforeSnapshot),
        redo: () => applyGroupDragSnapshot(afterSnapshot)
      });
      afterHistoryChange();
    } else {
      updateImageSelectionUI();
    }
    return true;
  }
  const after = snapshotImageState(d.image);
  imageDrag = null;
  if (isCancel) {
    restoreImageState(d.image, d.before);
    note.updatedAt = Date.now();
    displayDirty = true;
    requestFrame();
    updateImageSelectionUI();
  } else if (d.moved) {
    const before = d.before;
    const label = d.kind === 'move'
      ? '移动图片'
      : d.kind === 'rotate'
        ? '旋转图片'
        : d.kind === 'scale'
          ? '缩放图片'
          : '拉伸图片';
    pushHistory({
      label,
      undo: () => restoreImageState(d.image, before),
      redo: () => restoreImageState(d.image, after)
    });
    afterHistoryChange();
  } else {
    updateImageSelectionUI();
  }
  return true;
}

function onImageSelectionPointerDown(event) {
  if (!note || mode !== 'idle' || !imageSelectMode || imageDrag || cropDrag) return;
  if (event.pointerType === 'mouse' && event.button !== 0) return;
  if (cropState) {
    const cropTarget = event.target instanceof Element ? event.target.closest('[data-crop-handle]') : null;
    if (!cropTarget) return;
    event.preventDefault();
    event.stopPropagation();
    startCropDrag(cropTarget.dataset.cropHandle, event);
    return;
  }
  const entry = getSelectedImageEntry();
  if (!entry) return;
  const target = event.target instanceof Element ? event.target.closest('[data-image-handle]') : null;
  const handle = target ? target.dataset.imageHandle : 'move';
  let kind = 'move';
  if (handle === 'rotate') kind = 'rotate';
  else if (handle === 'nw' || handle === 'ne' || handle === 'se' || handle === 'sw') kind = 'scale';
  else if (handle === 'e' || handle === 'w') kind = 'scale-x';
  else if (handle === 'n' || handle === 's') kind = 'scale-y';
  event.preventDefault();
  event.stopPropagation();
  refreshStageRect();
  const point = localPointFromEvent(event);
  const world = screenToWorld(camera, point.x, point.y, renderer.cssW, renderer.cssH);
  beginImageDrag(kind, event, entry.layer, entry.image, world);
  try {
    dom.imageSelectionFrame.setPointerCapture(event.pointerId);
  } catch {
    // Window-level pointer events still finish the transform.
  }
}

/* ------------------------------------------------------------------ */
/* Marquee selection (strokes + images)                                */
/* ------------------------------------------------------------------ */

function segmentIntersectsRect(x1, y1, x2, y2, rect) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  let t0 = 0;
  let t1 = 1;
  const p = [-dx, dx, -dy, dy];
  const q = [x1 - rect[0], rect[2] - x1, y1 - rect[1], rect[3] - y1];
  for (let i = 0; i < 4; i++) {
    if (Math.abs(p[i]) < 1e-9) {
      if (q[i] < 0) return false;
    } else {
      const ratio = q[i] / p[i];
      if (p[i] < 0) t0 = Math.max(t0, ratio);
      else t1 = Math.min(t1, ratio);
      if (t0 > t1) return false;
    }
  }
  return true;
}

function strokeIntersectsRect(stroke, rect) {
  if (!stroke || !Array.isArray(stroke.points) || stroke.points.length < 3) return false;
  const bounds = strokePointBounds(stroke);
  if (!bounds || !boundsIntersect(bounds, rect)) return false;
  const points = stroke.points;
  for (let i = 0; i + 2 < points.length; i += 3) {
    if (points[i] >= rect[0] && points[i] <= rect[2] && points[i + 1] >= rect[1] && points[i + 1] <= rect[3]) return true;
  }
  for (let i = 0; i + 5 < points.length; i += 3) {
    if (segmentIntersectsRect(points[i], points[i + 1], points[i + 3], points[i + 4], rect)) return true;
  }
  return false;
}

function collectMarqueeItems(rect) {
  const items = [];
  if (!note) return items;
  for (const layer of note.layers) {
    if (!layer.visible || layer.opacity <= 0.001) continue;
    for (const stroke of layer.strokes) {
      if (strokeIntersectsRect(stroke, rect)) items.push({ kind: 'stroke', layerId: layer.id, strokeId: stroke.id });
    }
    for (const image of layer.images || []) {
      if (boundsIntersect(imageBounds(image), rect)) items.push({ kind: 'image', layerId: layer.id, imageId: image.id });
    }
  }
  return items;
}

function startMarquee(event, point) {
  refreshStageRect();
  const world = screenToWorld(camera, point.x, point.y, renderer.cssW, renderer.cssH);
  marquee = {
    pointerId: event.pointerId,
    startX: point.x,
    startY: point.y,
    startWorld: { x: world.x, y: world.y },
    currentWorld: { x: world.x, y: world.y },
    moved: false
  };
}

function updateMarquee(event, pointOverride = null) {
  const m = marquee;
  if (!m || event.pointerId !== m.pointerId) return false;
  const point = pointOverride || localPointFromEvent(event);
  const world = screenToWorld(camera, point.x, point.y, renderer.cssW, renderer.cssH);
  m.currentWorld = { x: world.x, y: world.y };
  const dx = point.x - m.startX;
  const dy = point.y - m.startY;
  if (!m.moved) {
    if (Math.hypot(dx, dy) < 4) return false;
    m.moved = true;
    selectedImageRef = null;
    selectionGroup = null;
    cropState = null;
    cropDrag = null;
    imageDrag = null;
    updateImageSelectionUI();
  }
  const x = Math.min(m.startX, point.x);
  const y = Math.min(m.startY, point.y);
  if (dom.selectionMarquee) {
    dom.selectionMarquee.classList.remove('hidden');
    dom.selectionMarquee.style.left = `${x}px`;
    dom.selectionMarquee.style.top = `${y}px`;
    dom.selectionMarquee.style.width = `${Math.max(1, Math.abs(dx))}px`;
    dom.selectionMarquee.style.height = `${Math.max(1, Math.abs(dy))}px`;
  }
  return true;
}

function endMarquee(event, isCancel = false) {
  const m = marquee;
  if (!m) return false;
  if (!isCancel && event) updateMarquee(event);
  const moved = m.moved;
  const endWorld = { ...m.currentWorld };
  marquee = null;
  if (dom.selectionMarquee) dom.selectionMarquee.classList.add('hidden');
  if (isCancel) {
    updateImageSelectionUI();
    return true;
  }
  if (!moved) {
    clearSelectionState();
    setImageSelectMode(false);
    return true;
  }
  const rect = [
    Math.min(m.startWorld.x, endWorld.x),
    Math.min(m.startWorld.y, endWorld.y),
    Math.max(m.startWorld.x, endWorld.x),
    Math.max(m.startWorld.y, endWorld.y)
  ];
  const items = collectMarqueeItems(rect);
  if (items.length) {
    setSelectionItems(items);
  } else {
    selectedImageRef = null;
    selectionGroup = null;
    updateImageSelectionUI();
    toast('选区内没有笔迹或图片', 1800);
  }
  return true;
}

/* ------------------------------------------------------------------ */
/* Freehand lasso selection                                            */
/* ------------------------------------------------------------------ */

function hideLassoPath() {
  if (dom.selectionLasso) dom.selectionLasso.classList.add('hidden');
  if (dom.selectionLassoPath) dom.selectionLassoPath.setAttribute('points', '');
}

function polygonBounds(polygon) {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of polygon) {
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }
  return [minX, minY, maxX, maxY];
}

function pointInPolygon(x, y, polygon) {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const xi = polygon[i].x;
    const yi = polygon[i].y;
    const xj = polygon[j].x;
    const yj = polygon[j].y;
    if (((yi > y) !== (yj > y)) && (x < ((xj - xi) * (y - yi)) / (yj - yi) + xi)) inside = !inside;
  }
  return inside;
}

function segmentCross(ax, ay, bx, by) {
  return ax * by - ay * bx;
}

function onSegment(ax, ay, bx, by, px, py) {
  return px >= Math.min(ax, bx) - 1e-7 && px <= Math.max(ax, bx) + 1e-7
    && py >= Math.min(ay, by) - 1e-7 && py <= Math.max(ay, by) + 1e-7;
}

function segmentsIntersect(a, b, c, d) {
  const o1 = segmentCross(b.x - a.x, b.y - a.y, c.x - a.x, c.y - a.y);
  const o2 = segmentCross(b.x - a.x, b.y - a.y, d.x - a.x, d.y - a.y);
  const o3 = segmentCross(d.x - c.x, d.y - c.y, a.x - c.x, a.y - c.y);
  const o4 = segmentCross(d.x - c.x, d.y - c.y, b.x - c.x, b.y - c.y);
  const eps = 1e-9;
  if (((o1 > eps && o2 < -eps) || (o1 < -eps && o2 > eps)) && ((o3 > eps && o4 < -eps) || (o3 < -eps && o4 > eps))) return true;
  if (Math.abs(o1) <= eps && onSegment(a.x, a.y, b.x, b.y, c.x, c.y)) return true;
  if (Math.abs(o2) <= eps && onSegment(a.x, a.y, b.x, b.y, d.x, d.y)) return true;
  if (Math.abs(o3) <= eps && onSegment(c.x, c.y, d.x, d.y, a.x, a.y)) return true;
  if (Math.abs(o4) <= eps && onSegment(c.x, c.y, d.x, d.y, b.x, b.y)) return true;
  return false;
}

function strokeIntersectsPolygon(stroke, polygon) {
  if (!stroke || !Array.isArray(stroke.points) || stroke.points.length < 3) return false;
  const bounds = strokePointBounds(stroke);
  if (!bounds || !boundsIntersect(bounds, polygonBounds(polygon))) return false;
  const points = stroke.points;
  for (let i = 0; i + 2 < points.length; i += 3) {
    if (pointInPolygon(points[i], points[i + 1], polygon)) return true;
  }
  for (let i = 0; i + 5 < points.length; i += 3) {
    const a = { x: points[i], y: points[i + 1] };
    const b = { x: points[i + 3], y: points[i + 4] };
    for (let k = 0; k < polygon.length; k++) {
      if (segmentsIntersect(a, b, polygon[k], polygon[(k + 1) % polygon.length])) return true;
    }
  }
  return false;
}

function imageCorners(image) {
  const cx = image.x + image.width / 2;
  const cy = image.y + image.height / 2;
  const rot = Number.isFinite(image.rotation) ? image.rotation : 0;
  const cos = Math.cos(rot);
  const sin = Math.sin(rot);
  const hw = image.width / 2;
  const hh = image.height / 2;
  return [
    { x: cx - hw * cos + hh * sin, y: cy - hw * sin - hh * cos },
    { x: cx + hw * cos + hh * sin, y: cy + hw * sin - hh * cos },
    { x: cx + hw * cos - hh * sin, y: cy + hw * sin + hh * cos },
    { x: cx - hw * cos - hh * sin, y: cy - hw * sin + hh * cos }
  ];
}

function imageIntersectsPolygon(image, polygon) {
  const corners = imageCorners(image);
  const cx = image.x + image.width / 2;
  const cy = image.y + image.height / 2;
  if (pointInPolygon(cx, cy, polygon)) return true;
  if (corners.some((corner) => pointInPolygon(corner.x, corner.y, polygon))) return true;
  if (polygon.some((point) => imageInsidePoint(image, point))) return true;
  for (let i = 0; i < polygon.length; i++) {
    const a = polygon[i];
    const b = polygon[(i + 1) % polygon.length];
    for (let k = 0; k < 4; k++) {
      if (segmentsIntersect(a, b, corners[k], corners[(k + 1) % 4])) return true;
    }
  }
  return false;
}

function collectLassoItems(polygon) {
  const items = [];
  if (!note || polygon.length < 3) return items;
  for (const layer of note.layers) {
    if (!layer.visible || layer.opacity <= 0.001) continue;
    for (const stroke of layer.strokes) {
      if (strokeIntersectsPolygon(stroke, polygon)) items.push({ kind: 'stroke', layerId: layer.id, strokeId: stroke.id });
    }
    for (const image of layer.images || []) {
      if (imageIntersectsPolygon(image, polygon)) items.push({ kind: 'image', layerId: layer.id, imageId: image.id });
    }
  }
  return items;
}

function startLasso(event, point) {
  refreshStageRect();
  const world = screenToWorld(camera, point.x, point.y, renderer.cssW, renderer.cssH);
  lasso = {
    pointerId: event.pointerId,
    points: [{ x: point.x, y: point.y }],
    startX: point.x,
    startY: point.y,
    lastX: point.x,
    lastY: point.y,
    movedDistance: 0,
    startWorld: { x: world.x, y: world.y },
    currentWorld: { x: world.x, y: world.y },
    moved: false
  };
}

function updateLasso(event) {
  const l = lasso;
  if (!l || event.pointerId !== l.pointerId) return false;
  const point = localPointFromEvent(event);
  const world = screenToWorld(camera, point.x, point.y, renderer.cssW, renderer.cssH);
  l.currentWorld = { x: world.x, y: world.y };
  const step = Math.hypot(point.x - l.lastX, point.y - l.lastY);
  if (step >= 2) {
    l.points.push({ x: point.x, y: point.y });
    l.lastX = point.x;
    l.lastY = point.y;
    l.movedDistance += step;
  }
  if (!l.moved && (l.movedDistance >= 4 || Math.hypot(point.x - l.startX, point.y - l.startY) >= 4)) {
    l.moved = true;
    selectedImageRef = null;
    selectionGroup = null;
    cropState = null;
    cropDrag = null;
    imageDrag = null;
    marquee = null;
    if (dom.selectionMarquee) dom.selectionMarquee.classList.add('hidden');
    updateImageSelectionUI();
  }
  if (l.moved && dom.selectionLasso && dom.selectionLassoPath) {
    dom.selectionLasso.classList.remove('hidden');
    dom.selectionLassoPath.setAttribute('points', l.points.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' '));
  }
  return l.moved;
}

function endLasso(event = null, isCancel = false) {
  const l = lasso;
  if (!l) return false;
  if (!isCancel && event) updateLasso(event);
  const moved = l.moved;
  const points = l.points.map((p) => ({ ...p }));
  lasso = null;
  hideLassoPath();
  if (isCancel) {
    updateImageSelectionUI();
    return true;
  }
  if (!moved) {
    clearSelectionState();
    setImageSelectMode(false);
    return true;
  }
  let area2 = 0;
  for (let i = 0; i < points.length; i++) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    area2 += a.x * b.y - b.x * a.y;
  }
  if (points.length < 3 || Math.abs(area2) / 2 < 25) {
    selectedImageRef = null;
    selectionGroup = null;
    updateImageSelectionUI();
    toast('套索范围太小，画一个大一点的圈', 1800);
    return true;
  }
  const polygon = points.map((p) => screenToWorld(camera, p.x, p.y, renderer.cssW, renderer.cssH));
  const items = collectLassoItems(polygon);
  if (items.length) {
    setSelectionItems(items);
  } else {
    selectedImageRef = null;
    selectionGroup = null;
    updateImageSelectionUI();
    toast('选区里没有笔迹或图片', 1800);
  }
  return true;
}

/* ------------------------------------------------------------------ */
/* Image crop                                                          */
/* ------------------------------------------------------------------ */

function imageLocalNormalized(image, world) {
  const cx = image.x + image.width / 2;
  const cy = image.y + image.height / 2;
  const rot = Number.isFinite(image.rotation) ? image.rotation : 0;
  const cos = Math.cos(-rot);
  const sin = Math.sin(-rot);
  const dx = world.x - cx;
  const dy = world.y - cy;
  const lx = dx * cos - dy * sin;
  const ly = dx * sin + dy * cos;
  return {
    u: lx / Math.max(1e-4, image.width) + 0.5,
    v: ly / Math.max(1e-4, image.height) + 0.5
  };
}

function beginCropMode() {
  if (!note || mode !== 'idle') return;
  if (!imageSelectMode || !selectedImageRef || selectionGroup) return;
  const entry = getSelectedImageEntry();
  if (!entry) return;
  cropState = { layerId: entry.layer.id, imageId: entry.image.id, rect: { x: 0, y: 0, w: 1, h: 1 } };
  cropDrag = null;
  imageDrag = null;
  updateImageSelectionUI();
  toast('裁剪：拖动四角调整保留区域，然后点「完成裁剪」', 2600);
}

function cancelCropMode() {
  if (!cropState) return;
  cropState = null;
  cropDrag = null;
  updateImageSelectionUI();
}

function startCropDrag(handle, event) {
  if (!cropState) return;
  refreshStageRect();
  cropDrag = {
    pointerId: event.pointerId,
    handle: String(handle || 'se'),
    startRect: { ...cropState.rect }
  };
  try {
    dom.imageSelectionFrame.setPointerCapture(event.pointerId);
  } catch {
    // Window-level pointer events still finish the crop adjustment.
  }
}

function updateCropDrag(event) {
  const d = cropDrag;
  if (!d || event.pointerId !== d.pointerId) return false;
  const entry = getSelectedImageEntry();
  if (!entry || !cropState) return false;
  refreshStageRect();
  const point = localPointFromEvent(event);
  const world = screenToWorld(camera, point.x, point.y, renderer.cssW, renderer.cssH);
  const local = imageLocalNormalized(entry.image, world);
  const u = clamp(local.u, 0, 1);
  const v = clamp(local.v, 0, 1);
  const minSize = 0.08;
  const start = d.startRect;
  let left = start.x;
  let top = start.y;
  let right = start.x + start.w;
  let bottom = start.y + start.h;
  const handle = d.handle;
  if (handle.includes('w')) left = clamp(u, 0, right - minSize);
  if (handle.includes('e')) right = clamp(u, left + minSize, 1);
  if (handle.includes('n')) top = clamp(v, 0, bottom - minSize);
  if (handle.includes('s')) bottom = clamp(v, top + minSize, 1);
  cropState.rect = { x: left, y: top, w: Math.max(minSize, right - left), h: Math.max(minSize, bottom - top) };
  updateImageSelectionUI();
  return true;
}

function endCropDrag(event = null, isCancel = false) {
  if (!cropDrag) return false;
  if (!isCancel && event) updateCropDrag(event);
  cropDrag = null;
  return true;
}

function applyImageStateWithData(image, state) {
  restoreImageState(image, state);
  image.data = state.data;
}

let cropApplying = false;

async function applyCropMode() {
  if (cropApplying || !cropState || !note || !selectedImageRef) return;
  const entry = getSelectedImageEntry();
  if (!entry) return;
  const rect = { ...cropState.rect };
  const image = entry.image;
  if (rect.w >= 0.999 && rect.h >= 0.999) {
    toast('裁剪范围没有变化', 1600);
    return;
  }
  cropApplying = true;
  if (dom.btnCropApply) dom.btnCropApply.disabled = true;
  try {
    const oldData = image.data;
    const beforeState = { ...snapshotImageState(image), data: oldData };
    const decoded = await new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('图片解码失败'));
      img.src = oldData;
    });
    if (!note || !cropState || !selectedImageRef || selectedImageRef.imageId !== image.id) return;
    const sx = Math.round(rect.x * decoded.naturalWidth);
    const sy = Math.round(rect.y * decoded.naturalHeight);
    const sw = Math.max(1, Math.min(decoded.naturalWidth - sx, Math.round(rect.w * decoded.naturalWidth)));
    const sh = Math.max(1, Math.min(decoded.naturalHeight - sy, Math.round(rect.h * decoded.naturalHeight)));
    const out = document.createElement('canvas');
    out.width = sw;
    out.height = sh;
    const ctx = out.getContext('2d');
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    const keepAlpha = oldData.startsWith('data:image/png') || oldData.startsWith('data:image/webp') || oldData.startsWith('data:image/gif');
    if (!keepAlpha) {
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, sw, sh);
    }
    ctx.drawImage(decoded, sx, sy, sw, sh, 0, 0, sw, sh);
    let newData = keepAlpha ? out.toDataURL('image/png') : out.toDataURL('image/jpeg', 0.92);
    if (newData.length > 20_000_000) {
      ctx.globalCompositeOperation = 'destination-over';
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, sw, sh);
      ctx.globalCompositeOperation = 'source-over';
      newData = out.toDataURL('image/jpeg', 0.82);
    }
    if (!newData.startsWith('data:image/') || newData.length > 20_000_000) throw new Error('裁剪结果过大');
    const cx = image.x + image.width / 2;
    const cy = image.y + image.height / 2;
    const rot = Number.isFinite(image.rotation) ? image.rotation : 0;
    const cos = Math.cos(rot);
    const sin = Math.sin(rot);
    const localCx = (rect.x + rect.w / 2 - 0.5) * image.width;
    const localCy = (rect.y + rect.h / 2 - 0.5) * image.height;
    const newWidth = image.width * rect.w;
    const newHeight = image.height * rect.h;
    image.width = newWidth;
    image.height = newHeight;
    image.x = cx + localCx * cos - localCy * sin - newWidth / 2;
    image.y = cy + localCx * sin + localCy * cos - newHeight / 2;
    image.rotation = rot;
    image.data = newData;
    const afterState = { ...snapshotImageState(image), data: newData };
    cropState = null;
    cropDrag = null;
    registerFillImage(image, out);
    pushHistory({
      label: '裁剪图片',
      undo: () => {
        applyImageStateWithData(image, beforeState);
        registerFillImage(image, decoded);
      },
      redo: () => {
        applyImageStateWithData(image, afterState);
        registerFillImage(image, out);
      }
    });
    note.updatedAt = Date.now();
    afterHistoryChange();
    toast('已裁剪图片', 1600);
  } catch (error) {
    console.warn('裁剪图片失败', error);
    toast('裁剪失败，请重试', 2400);
  } finally {
    cropApplying = false;
    if (dom.btnCropApply) dom.btnCropApply.disabled = false;
  }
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
  const pressurePct = Math.round(settings.pressureStrength * 100);
  dom.pressureStrength.value = String(Math.round(settings.pressureStrength * 100 / 10) * 10);
  dom.pressureStrengthValue.textContent = `${pressurePct}%`;
  dom.pressureStrength.disabled = !settings.pressure;
  dom.pressureStrengthField.classList.toggle('disabled-field', !settings.pressure);
  dom.switchSimulatePressure.setAttribute('aria-checked', settings.simulatePressure ? 'true' : 'false');
  const speedPct = Math.round(settings.speedSensitivity * 100);
  dom.speedSensitivity.value = String(Math.round(settings.speedSensitivity * 100 / 10) * 10);
  dom.speedSensitivityValue.textContent = `${speedPct}%`;
  const speedDisabled = !settings.pressure || !settings.simulatePressure;
  dom.speedSensitivity.disabled = speedDisabled;
  dom.speedSensitivityField.classList.toggle('disabled-field', speedDisabled);
  dom.switchShapeRecognition.setAttribute('aria-checked', settings.shapeRecognition ? 'true' : 'false');
  dom.switchFillReferenceAll.setAttribute('aria-checked', settings.fillReferenceAll ? 'true' : 'false');
  dom.shapeHold.value = String(settings.shapeHoldMs);
  dom.shapeHoldValue.textContent = `${(settings.shapeHoldMs / 1000).toFixed(2)} 秒`;
  dom.shapeHold.disabled = !settings.shapeRecognition;
  dom.shapeHoldField.classList.toggle('disabled-field', !settings.shapeRecognition);
  updateBrushPressureTip();
  updatePressureSourceUI();
}

/* ------------------------------------------------------------------ */
/* Inspector                                                           */
/* ------------------------------------------------------------------ */

function refreshInspectorTab() {
  if (activeTab === 'brush') updateBrushUI();
  else if (activeTab === 'color') updateColorUI();
  else if (activeTab === 'layers') updateLayerUI();
  else if (activeTab === 'settings') {
    updatePaperUI();
    updateSettingsUI();
  }
}

function openInspector(tab = activeTab, options = {}) {
  const allowed = ['brush', 'color', 'layers', 'settings'];
  const mapped = tab === 'paper' ? 'settings' : tab;
  const nextTab = allowed.includes(mapped) ? mapped : 'brush';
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
  imageSelectMode = false;
  selectedImageRef = null;
  imageDrag = null;
  selectionGroup = null;
  marquee = null;
  lasso = null;
  cropState = null;
  cropDrag = null;
  if (dom.selectionMarquee) dom.selectionMarquee.classList.add('hidden');
  hideLassoPath();
  dom.stage.classList.remove('select-mode');
  setEyedropperActive(false);
  updateAllNotebookUI();
  updateImageSelectionUI();
  updateToolRail();
  displayDirty = true;
  renderFull();
  requestFillPreload(target);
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
  clearTimeout(libraryCloseTimer);
  libraryCloseTimer = 0;
  dom.libraryOverlay.classList.remove('hidden', 'is-closing');
  renderLibraryGrid();
  if (persistenceOk) {
    flushSave();
  }
}

function closeLibraryOverlay() {
  if (dom.libraryOverlay.classList.contains('hidden')) return;
  if (dom.libraryOverlay.classList.contains('is-closing')) return;
  clearTimeout(libraryCloseTimer);
  dom.libraryOverlay.classList.add('is-closing');
  const wait = motionMs(200);
  if (wait <= 0) {
    dom.libraryOverlay.classList.add('hidden');
    dom.libraryOverlay.classList.remove('is-closing');
    libraryCloseTimer = 0;
  } else {
    libraryCloseTimer = setTimeout(() => {
      libraryCloseTimer = 0;
      dom.libraryOverlay.classList.add('hidden');
      dom.libraryOverlay.classList.remove('is-closing');
    }, wait);
  }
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
  clearTimeout(exportCloseTimer);
  exportCloseTimer = 0;
  dom.exportOverlay.classList.remove('hidden', 'is-closing', 'is-busy');
  dom.exportBusy.classList.add('hidden');
  dom.closeExport.disabled = false;
  for (const item of $$('.export-item', dom.exportOverlay)) {
    item.disabled = false;
    item.classList.remove('loading');
    item.removeAttribute('aria-busy');
  }
}

function closeExportOverlay(immediate = false) {
  if (dom.exportOverlay.classList.contains('hidden')) return;
  if (exporting && !immediate) return;
  clearTimeout(exportCloseTimer);
  const wait = immediate ? 0 : motionMs(185);
  if (wait <= 0) {
    dom.exportOverlay.classList.add('hidden');
    dom.exportOverlay.classList.remove('is-closing', 'is-busy');
    dom.exportBusy.classList.add('hidden');
    exportCloseTimer = 0;
    return;
  }
  dom.exportOverlay.classList.remove('is-busy');
  dom.exportOverlay.classList.add('is-closing');
  exportCloseTimer = setTimeout(() => {
    exportCloseTimer = 0;
    dom.exportOverlay.classList.add('hidden');
    dom.exportOverlay.classList.remove('is-closing', 'is-busy');
    dom.exportBusy.classList.add('hidden');
  }, wait);
}

function setExportBusy(busy, label = '', button = null) {
  dom.exportOverlay.classList.toggle('is-busy', busy);
  dom.exportBusy.classList.toggle('hidden', !busy);
  if (busy) {
    dom.exportBusyLabel.textContent = label || '正在生成…';
    dom.closeExport.disabled = true;
    for (const item of $$('.export-item', dom.exportOverlay)) {
      item.disabled = true;
      item.classList.remove('loading');
      item.setAttribute('aria-busy', 'false');
    }
    if (button) {
      button.classList.add('loading');
      button.setAttribute('aria-busy', 'true');
    }
  } else {
    dom.closeExport.disabled = false;
    for (const item of $$('.export-item', dom.exportOverlay)) {
      item.disabled = false;
      item.classList.remove('loading');
      item.removeAttribute('aria-busy');
    }
  }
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

/** Keep the generating state visible long enough to read as a transition. */
async function waitExportFeedback(startedAt) {
  const minimum = motionMs(260);
  const elapsed = performance.now() - startedAt;
  if (elapsed < minimum) {
    await new Promise((resolve) => setTimeout(resolve, minimum - elapsed));
  }
}

async function exportCurrentViewPng(button = null) {
  if (!note || exporting) return;
  exporting = true;
  const startedAt = performance.now();
  setExportBusy(true, '正在生成当前视图…', button);
  try {
    await preloadFillImages(note);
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
    await waitExportFeedback(startedAt);
    exporting = false;
    setExportBusy(false);
    closeExportOverlay();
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

async function exportAllContentPng(button = null) {
  if (!note || exporting) return;
  exporting = true;
  const startedAt = performance.now();
  setExportBusy(true, '正在生成全部内容…', button);
  try {
    await preloadFillImages(note);
    const bounds = contentBounds(note, { visibleOnly: true });
    if (!bounds) {
      toast('可见图层上还没有内容');
      return;
    }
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
    await waitExportFeedback(startedAt);
    exporting = false;
    setExportBusy(false);
    closeExportOverlay();
  }
}

async function exportBackupFile(button = null) {
  if (!note || exporting) return;
  exporting = true;
  const startedAt = performance.now();
  setExportBusy(true, '正在整理备份文件…', button);
  try {
    const clean = { ...note, preview: null };
    const payload = {
      format: 'inkverse-notebook',
      version: 2,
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
    await waitExportFeedback(startedAt);
    exporting = false;
    setExportBusy(false);
    closeExportOverlay();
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
    message: '所有笔记、图层、笔迹、填充和设置都会被永久删除，无法恢复。\n建议先到「设置 → 导出与备份」保存备份。',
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
  clearFillImageCache();
  settings = createDefaultSettings();
  setEyedropperActive(false);
  buildBrushBar();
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
/* Drag colour to fill                                                 */
/* ------------------------------------------------------------------ */

function expandWorldRect(rect, factor) {
  const cx = (rect[0] + rect[2]) / 2;
  const cy = (rect[1] + rect[3]) / 2;
  const halfW = ((rect[2] - rect[0]) * factor) / 2;
  const halfH = ((rect[3] - rect[1]) * factor) / 2;
  return [cx - halfW, cy - halfH, cx + halfW, cy + halfH];
}

/**
 * Procreate-style colour drop: rasterise ink barriers near the current view,
 * flood-fill the clicked connected region, and store the result as a small
 * PNG patch underneath the active layer's strokes.
 */
function fillClosedRegionAt(point, color) {
  if (!note || mode !== 'idle' || exporting) return;
  if (!isHexColor(color)) return;
  const layer = getActiveLayer(note);
  if (!layer) return;
  if (!layer.visible) {
    toast('当前图层被隐藏了，请先在图层面板中显示它');
    return;
  }
  const referenceLayerId = settings.fillReferenceAll ? null : layer.id;
  const visible = viewWorldRect(camera, renderer.cssW, renderer.cssH);
  const clickWorld = screenToWorld(camera, point.x, point.y, renderer.cssW, renderer.cssH);
  const baseScale = clamp(
    Math.max(1.5, renderer.dpr * clamp(camera.zoom, 0.7, 2)),
    1.5,
    2.5
  );
  const maxPixels = 4_000_000;
  const maxDim = 3000;
  let rect = visible.slice();
  let lastReason = 'unclosed';
  for (let attempt = 0; attempt < 3; attempt++) {
    const worldW = rect[2] - rect[0];
    const worldH = rect[3] - rect[1];
    if (!(worldW > 0) || !(worldH > 0)) break;
    const scale = Math.min(
      baseScale,
      maxDim / worldW,
      maxDim / worldH,
      Math.sqrt(maxPixels / (worldW * worldH))
    );
    if (!(scale > 0)) break;
    const pixelW = Math.max(1, Math.round(worldW * scale));
    const pixelH = Math.max(1, Math.round(worldH * scale));
    const maskCamera = {
      x: (rect[0] + rect[2]) / 2,
      y: (rect[1] + rect[3]) / 2,
      zoom: scale
    };
    let maskCanvas;
    try {
      maskCanvas = renderInkMask(note, maskCamera, pixelW, pixelH, { layerId: referenceLayerId });
    } catch (error) {
      console.error('生成填充边界失败', error);
      toast('生成填充边界失败，请重试');
      return;
    }
    const maskCtx = maskCanvas.getContext('2d');
    const rgba = maskCtx.getImageData(0, 0, pixelW, pixelH).data;
    const seedX = Math.floor((clickWorld.x - maskCamera.x) * scale + pixelW / 2);
    const seedY = Math.floor((clickWorld.y - maskCamera.y) * scale + pixelH / 2);
    const region = floodFillRegion(rgba, pixelW, pixelH, seedX, seedY, FILL_ALPHA_THRESHOLD);
    if (!region.ok) {
      if (region.reason === 'blocked') lastReason = 'blocked';
      else lastReason = 'outside';
      break;
    }
    if (region.touchesEdge) {
      lastReason = 'unclosed';
      if (attempt < 2) {
        rect = expandWorldRect(rect, 2);
        continue;
      }
      break;
    }
    const patch = buildFillPatchRGBA(region.mask, pixelW, pixelH, region.bounds, color, 1);
    const patchCanvas = document.createElement('canvas');
    patchCanvas.width = patch.width;
    patchCanvas.height = patch.height;
    const patchCtx = patchCanvas.getContext('2d');
    const imageData = patchCtx.createImageData(patch.width, patch.height);
    imageData.data.set(patch.data);
    patchCtx.putImageData(imageData, 0, 0);
    const fill = {
      id: makeId('fill'),
      x: maskCamera.x + (patch.pixelX - pixelW / 2) / scale,
      y: maskCamera.y + (patch.pixelY - pixelH / 2) / scale,
      width: patch.width / scale,
      height: patch.height / scale,
      data: patchCanvas.toDataURL('image/png')
    };
    registerFillImage(fill, patchCanvas);
    if (!Array.isArray(layer.fills)) layer.fills = [];
    const index = layer.fills.length;
    layer.fills.push(fill);
    pushHistory({
      label: '拖色填充',
      undo: () => {
        const at = layer.fills.lastIndexOf(fill);
        if (at >= 0) layer.fills.splice(at, 1);
      },
      redo: () => {
        layer.fills.splice(Math.min(index, layer.fills.length), 0, fill);
      }
    });
    afterHistoryChange();
    return;
  }
  if (lastReason === 'blocked') {
    toast('这里是笔迹或边界，请把颜色拖到封闭区域里面的空白处', 2600);
  } else {
    toast('没有找到封闭区域：请确认图形已经闭合，或到设置里开启「参考全部可见图层」', 3200);
  }
}

function updateFillGhost() {
  if (!fillDrag) return;
  dom.fillGhost.style.left = `${fillDrag.clientX}px`;
  dom.fillGhost.style.top = `${fillDrag.clientY}px`;
}

function endFillDrag(commit, event = null) {
  if (!fillDrag) return;
  const drag = fillDrag;
  fillDrag = null;
  dom.fillGhost.classList.add('hidden');
  dom.quickColorWell.classList.remove('dragging');
  try {
    dom.quickColorWell.releasePointerCapture(drag.pointerId);
  } catch {
    // Capture may already be gone.
  }
  if (!commit || !drag.active) return;
  suppressColorClick = true;
  clearTimeout(colorClickSuppressTimer);
  colorClickSuppressTimer = setTimeout(() => {
    suppressColorClick = false;
    colorClickSuppressTimer = 0;
  }, 380);
  if (!event) return;
  const under = document.elementFromPoint(event.clientX, event.clientY);
  if (under === dom.canvas) {
    refreshStageRect();
    const point = {
      x: clamp(event.clientX - stageRect.left, 0, renderer.cssW),
      y: clamp(event.clientY - stageRect.top, 0, renderer.cssH)
    };
    setEyedropperActive(false);
    fillClosedRegionAt(point, drag.color);
  } else if (under && dom.stage.contains(under)) {
    toast('把颜色拖到画布上的封闭区域里再松手', 2000);
  }
}

function onColorWellPointerDown(event) {
  if (event.pointerType === 'mouse' && event.button !== 0) return;
  if (fillDrag || mode !== 'idle') return;
  const drag = {
    pointerId: event.pointerId,
    startX: event.clientX,
    startY: event.clientY,
    clientX: event.clientX,
    clientY: event.clientY,
    active: false,
    color: settings.color
  };
  fillDrag = drag;
  try {
    dom.quickColorWell.setPointerCapture(event.pointerId);
  } catch {
    // Best effort.
  }
}

function onColorWellPointerMove(event) {
  if (!fillDrag || fillDrag.pointerId !== event.pointerId) return;
  fillDrag.clientX = event.clientX;
  fillDrag.clientY = event.clientY;
  if (!fillDrag.active) {
    if (Math.hypot(event.clientX - fillDrag.startX, event.clientY - fillDrag.startY) < 8) return;
    fillDrag.active = true;
    fillDrag.color = settings.color;
    dom.quickColorWell.classList.add('dragging');
    dom.fillGhostSwatch.style.background = fillDrag.color;
    dom.fillGhost.classList.remove('hidden');
    hideCursorRing();
    hideHint();
  }
  updateFillGhost();
  event.preventDefault();
}

function onColorWellPointerUp(event) {
  if (!fillDrag || fillDrag.pointerId !== event.pointerId) return;
  if (fillDrag.active) event.preventDefault();
  endFillDrag(true, event);
}

function onColorWellPointerCancel(event) {
  if (!fillDrag || fillDrag.pointerId !== event.pointerId) return;
  endFillDrag(false);
}

function onQuickColorWellClick() {
  if (suppressColorClick) return;
  if (eyedropperActive) setEyedropperActive(false);
  openInspector('color', { toggle: true });
}

/* ------------------------------------------------------------------ */
/* Pointer input                                                       */
/* ------------------------------------------------------------------ */

function forceStatText(source, label) {
  const stats = forceStats[source];
  if (!stats.seen) return `${label} —`;
  if (stats.max - stats.min > 0.004) {
    return `${label} ${stats.min.toFixed(2)}–${stats.max.toFixed(2)}`;
  }
  return `${label} ${stats.last.toFixed(2)}（固定）`;
}

function updatePressureSourceUI() {
  if (dom.pressureSourceHint) {
    let text;
    const source = nativePressureState.lastSource;
    if (!settings.pressure) {
      text = '压感已关闭：新笔迹使用固定粗细';
    } else if (source === 'native') {
      text = '压感来源：iPad 原生 Pencil 力度（已生效）';
    } else if (source === 'touch') {
      text = '压感来源：Touch 触控力度（已生效）';
    } else if (source === 'sim') {
      text = '压感来源：速度模拟（未检测到真实笔压，慢→粗 / 快→细，甩笔自然收锋）';
    } else if (source === 'web') {
      text = nativePressureState.shell || touchPressureState.gotTouch
        ? '压感来源：Web 指针事件（原生 / Touch 力度未变化或不可用）'
        : '压感来源：Web 指针事件';
    } else if (nativePressureState.shell) {
      text = '压感来源：原生外壳已连接，等待 Pencil 书写';
    } else {
      text = '压感来源：等待书写';
    }
    dom.pressureSourceHint.textContent = text;
    dom.pressureSourceHint.dataset.source = source;
  }
  if (dom.pressureDiag) {
    const anyVarying = forceStats.native.capable || forceStats.touch.capable || forceStats.web.capable || forceStats.sim.seen > 0;
    const parts = [
      forceStatText('native', '原生'),
      forceStatText('touch', 'Touch'),
      forceStatText('web', '指针')
    ];
    if (forceStats.sim.seen) parts.push(forceStatText('sim', '模拟'));
    dom.pressureDiag.textContent = `力度读数：${parts.join(' · ')}`;
    dom.pressureDiag.dataset.varying = anyVarying ? 'true' : 'false';
  }
}

function amplifiedPenPressure(event) {
  const pressure = penPressureOrNull(event);
  if (pressure === null || !settings.pressure) return null;
  return applyPressureGain(pressure, settings.pressureStrength);
}

function resetSimulatedPressure() {
  simulatedPressureState.active = false;
  simulatedPressureState.lastX = 0;
  simulatedPressureState.lastY = 0;
  simulatedPressureState.lastT = 0;
  simulatedPressureState.speed = 0;
  simulatedPressureState.pressure = 0.82;
}

/**
 * Velocity-driven fallback for styluses that report a fixed force (the user's
 * third-party Apple-Pencil-style pen reports 0.12 everywhere). Slow strokes
 * stay thick and fast strokes thin out. There is no fixed geometric taper: a
 * slow start/stop keeps its natural thick end, while a fast flick makes the
 * pressure fall off smoothly over several samples. Pressure moves are rate
 * limited so a flick fades out gradually instead of ending in a tiny hook.
 * This is intentionally not passed through pressureStrength: that gain is
 * calibrated for normalized hardware force only.
 */
function simulatedSpeedPressure(event, allowEnded = false) {
  if (!settings.simulatePressure || !event || event.pointerType !== 'pen') return null;
  const type = event.type || '';
  if (allowEnded && (type === 'pointerup' || type === 'pointercancel')) {
    return simulatedPressureState.active ? simulatedPressureState.pressure : null;
  }
  const now = performance.now();
  const x = event.clientX - stageRect.left;
  const y = event.clientY - stageRect.top;
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
  if (!simulatedPressureState.active) {
    simulatedPressureState.active = true;
    simulatedPressureState.lastX = x;
    simulatedPressureState.lastY = y;
    simulatedPressureState.lastT = now;
    simulatedPressureState.speed = 0;
    simulatedPressureState.pressure = 0.82;
    return simulatedPressureState.pressure;
  }
  const dt = Math.max(1, now - simulatedPressureState.lastT);
  const dist = Math.hypot(x - simulatedPressureState.lastX, y - simulatedPressureState.lastY);
  const rawSpeed = clamp(dist / dt, 0, 6);
  simulatedPressureState.speed = simulatedPressureState.speed === 0
    ? rawSpeed
    : simulatedPressureState.speed * 0.65 + rawSpeed * 0.35;
  simulatedPressureState.lastX = x;
  simulatedPressureState.lastY = y;
  simulatedPressureState.lastT = now;
  const sensitivity = clamp(Number(settings.speedSensitivity) || 0.8, 0.1, 1);
  const target = simulatedPressureTarget(simulatedPressureState.speed, sensitivity);
  simulatedPressureState.pressure = stepSimulatedPressure(simulatedPressureState.pressure, target, 0.14);
  return simulatedPressureState.pressure;
}

/**
 * Pick the most credible force source per pen sample.
 *
 * A source that has actually varied (`capable`) always beats one that only
 * produces a fixed value. This matters for third-party Apple-Pencil-style
 * styluses: their UITouch.force or PointerEvent.pressure may be constant while
 * Touch.force varies (or vice versa). Priority among varying sources is
 * native > Touch > pointer; if nothing has varied yet we use the same order
 * of available sources until a varying one is detected.
 */
function choosePenForceForEvent(event, allowEnded = false) {
  if (!event || event.pointerType !== 'pen' || !settings.pressure) return null;
  const webRaw = penPressureOrNull(event);
  if (webRaw !== null) recordForceSample('web', webRaw);
  const now = performance.now();
  const candidates = [];
  const add = (source, force) => {
    if (force === null) return;
    const stats = forceStats[source];
    candidates.push({
      source,
      force,
      range: stats.seen > 1 ? stats.max - stats.min : 0,
      capable: stats.capable === true
    });
  };
  add('native', usableNativeForce(nativePressureState, now, { allowEnded, maxAge: 240 }));
  add('touch', usableTouchForce(touchPressureState, now, { allowEnded, maxAge: 240 }));
  if (webRaw !== null) add('web', webRaw);
  const order = { native: 0, touch: 1, web: 2 };
  const varying = candidates
    .filter((item) => item.capable || item.range >= 0.025)
    .sort((a, b) => order[a.source] - order[b.source] || b.range - a.range);
  if (!varying.length && settings.simulatePressure) {
    const simulated = simulatedSpeedPressure(event, allowEnded);
    if (simulated !== null) {
      recordForceSample('sim', simulated);
      if (nativePressureState.lastSource !== 'sim') {
        nativePressureState.lastSource = 'sim';
        schedulePressureUI();
      }
      return simulated;
    }
  }
  if (!candidates.length) return null;
  const chosen = varying.length
    ? varying[0]
    : candidates.slice().sort((a, b) => order[a.source] - order[b.source])[0];
  if (nativePressureState.lastSource !== chosen.source) {
    nativePressureState.lastSource = chosen.source;
    schedulePressureUI();
  }
  return applyPressureGain(chosen.force, settings.pressureStrength);
}

function pressureForEvent(event, options = {}) {
  if (event && event.pointerType === 'pen' && settings.pressure) {
    const chosenForce = choosePenForceForEvent(event, options.allowEnded === true);
    if (chosenForce !== null) return chosenForce;
  }
  const chosen = chooseEventPressure(event, { enabled: settings.pressure, last: 0.3 });
  if (event && event.pointerType === 'pen' && settings.pressure) {
    if (nativePressureState.lastSource !== 'web') {
      nativePressureState.lastSource = 'web';
      schedulePressureUI();
    }
    return applyPressureGain(chosen, settings.pressureStrength);
  }
  return chosen;
}

function shapeKindLabel(kind) {
  switch (kind) {
    case 'line':
      return '直线';
    case 'arc':
      return '弧线';
    case 'ellipse':
      return '圆 / 椭圆';
    case 'triangle':
      return '三角形';
    case 'rectangle':
      return '矩形';
    case 'quad':
      return '四边形';
    case 'polyline':
      return '折线';
    default:
      return '形状';
  }
}

function clearShapeTimer(d = draw) {
  if (d && d.shapeTimer) {
    clearTimeout(d.shapeTimer);
    d.shapeTimer = 0;
  }
}

function scheduleShapeCheck(d) {
  if (!d || draw !== d || d.objectErase || d.snapped || !settings.shapeRecognition) return;
  clearShapeTimer(d);
  const now = performance.now();
  const elapsed = now - (d.lastMovementAt || now);
  if (elapsed >= settings.shapeHoldMs) {
    trySnapShape(d);
    return;
  }
  d.shapeTimer = setTimeout(() => {
    d.shapeTimer = 0;
    if (draw !== d || mode !== 'draw' || !note || d.snapped) return;
    const since = performance.now() - (d.lastMovementAt || 0);
    if (since < settings.shapeHoldMs - 16) {
      scheduleShapeCheck(d);
      return;
    }
    trySnapShape(d);
  }, Math.max(24, settings.shapeHoldMs - elapsed));
}

/**
 * A real stroke move resets the hold timer. Tiny pencil jitter (<2.6 CSS px
 * from the last anchor) is ignored so resting the Pencil still snaps.
 */
function markShapeMovement(d, point) {
  if (!d || d.objectErase || d.snapped || !settings.shapeRecognition) return;
  const now = performance.now();
  if (!d.holdAnchor) {
    d.holdAnchor = { x: point.x, y: point.y };
    d.lastMovementAt = now;
  } else if (Math.hypot(point.x - d.holdAnchor.x, point.y - d.holdAnchor.y) >= 2.6) {
    d.holdAnchor = { x: point.x, y: point.y };
    d.lastMovementAt = now;
  }
  if (!d.shapeTimer) scheduleShapeCheck(d);
}

function trySnapShape(d) {
  if (!d || draw !== d || mode !== 'draw' || !note || d.snapped || d.objectErase || !settings.shapeRecognition) return;
  const result = recognizeShape(d.stroke.points, { zoom: camera.zoom });
  if (!result || !result.points || result.points.length < 2) return;
  let sum = 0;
  let count = 0;
  for (let i = 2; i < d.stroke.points.length; i += 3) {
    sum += d.stroke.points[i];
    count += 1;
  }
  const average = count ? sum / count : 0.65;
  const pressure = clamp(Math.max(average, 0.42), 0.35, 0.95);
  const base = [];
  for (const point of result.points) base.push(point.x, point.y, pressure);
  if (base.length < 6) return;
  const shapeBrush = {
    ...(d.brush || brushSnapshot(d.stroke.tool, activeBrushSpec())),
    tip: 'round',
    taperStart: 0,
    taperEnd: 0
  };
  d.brush = shapeBrush;
  d.stroke.brush = { ...shapeBrush };
  d.stroke.crisp = true;
  d.stroke.points = base.slice();
  d.snapped = {
    kind: result.kind,
    base,
    pivot: shapePivot(result),
    pointer0: { x: d.lastX, y: d.lastY },
    adjusting: false
  };
  d.lastP = pressure;
  clearShapeTimer(d);
  requestFrame();
}

function adjustSnappedShape(d, event) {
  if (!d || !d.snapped) return false;
  const point = localPointFromEvent(event);
  const world = screenToWorld(camera, point.x, point.y, renderer.cssW, renderer.cssH);
  const snap = d.snapped;
  const v0x = snap.pointer0.x - snap.pivot.x;
  const v0y = snap.pointer0.y - snap.pivot.y;
  const vx = world.x - snap.pivot.x;
  const vy = world.y - snap.pivot.y;
  const len0 = Math.hypot(v0x, v0y);
  if (len0 < 1e-6) return false;
  if (!snap.adjusting) {
    if (Math.hypot(world.x - snap.pointer0.x, world.y - snap.pointer0.y) * camera.zoom < 4) return false;
    snap.adjusting = true;
  }
  const factor = clamp(Math.hypot(vx, vy) / len0, 0.06, 20);
  const rotation = Math.atan2(vy, vx) - Math.atan2(v0y, v0x);
  const cos = Math.cos(rotation);
  const sin = Math.sin(rotation);
  const next = [];
  for (let i = 0; i + 2 < snap.base.length; i += 3) {
    const dx = snap.base[i] - snap.pivot.x;
    const dy = snap.base[i + 1] - snap.pivot.y;
    next.push(
      snap.pivot.x + (dx * cos - dy * sin) * factor,
      snap.pivot.y + (dx * sin + dy * cos) * factor,
      snap.base[i + 2]
    );
  }
  d.stroke.points = next;
  d.lastX = world.x;
  d.lastY = world.y;
  d.lastClientX = point.x;
  d.lastClientY = point.y;
  return true;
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
  const spec = activeBrushSpec();
  if (spec.objectEraser) {
    startObjectEraseFromEvent(event, layer);
    return;
  }
  const toolSettings = activeToolSettings();
  const point = localPointFromEvent(event);
  const world = screenToWorld(camera, point.x, point.y, renderer.cssW, renderer.cssH);
  resetSimulatedPressure();
  const pressure = pressureForEvent(event, { allowEnded: false });
  const brush = brushSnapshot(tool, spec);
  const stroke = {
    id: makeId('stroke'),
    tool,
    color: settings.color,
    size: toolSettings.size,
    opacity: toolSettings.opacity,
    smoothing: toolSettings.smoothing,
    brush,
    points: [world.x, world.y, pressure]
  };
  const useBackdrop =
    spec.erase !== true &&
    layer.opacity >= 0.999 &&
    !layerHasInlineEraser(layer);
  const now = performance.now();
  draw = {
    pointerId: event.pointerId,
    pointerType: event.pointerType || 'mouse',
    stroke,
    brush,
    layerId: layer.id,
    useBackdrop,
    objectErase: false,
    snapped: null,
    shapeTimer: 0,
    holdAnchor: { x: point.x, y: point.y },
    lastMovementAt: now,
    lastX: world.x,
    lastY: world.y,
    lastP: pressure,
    lastClientX: point.x,
    lastClientY: point.y
  };
  mode = 'draw';
  if (useBackdrop) renderer.captureBackdrop();
  hideCursorRing();
  hideHint();
  scheduleShapeCheck(draw);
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
  let rawPressure;
  if (pressureOverride !== null) {
    rawPressure = clamp(pressureOverride, 0.02, 1);
  } else if (event.pointerType === 'pen' && settings.pressure) {
    const chosenForce = choosePenForceForEvent(event, true);
    if (chosenForce !== null) {
      rawPressure = chosenForce;
    } else {
      rawPressure = applyPressureGain(
        chooseEventPressure(event, { enabled: true, last: d.lastP }),
        settings.pressureStrength
      );
    }
  } else {
    rawPressure = chooseEventPressure(event, { enabled: settings.pressure, last: d.lastP });
  }
  const pressure = d.lastP + (rawPressure - d.lastP) * 0.65;
  d.stroke.points.push(world.x, world.y, pressure);
  d.lastX = world.x;
  d.lastY = world.y;
  d.lastP = pressure;
  d.lastClientX = point.x;
  d.lastClientY = point.y;
  markShapeMovement(d, point);
}

function finishDraw(commit = true, finalEvent = null, options = {}) {
  if (!draw) return;
  const d = draw;
  if (d.objectErase) {
    finishObjectErase(d, commit, options);
    return;
  }
  clearShapeTimer(d);
  cancelFrame();
  if (finalEvent && !d.snapped) appendDrawEvent(d, finalEvent, null, 0.25);
  if (commit) {
    renderLiveFrame(d);
    const layer = getLayer(note, d.layerId) || null;
    if (layer) {
      layer.strokes.push(d.stroke);
      note.updatedAt = Date.now();
      const label = d.snapped
        ? `形状吸附：${shapeKindLabel(d.snapped.kind)}`
        : toolSpecForId(d.stroke.tool).name;
      pushHistory({
        label,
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
    displayDirty = true;
    renderFull();
  }
}

/* ------------------------------------------------------------------ */
/* Whole-stroke eraser                                                 */
/* ------------------------------------------------------------------ */

function removeStrokesHitting(layer, drawRef, x, y) {
  if (!layer || !layer.strokes.length) return false;
  let removedAny = false;
  for (let i = layer.strokes.length - 1; i >= 0; i--) {
    const stroke = layer.strokes[i];
    if (!hitTestStroke(stroke, x, y, drawRef.eraseRadius)) continue;
    layer.strokes.splice(i, 1);
    drawRef.removed.push({ stroke, index: i });
    removedAny = true;
  }
  return removedAny;
}

function eraseAtWorld(drawRef, world) {
  const layer = getLayer(note, drawRef.layerId);
  if (!layer) return false;
  return removeStrokesHitting(layer, drawRef, world.x, world.y);
}

function startObjectEraseFromEvent(event, layer) {
  const toolSettings = activeToolSettings();
  const point = localPointFromEvent(event);
  const world = screenToWorld(camera, point.x, point.y, renderer.cssW, renderer.cssH);
  const eraseRadius = Math.max(1.5, toolSettings.size / 2);
  const now = performance.now();
  draw = {
    pointerId: event.pointerId,
    pointerType: event.pointerType || 'mouse',
    objectErase: true,
    layerId: layer.id,
    useBackdrop: false,
    stroke: null,
    brush: null,
    snapped: null,
    shapeTimer: 0,
    holdAnchor: null,
    lastMovementAt: now,
    eraseRadius,
    removed: [],
    lastWorld: { x: world.x, y: world.y },
    lastX: world.x,
    lastY: world.y,
    lastP: 0.5,
    lastClientX: point.x,
    lastClientY: point.y
  };
  mode = 'draw';
  hideCursorRing();
  hideHint();
  if (eraseAtWorld(draw, world)) {
    displayDirty = true;
    requestFrame();
  }
}

function moveObjectErase(d, event) {
  const point = localPointFromEvent(event);
  const world = screenToWorld(camera, point.x, point.y, renderer.cssW, renderer.cssH);
  const dx = world.x - d.lastWorld.x;
  const dy = world.y - d.lastWorld.y;
  const distance = Math.hypot(dx, dy);
  if (distance * camera.zoom < 0.5) return false;
  const step = Math.max(d.eraseRadius * 0.45, 2 / camera.zoom);
  const samples = Math.max(1, Math.min(96, Math.ceil(distance / step)));
  let changed = false;
  for (let i = 1; i <= samples; i++) {
    const px = d.lastWorld.x + (dx * i) / samples;
    const py = d.lastWorld.y + (dy * i) / samples;
    if (eraseAtWorld(d, { x: px, y: py })) changed = true;
  }
  d.lastWorld = { x: world.x, y: world.y };
  d.lastX = world.x;
  d.lastY = world.y;
  d.lastClientX = point.x;
  d.lastClientY = point.y;
  return changed;
}

function finishObjectErase(d, commit, options = {}) {
  cancelFrame();
  const entries = d.removed.slice();
  const layerId = d.layerId;
  const restore = () => {
    const layer = getLayer(note, layerId);
    if (!layer) return;
    for (let i = entries.length - 1; i >= 0; i--) {
      const entry = entries[i];
      const at = Math.max(0, Math.min(entry.index, layer.strokes.length));
      layer.strokes.splice(at, 0, entry.stroke);
    }
  };
  const removeAgain = () => {
    const layer = getLayer(note, layerId);
    if (!layer) return;
    for (const entry of entries) {
      const at = layer.strokes.indexOf(entry.stroke);
      if (at >= 0) layer.strokes.splice(at, 1);
    }
  };
  if (!commit) {
    restore();
  } else if (entries.length) {
    note.updatedAt = Date.now();
    pushHistory({ label: '整笔橡皮', undo: restore, redo: removeAgain });
    scheduleSave();
    updateLayerUI();
  }
  draw = null;
  mode = 'idle';
  if (!options.keepPointer && activePointers.has(d.pointerId)) activePointers.delete(d.pointerId);
  if (d.pointerType === 'pen') activePenId = null;
  updateHistoryButtons();
  displayDirty = true;
  renderFull();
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

  if (eyedropperActive && note) {
    const secondaryMouse = event.pointerType === 'mouse' && event.button !== 0;
    if (!secondaryMouse) {
      if (mode !== 'idle') {
        setEyedropperActive(false);
      } else {
        event.preventDefault();
        sampleEyedropperAt(point);
        return;
      }
    }
  }

  if (imageSelectMode && mode === 'idle' && !(event.pointerType === 'mouse' && event.button !== 0)) {
    if (imageDrag || marquee || lasso || cropState) {
      event.preventDefault();
      return;
    }
    const world = screenToWorld(camera, point.x, point.y, renderer.cssW, renderer.cssH);
    const hit = hitTestImageAt(world);
    if (hit) {
      event.preventDefault();
      ensureDisplay();
      activePointers.clear();
      capturePointer(event);
      selectImageObject(hit.layer, hit.image);
      beginImageDrag('move', event, hit.layer, hit.image, world);
      return;
    }
    if (event.pointerType !== 'touch') {
      event.preventDefault();
      ensureDisplay();
      capturePointer(event);
      if (settings.selectionShape === 'lasso') startLasso(event, point);
      else startMarquee(event, point);
      return;
    }
    // Blank one-finger touch while selecting falls through to pan/zoom; never draw.
  }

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
      if (settings.fingerDraw && !spaceDown && activePointers.size === 1 && !imageSelectMode) {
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
  if (lasso && event.pointerId === lasso.pointerId) {
    updateLasso(event);
    event.preventDefault();
    return;
  }
  if (marquee && event.pointerId === marquee.pointerId) {
    updateMarquee(event);
    event.preventDefault();
    return;
  }
  if (imageDrag && event.pointerId === imageDrag.pointerId) {
    updateImageDrag(event);
    event.preventDefault();
    return;
  }
  if (mode === 'draw' && draw && event.pointerId === draw.pointerId) {
    if (draw.objectErase) {
      if (moveObjectErase(draw, event)) {
        displayDirty = true;
        requestFrame();
      }
      event.preventDefault();
      return;
    }
    if (draw.snapped) {
      if (adjustSnappedShape(draw, event)) requestFrame();
      event.preventDefault();
      return;
    }
    const coalesced = typeof event.getCoalescedEvents === 'function' ? event.getCoalescedEvents() : null;
    const events = coalesced && coalesced.length ? coalesced : [event];
    for (const item of events) {
      const raw = penPressureOrNull(item);
      if (raw !== null) recordForceSample('web', raw);
    }
    const mainPressure = amplifiedPenPressure(event);
    const chosenForce = event.pointerType === 'pen' ? choosePenForceForEvent(event, false) : null;
    let last = null;
    for (const item of events) {
      const own = amplifiedPenPressure(item);
      const pressure = chosenForce !== null ? chosenForce : own !== null ? own : mainPressure;
      appendDrawEvent(draw, item, pressure, 0.6);
      last = item;
    }
    if (!last || last.clientX !== event.clientX || last.clientY !== event.clientY) {
      appendDrawEvent(draw, event, chosenForce !== null ? chosenForce : mainPressure, 0.6);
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
    if (mode === 'idle' && !imageSelectMode) updateCursorRing(event);
    else hideCursorRing();
  }
}

function onWindowPointerEnd(event, isCancel = false) {
  if (lasso && event.pointerId === lasso.pointerId) {
    endLasso(event, isCancel);
    return;
  }
  if (cropDrag && event.pointerId === cropDrag.pointerId) {
    endCropDrag(event, isCancel);
    return;
  }
  if (imageDrag && event.pointerId === imageDrag.pointerId) {
    endImageDrag(event, isCancel);
    return;
  }
  if (marquee && event.pointerId === marquee.pointerId) {
    endMarquee(event, isCancel);
    return;
  }
  if (fillDrag && fillDrag.pointerId === event.pointerId) {
    endFillDrag(!isCancel, event);
    return;
  }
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
  toast('笔记已保存在本机 · 导出备份在「设置 → 导出与备份」');
}

function onKeyDown(event) {
  if (!dom.modalOverlay.classList.contains('hidden')) {
    if (event.key === 'Escape') {
      event.preventDefault();
      closeModal(modalState ? modalState.cancelValue : null);
    }
    return;
  }
  if (!dom.brushEditorOverlay.classList.contains('hidden')) {
    if (event.key === 'Escape') {
      event.preventDefault();
      if (!dom.brushEditorOverlay.classList.contains('is-closing')) closeBrushEditorOverlay();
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
    if (eyedropperActive) {
      setEyedropperActive(false);
      event.preventDefault();
    } else if (dom.inspector.classList.contains('open')) {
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
  else if (key === 'e') selectTool(event.shiftKey ? 'objectEraser' : 'eraser');
  else if (key === 'i') toggleEyedropper();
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
    get draw() {
      return draw;
    },
    get nativePressure() {
      return { ...nativePressureState };
    },
    get pressureDebug() {
      return {
        native: { ...nativePressureState },
        touch: { ...touchPressureState },
        stats: {
          native: { ...forceStats.native },
          touch: { ...forceStats.touch },
          web: { ...forceStats.web },
          sim: { ...forceStats.sim }
        }
      };
    },
    get imageSelection() {
      return {
        mode: imageSelectMode,
        selected: selectedImageRef ? { ...selectedImageRef } : null,
        dragging: imageDrag ? { kind: imageDrag.kind, moved: imageDrag.moved } : null,
        groupCount: selectionGroup ? getSelectionGroupEntries().length : 0,
        crop: cropState ? { ...cropState.rect } : null,
        marquee: marquee ? { moved: marquee.moved } : null
      };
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
    redo: redoAction,
    fillAt(screenX, screenY, color) {
      return fillClosedRegionAt({ x: screenX, y: screenY }, color || settings.color);
    },
    renderInkMask,
    floodFillRegion,
    buildFillPatchRGBA,
    recognizeShape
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
  dom.btnInsertImage?.addEventListener('click', () => {
    if (!note || mode !== 'idle') return;
    if (dom.imagePicker) {
      dom.imagePicker.value = '';
      dom.imagePicker.click();
    }
  });
  dom.imagePicker?.addEventListener('change', () => {
    const file = dom.imagePicker.files && dom.imagePicker.files[0];
    if (file) insertImageFromFile(file);
  });

  for (const button of $$('[data-open-tab]')) {
    button.addEventListener('click', () => {
      openInspector(button.dataset.openTab, { toggle: true });
    });
  }

  dom.quickColorWell.addEventListener('pointerdown', onColorWellPointerDown);
  dom.quickColorWell.addEventListener('pointermove', onColorWellPointerMove);
  dom.quickColorWell.addEventListener('pointerup', onColorWellPointerUp);
  dom.quickColorWell.addEventListener('pointercancel', onColorWellPointerCancel);
  dom.quickColorWell.addEventListener('click', onQuickColorWellClick);
  dom.quickEyedropper.addEventListener('click', toggleEyedropper);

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
  dom.quickSize.addEventListener('input', () => {
    activeToolSettings().size = clamp(Math.round(Number(dom.quickSize.value)), 1, 120);
    updateBrushUI();
    scheduleSettingsSave();
  });
  dom.quickOpacity.addEventListener('input', () => {
    activeToolSettings().opacity = clamp(Number(dom.quickOpacity.value) / 100, 0.02, 1);
    updateBrushUI();
    scheduleSettingsSave();
  });

  dom.btnDupBrush.addEventListener('click', createCustomBrushFromActive);
  dom.btnEditBrush.addEventListener('click', () => {
    if (isCustomBrushId(settings.activeTool)) openBrushEditor(settings.activeTool);
  });
  dom.btnDeleteBrush.addEventListener('click', deleteActiveCustomBrush);

  dom.brushEditName.addEventListener('input', () => {
    syncBrushEditorDraft();
    updateBrushEditorPreview();
  });
  dom.brushEditName.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      saveBrushEditor();
    }
  });
  for (const input of [
    dom.brushEditMinWidth,
    dom.brushEditCurve,
    dom.brushEditGrain,
    dom.brushEditTaperStart,
    dom.brushEditTaperEnd
  ]) {
    input.addEventListener('input', () => {
      syncBrushEditorDraft();
      updateBrushEditorPreview();
    });
  }
  dom.brushEditBlend.addEventListener('change', () => {
    syncBrushEditorDraft();
    updateBrushEditorPreview();
  });
  for (const button of $$('button[data-tip]', dom.brushEditTip)) {
    button.addEventListener('click', () => {
      if (!brushEditDraft) return;
      syncBrushEditorDraft();
      brushEditDraft.tip = button.dataset.tip === 'flat' ? 'flat' : 'round';
      for (const other of $$('button[data-tip]', dom.brushEditTip)) {
        other.classList.toggle('active', other === button);
      }
      updateBrushEditorPreview();
    });
  }
  dom.btnCloseBrushEditor.addEventListener('click', () => {
    if (!dom.brushEditorOverlay.classList.contains('is-closing')) closeBrushEditorOverlay();
  });
  dom.brushEditCancel.addEventListener('click', () => {
    if (!dom.brushEditorOverlay.classList.contains('is-closing')) closeBrushEditorOverlay();
  });
  dom.brushEditSave.addEventListener('click', saveBrushEditor);
  dom.brushEditorOverlay.addEventListener('pointerdown', (event) => {
    if (event.target === dom.brushEditorOverlay && !dom.brushEditorOverlay.classList.contains('is-closing')) {
      closeBrushEditorOverlay();
    }
  });

  dom.colorPicker.addEventListener('input', () => {
    applyColor(dom.colorPicker.value, { recent: false });
  });
  dom.colorPicker.addEventListener('change', () => {
    applyColor(dom.colorPicker.value, { recent: true });
  });
  const applyRgbSliders = (recent) => {
    const hex = rgbToHex(Number(dom.rgbR.value), Number(dom.rgbG.value), Number(dom.rgbB.value));
    applyColor(hex, { recent });
  };
  for (const input of [dom.rgbR, dom.rgbG, dom.rgbB]) {
    input.addEventListener('input', () => applyRgbSliders(false));
    input.addEventListener('change', () => applyRgbSliders(true));
  }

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
  dom.pressureStrength.addEventListener('input', () => {
    settings.pressureStrength = clamp(Math.round(Number(dom.pressureStrength.value) / 10) * 10 / 100, 0.6, 2.5);
    updateSettingsUI();
    scheduleSettingsSave();
  });
  dom.switchSimulatePressure.addEventListener('click', () => {
    settings.simulatePressure = !settings.simulatePressure;
    updateSettingsUI();
    scheduleSettingsSave();
    toast(settings.simulatePressure
      ? '模拟压感已开启 · 没有真实笔压时按速度改变粗细（慢→粗、快→细）'
      : '模拟压感已关闭 · 无真实笔压时使用固定粗细');
  });
  dom.speedSensitivity.addEventListener('input', () => {
    settings.speedSensitivity = clamp(Math.round(Number(dom.speedSensitivity.value) / 10) * 10 / 100, 0.2, 1);
    updateSettingsUI();
    scheduleSettingsSave();
  });
  dom.switchShapeRecognition.addEventListener('click', () => {
    settings.shapeRecognition = !settings.shapeRecognition;
    if (!settings.shapeRecognition && draw) clearShapeTimer(draw);
    updateSettingsUI();
    scheduleSettingsSave();
    toast(
      settings.shapeRecognition
        ? `QuickShape 已开启 · 画完停住约 ${(settings.shapeHoldMs / 1000).toFixed(2)} 秒自动吸附`
        : 'QuickShape 已关闭 · 保持普通手绘'
    );
  });
  dom.shapeHold.addEventListener('input', () => {
    settings.shapeHoldMs = clamp(Math.round(Number(dom.shapeHold.value) / 20) * 20, 300, 900);
    updateSettingsUI();
    scheduleSettingsSave();
  });
  dom.switchFillReferenceAll.addEventListener('click', () => {
    settings.fillReferenceAll = !settings.fillReferenceAll;
    updateSettingsUI();
    scheduleSettingsSave();
    toast(
      settings.fillReferenceAll
        ? '填充边界：参考全部可见图层（颜色仍填到当前图层）'
        : '填充边界：只参考当前图层'
    );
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

  dom.exportViewPng.addEventListener('click', () => exportCurrentViewPng(dom.exportViewPng));
  dom.exportAllPng.addEventListener('click', () => exportAllContentPng(dom.exportAllPng));
  dom.exportBackup.addEventListener('click', () => exportBackupFile(dom.exportBackup));
  dom.closeExport.addEventListener('click', () => closeExportOverlay());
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
  dom.imageSelectionFrame?.addEventListener('pointerdown', onImageSelectionPointerDown);
  dom.selectionGroupFrame?.addEventListener('pointerdown', onSelectionGroupPointerDown);
  dom.btnCropImage?.addEventListener('click', beginCropMode);
  dom.btnCropApply?.addEventListener('click', applyCropMode);
  dom.btnCropCancel?.addEventListener('click', cancelCropMode);
  dom.btnDeselect?.addEventListener('click', () => {
    clearSelectionState();
    setImageSelectMode(false);
  });
  dom.btnSelectRect?.addEventListener('click', () => {
    settings.selectionShape = 'rect';
    updateSelectionToolbar();
    scheduleSettingsSave();
  });
  dom.btnSelectLasso?.addEventListener('click', () => {
    settings.selectionShape = 'lasso';
    updateSelectionToolbar();
    scheduleSettingsSave();
  });
  dom.canvas.addEventListener('pointerleave', (event) => {
    if (event.pointerType !== 'touch') hideCursorRing();
  });
  dom.canvas.addEventListener('pointerenter', (event) => {
    if (event.pointerType !== 'touch' && mode === 'idle' && !imageSelectMode) updateCursorRing(event);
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
  window.addEventListener('pointermove', (event) => {
    if (cropDrag && event.pointerId === cropDrag.pointerId) {
      updateCropDrag(event);
      return;
    }
    if (imageDrag && event.pointerId === imageDrag.pointerId) {
      updateImageDrag(event);
    }
  }, { passive: true });
  for (const type of ['touchstart', 'touchmove', 'touchend', 'touchcancel']) {
    // Keep force sampling scoped to the drawing surface. Global touch listeners
    // are unnecessary and can interfere with native scrolling in WKWebView.
    dom.canvas.addEventListener(type, onTouchForceEvent, { passive: true });
  }
  // A missed pointerup (interrupted Pencil stroke, gesture cancellation, app
  // switch, ...) must never leave an image/crop drag or lasso active. If the
  // next touch lands on any panel or toolbar, cancel transient selection state
  // before the UI starts scrolling.
  window.addEventListener('pointerdown', (event) => {
    if (!(event.target instanceof Element)) return;
    const uiHit = event.target.closest('#topbar, #inspector, #quickPanel, #selectionToolbar, .modal-backdrop, .library-overlay, .export-overlay, .brush-editor-scroll, .note-card');
    if (uiHit) cancelTransientSelectionDrags();
  }, { passive: true, capture: true });
  window.addEventListener('pointerup', (event) => onWindowPointerEnd(event, false));
  window.addEventListener('pointercancel', (event) => onWindowPointerEnd(event, true));
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', () => {
    spaceDown = false;
    hideCursorRing();
    if (fillDrag) endFillDrag(false);
    cancelTransientSelectionDrags();
  });

  for (const type of ['gesturestart', 'gesturechange', 'gestureend']) {
    document.addEventListener(type, (event) => event.preventDefault(), { passive: false });
  }
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      cancelTransientSelectionDrags();
      flushAll();
    }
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
  colorWheel = new ColorWheel({
    ringCanvas: dom.colorRing,
    squareCanvas: dom.colorSquare,
    onChange: (hex, meta) => applyColor(hex, { recent: !!(meta && meta.final) })
  });
  await loadData();
  buildBrushBar();
  installDebugApi();
  applyResizeNow();
  updateAllNotebookUI();
  if (!note.preview) capturePreview();
  displayDirty = true;
  renderFull();
  requestFillPreload(note);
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

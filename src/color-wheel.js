import { hexToHsv, hexToRgb, hsvToHex, rgbToHsv } from './settings.js';

const BACKING = 480;

function clamp01(value) {
  return Math.max(0, Math.min(1, value));
}

/**
 * Hue ring + saturation/value square picker.
 *
 * The canvases keep a fixed 480x480 backing store and are scaled by CSS, so
 * the picker stays crisp on Retina screens without listening for resizes.
 * Pointer coordinates are mapped back into backing pixels through the actual
 * on-screen rectangle.
 */
export class ColorWheel {
  constructor({ ringCanvas, squareCanvas, onChange = null }) {
    this.ringCanvas = ringCanvas;
    this.squareCanvas = squareCanvas;
    this.ringCtx = ringCanvas.getContext('2d');
    this.squareCtx = squareCanvas.getContext('2d');
    this.onChange = onChange;
    this.h = 0;
    this.s = 0;
    this.v = 0;
    this.drag = null;
    this._bind(this.ringCanvas, 'ring');
    this._bind(this.squareCanvas, 'square');
    this._syncCanvasSize();
    this.setColor('#23262D');
  }

  _syncCanvasSize() {
    for (const canvas of [this.ringCanvas, this.squareCanvas]) {
      if (canvas.width !== BACKING) canvas.width = BACKING;
      if (canvas.height !== BACKING) canvas.height = BACKING;
    }
  }

  _bind(canvas, kind) {
    canvas.addEventListener('pointerdown', (event) => {
      if (this.drag) return;
      const p = this._point(canvas, event);
      if (!p) return;
      if (kind === 'ring') {
        const r = Math.hypot(p.x - BACKING / 2, p.y - BACKING / 2);
        if (r < this._innerRadius() - 18 || r > this._outerRadius() + 18) return;
        this.drag = { kind, pointerId: event.pointerId, canvas };
        this._applyRing(p);
      } else {
        this.drag = { kind, pointerId: event.pointerId, canvas };
        this._applySquare(p);
      }
      try {
        canvas.setPointerCapture(event.pointerId);
      } catch {
        // Pointer capture is best effort.
      }
      this.render();
      this._emit(false);
      event.preventDefault();
    });

    canvas.addEventListener('pointermove', (event) => {
      if (!this.drag || this.drag.pointerId !== event.pointerId || this.drag.canvas !== canvas) return;
      const p = this._point(canvas, event);
      if (!p) return;
      if (this.drag.kind === 'ring') this._applyRing(p);
      else this._applySquare(p);
      this.render();
      this._emit(false);
      event.preventDefault();
    });

    const end = (event) => {
      if (!this.drag || this.drag.pointerId !== event.pointerId || this.drag.canvas !== canvas) return;
      this.drag = null;
      try {
        canvas.releasePointerCapture(event.pointerId);
      } catch {
        // Ignore already-released capture.
      }
      this._emit(true);
    };
    canvas.addEventListener('pointerup', end);
    canvas.addEventListener('pointercancel', end);
    canvas.addEventListener('lostpointercapture', (event) => {
      if (this.drag && this.drag.pointerId === event.pointerId) {
        this.drag = null;
        this._emit(true);
      }
    });
  }

  _point(canvas, event) {
    const rect = canvas.getBoundingClientRect();
    if (rect.width < 2 || rect.height < 2) return null;
    const x = ((event.clientX - rect.left) / rect.width) * BACKING;
    const y = ((event.clientY - rect.top) / rect.height) * BACKING;
    return { x: Math.max(0, Math.min(BACKING, x)), y: Math.max(0, Math.min(BACKING, y)) };
  }

  _outerRadius() {
    return 228;
  }

  _innerRadius() {
    return 192;
  }

  _midRadius() {
    return (this._outerRadius() + this._innerRadius()) / 2;
  }

  _applyRing(point) {
    const cx = BACKING / 2;
    const cy = BACKING / 2;
    let angle = (Math.atan2(point.y - cy, point.x - cx) * 180) / Math.PI;
    if (angle < 0) angle += 360;
    this.h = angle % 360;
    // Starting from white, gray or near-black, make picking a hue feel useful.
    if (this.s < 0.2 || this.v < 0.25) {
      this.s = 1;
      this.v = Math.max(this.v, 0.86);
    }
  }

  _applySquare(point) {
    const inset = 14;
    const usable = BACKING - inset * 2;
    this.s = clamp01((point.x - inset) / usable);
    this.v = 1 - clamp01((point.y - inset) / usable);
  }

  _emit(final) {
    if (typeof this.onChange === 'function') this.onChange(this.getHex(), { final });
  }

  getHex() {
    return hsvToHex(this.h, this.s, this.v);
  }

  getHsv() {
    return { h: this.h, s: this.s, v: this.v };
  }

  /** Update the picker from an external colour (e.g. palette tap or RGB slider). */
  setColor(hex) {
    if (typeof hex !== 'string' || !/^#[0-9a-fA-F]{6}$/.test(hex)) return;
    const rgb = hexToRgb(hex);
    const hsv = rgbToHsv(rgb.r, rgb.g, rgb.b);
    if (hsv.v <= 0.001) {
      // Black has no hue and no saturation; keep the previous ones.
      this.v = 0;
    } else {
      this.v = hsv.v;
      if (hsv.s <= 0.001) {
        this.s = 0;
      } else {
        this.s = hsv.s;
        this.h = hsv.h;
      }
    }
    this.render();
  }

  render() {
    this._renderRing();
    this._renderSquare();
  }

  _renderRing() {
    const ctx = this.ringCtx;
    const cx = BACKING / 2;
    const cy = BACKING / 2;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, BACKING, BACKING);
    const outer = this._outerRadius();
    const inner = this._innerRadius();
    const thickness = outer - inner;
    const mid = (outer + inner) / 2;
    ctx.lineCap = 'butt';
    ctx.lineWidth = thickness + 0.8;
    const steps = 360;
    for (let i = 0; i < steps; i++) {
      const a0 = ((i - 0.35) * Math.PI * 2) / steps;
      const a1 = ((i + 0.85) * Math.PI * 2) / steps;
      ctx.beginPath();
      ctx.strokeStyle = hsvToHex(i, 1, 1);
      ctx.arc(cx, cy, mid, a0, a1);
      ctx.stroke();
    }
    // Soft inner/outer rims help the ring read as a physical dial.
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = 'rgba(255,255,255,0.16)';
    ctx.beginPath();
    ctx.arc(cx, cy, outer + 0.5, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(0,0,0,0.35)';
    ctx.beginPath();
    ctx.arc(cx, cy, inner - 0.5, 0, Math.PI * 2);
    ctx.stroke();

    const angle = (this.h * Math.PI) / 180;
    const kx = cx + Math.cos(angle) * mid;
    const ky = cy + Math.sin(angle) * mid;
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.45)';
    ctx.shadowBlur = 8;
    ctx.beginPath();
    ctx.arc(kx, ky, 13.5, 0, Math.PI * 2);
    ctx.fillStyle = hsvToHex(this.h, 1, 1);
    ctx.fill();
    ctx.restore();
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#fff';
    ctx.beginPath();
    ctx.arc(kx, ky, 13.5, 0, Math.PI * 2);
    ctx.stroke();
    ctx.lineWidth = 1;
    ctx.strokeStyle = 'rgba(0,0,0,0.28)';
    ctx.beginPath();
    ctx.arc(kx, ky, 16.5, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  _renderSquare() {
    const ctx = this.squareCtx;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, BACKING, BACKING);
    const pure = hsvToHex(this.h, 1, 1);
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, BACKING, BACKING);
    const horizontal = ctx.createLinearGradient(0, 0, BACKING, 0);
    horizontal.addColorStop(0, '#FFFFFF');
    horizontal.addColorStop(1, pure);
    ctx.fillStyle = horizontal;
    ctx.fillRect(0, 0, BACKING, BACKING);
    const vertical = ctx.createLinearGradient(0, 0, 0, BACKING);
    vertical.addColorStop(0, 'rgba(0,0,0,0)');
    vertical.addColorStop(0.5, 'rgba(0,0,0,0.32)');
    vertical.addColorStop(1, 'rgba(0,0,0,1)');
    ctx.fillStyle = vertical;
    ctx.fillRect(0, 0, BACKING, BACKING);

    const inset = 14;
    const usable = BACKING - inset * 2;
    const x = inset + this.s * usable;
    const y = inset + (1 - this.v) * usable;
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.45)';
    ctx.shadowBlur = 6;
    ctx.beginPath();
    ctx.arc(x, y, 10.5, 0, Math.PI * 2);
    ctx.fillStyle = hsvToHex(this.h, this.s, this.v);
    ctx.fill();
    ctx.restore();
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#fff';
    ctx.beginPath();
    ctx.arc(x, y, 10.5, 0, Math.PI * 2);
    ctx.stroke();
    ctx.lineWidth = 1.25;
    ctx.strokeStyle = 'rgba(0,0,0,0.4)';
    ctx.beginPath();
    ctx.arc(x, y, 13.3, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }
}

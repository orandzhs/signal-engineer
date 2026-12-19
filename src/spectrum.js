// SPDX-License-Identifier: AGPL-3.0-or-later
// SPDX-FileCopyrightText: Copyright (C) 2026 orandzhs
// Signal Engineer: free software under GNU AGPL v3.0 or later; see LICENSE.

// Live SDR++-style FFT + scrolling waterfall with minimal, forgiving controls.
import { clamp, lerp } from './utils.js';

const BINS = 384;
const DB_TOP = -48, DB_BOT = -118;

// Calm, magenta-free instrument palettes: noise floor stays near background; real carriers read clearly.
const WF_SECONDS = 4;
const PALETTES = {
  graphite: [[0, 10, 13, 17], [0.18, 15, 20, 26], [0.38, 28, 37, 46], [0.58, 58, 71, 84], [0.78, 122, 136, 150], [0.92, 196, 206, 216], [1, 245, 248, 250]],
  phosphor: [[0, 9, 13, 12], [0.20, 13, 24, 21], [0.42, 23, 54, 45], [0.64, 46, 104, 85], [0.84, 118, 175, 152], [1, 226, 242, 234]],
  amber: [[0, 13, 12, 10], [0.20, 24, 21, 17], [0.42, 56, 47, 31], [0.64, 118, 98, 55], [0.84, 194, 166, 106], [1, 243, 234, 214]],
};
// Legacy saved keys never re-introduce magenta/purple.
const PALETTE_ALIAS = { magma: 'graphite', ice: 'graphite', navy: 'graphite' };

function buildLut(name) {
  const key = PALETTE_ALIAS[name] || name;
  const stops = PALETTES[key] || PALETTES.graphite;
  const lut = new Uint8ClampedArray(256 * 4);
  for (let i = 0; i < 256; i++) {
    const t = i / 255;
    let a = stops[0], b = stops[stops.length - 1];
    for (let s = 0; s < stops.length - 1; s++) {
      if (t >= stops[s][0] && t <= stops[s + 1][0]) { a = stops[s]; b = stops[s + 1]; break; }
    }
    const k = clamp((t - a[0]) / (b[0] - a[0] || 1), 0, 1);
    lut[i * 4] = Math.round(lerp(a[1], b[1], k));
    lut[i * 4 + 1] = Math.round(lerp(a[2], b[2], k));
    lut[i * 4 + 2] = Math.round(lerp(a[3], b[3], k));
    lut[i * 4 + 3] = 255;
  }
  return lut;
}

export class SpectrumEngine {
  constructor(getScenario, onChange) {
    this.getScenario = getScenario;
    this.onChange = onChange || (() => {});
    this.centerMHz = 1805;
    this.spanMHz = 40;
    this.vfoMHz = 1805;
    this.bwMHz = 10;
    this.cmap = 'graphite';
    this.luts = { graphite: buildLut('graphite'), phosphor: buildLut('phosphor'), amber: buildLut('amber') };
    this.bins = new Float32Array(BINS).fill(-108);
    this.wfBins = new Float32Array(BINS).fill(-108);
    this.noiseFloor = -105;
    this.target = new Float32Array(BINS).fill(-108);
    this.peaks = [];
    this.measure = { powerDbm: -108, snrDb: 0, offTuneHz: 0, nearest: null, jammed: false };
    this.acc = 0;
    this.lastT = 0;
    this.markers = [];
    this.hintRogue = false;
    this.views = new Map();
    this.largeActiveFn = null;
    this.step = 0;
    this._needSeed = true;
  }

  setCmap(name) {
    const key = PALETTE_ALIAS[name] || name;
    if (!this.luts[key]) return;
    this.cmap = key;
    for (const v of this.views.values()) v.dirty = true;
  }

  _retime() {
    // Frequency axis changed: reseed immediately so old waterfall rows never sit under wrong MHz ticks.
    this._needSeed = true;
    for (const v of this.views.values()) { v.dirty = true; v.rowAcc = 0; }
  }

  setVfo(mhz, opts = {}) {
    if (opts.recenter && Math.abs(mhz - this.centerMHz) > 0.01) {
      this.centerMHz = mhz;
      this._retime();
    }
    this.vfoMHz = clamp(mhz, this.centerMHz - this.spanMHz / 2 + Math.min(.2,this.spanMHz*.05), this.centerMHz + this.spanMHz / 2 - Math.min(.2,this.spanMHz*.05));
    this.onChange(this.vfoMHz, this.inspectVfo());
  }

  nudge(deltaMHz) {
    const next = this.vfoMHz + deltaMHz;
    let shifted = false;
    if (next > this.centerMHz + this.spanMHz * 0.42) { this.centerMHz += deltaMHz; shifted = true; }
    if (next < this.centerMHz - this.spanMHz * 0.42) { this.centerMHz += deltaMHz; shifted = true; }
    if (shifted) this._retime();
    this.setVfo(next);
  }

  setBandwidth(mhz) {
    if(!Number.isFinite(mhz))return;
    this.bwMHz=clamp(mhz,.001,100);
    this.manualBandwidth=true;
    this.onChange(this.vfoMHz,this.inspectVfo());
  }

  setSpan(span, anchorMHz = this.vfoMHz) {
    if (!Number.isFinite(span)) return;
    const oldSpan=this.spanMHz,nextSpan=clamp(span,.01,100);
    if(Math.abs(nextSpan-oldSpan)<1e-9)return;
    const ratio=(anchorMHz-this.centerMHz)/oldSpan;
    this.spanMHz=nextSpan;
    this.centerMHz=Math.max(nextSpan/2,anchorMHz-ratio*nextSpan);
    // Display zoom must not silently change receiver bandwidth.
    this._retime();
    this.setVfo(this.vfoMHz);
  }

  zoom(factor, anchorMHz = this.vfoMHz) {
    this.setSpan(this.spanMHz*factor,anchorMHz);
  }

  resetView(fc = 1805, span = 40, vfo = fc, opts = {}) {
    this.centerMHz = fc;
    this.spanMHz = span;
    this.vfoMHz = vfo;
    if(!this.manualBandwidth)this.bwMHz = span <= 12 ? 4 : 10;
    if (!opts.keepMarkers) this.markers = [];
    if (!opts.keepHint) this.hintRogue = false;
    this._needSeed = true;
    for (const v of this.views.values()) { v.dirty = true; v.lastT = 0; v.rowAcc = 0; }
    this.onChange(this.vfoMHz, this.inspectVfo());
  }

  snapToPeak() {
    const sc = this.getScenario();
    const visible = (sc.signals || []).filter(s => Math.abs(s.fcMHz - this.centerMHz) <= this.spanMHz * 0.55);
    const target = visible.find(s => s.kind === 'rogue') || visible.slice().sort((a, b) => b.levelDbm - a.levelDbm)[0];
    if (!target) return null;
    const nextCenter = (target.fcMHz > 1700 && target.fcMHz < 1900) ? clamp(target.fcMHz, 1770, 1845) : target.fcMHz;
    const nextSpan = target.kind === 'rogue' ? Math.min(this.spanMHz, 24) : this.spanMHz;
    if (Math.abs(nextCenter - this.centerMHz) > 0.01 || Math.abs(nextSpan - this.spanMHz) > 0.01) {
      this.centerMHz = nextCenter;
      this.spanMHz = nextSpan;
      this._retime();
    }
    this.setVfo(target.fcMHz);
    return target;
  }

  visibleSignals() {
    const sc = this.getScenario();
    const f0 = this.centerMHz - this.spanMHz / 2 - 1, f1 = this.centerMHz + this.spanMHz / 2 + 1;
    return (sc.signals || [])
      .filter(s => s && s.fcMHz >= f0 && s.fcMHz <= f1)
      .slice()
      .sort((a, b) => (b.kind === 'rogue' ? 1000 : b.levelDbm) - (a.kind === 'rogue' ? 1000 : a.levelDbm));
  }

  inspectVfo() {
    const sc = this.getScenario();
    const sigs = (sc.signals || []).filter(s => s && s.levelDbm > -116);
    const half = this.bwMHz / 2;
    let best = null, bestScore = Infinity;
    for (const s of sigs) {
      const bw = Math.max(.001, s.bwMHz || 4);
      const dist = Math.abs(s.fcMHz - this.vfoMHz);
      const reach = Math.min(half + bw / 2, bw / 2 + Math.min(half, 1.6));
      if (dist > reach) continue;
      const rogueExact = s.kind === 'rogue' && dist <= Math.max(1.2, bw * 0.6);
      const score = (rogueExact ? -10 : 0) + dist / Math.max(0.35, bw / 2) - (s.levelDbm + 100) * 0.002;
      if (score < bestScore) { bestScore = score; best = s; }
    }
    const rogue = sigs.find(s => s.kind === 'rogue' && Math.abs(s.fcMHz - this.centerMHz) <= this.spanMHz * 0.65) || null;
    const onRogue = !!(rogue && Math.abs(rogue.fcMHz - this.vfoMHz) <= Math.max(1.2, (rogue.bwMHz || 5) * 0.6));
    return { hit: onRogue ? rogue : best, onRogue, rogue, vfoMHz: this.vfoMHz };
  }

  addMarker(note = '') {
    const info = this.inspectVfo();
    const m = { fcMHz: this.vfoMHz, powerDbm: this.measure.powerDbm, snrDb: this.measure.snrDb, onRogue: info.onRogue, note, id: Date.now() };
    this.markers.push(m);
    if (this.markers.length > 4) this.markers.shift();
    return m;
  }

  update(dt, tSec) {
    const sc = this.getScenario();
    this.step++;
    const f0 = this.centerMHz - this.spanMHz / 2;
    const df = this.spanMHz / (BINS - 1);
    const noiseBase = (sc.noiseDbm != null ? sc.noiseDbm : -105);
    for (let i = 0; i < BINS; i++) {
      const f = f0 + i * df;
      let p = noiseBase + Math.sin(i * 0.71 + tSec * 1.4) * 0.7 + (Math.random() - 0.5) * 1.6;
      for (const s of sc.signals || []) {
        const bw = Math.max(.001, s.bwMHz || 6);
        const off = Math.abs(f - s.fcMHz) / (bw / 2);
        let lvl = -160;
        if (s.kind === 'rogue') {
          const wob = Math.sin(tSec * 1.9 + i * 0.07) * 1.6 + Math.sin(tSec * 3.8) * 0.9;
          if (off < 1) lvl = s.levelDbm + wob - 5.5 * off ** 4 + (Math.random() - 0.5) * 1.8;
          // Self-oscillation spike at the edge of a cheap repeater passband.
          const spikeF = s.fcMHz + bw * 0.42 + Math.sin(tSec * 1.3) * 0.18;
          const sd = Math.abs(f - spikeF);
          if (sd < Math.max(0.18, df * 1.6)) lvl = Math.max(lvl, s.levelDbm + 4.5 - sd * 9 + wob);
        } else if(s.kind==='tvAnalog') {
          // Illustrative occupied TV channel with a picture-carrier shoulder,
          // not a narrow mobile-radio tone or a real PAL/SECAM encoder.
          if(off<1)lvl=s.levelDbm-5-3*off;
          const carrier=Math.abs(f-(s.fcMHz-bw*.28));
          if(carrier<Math.max(df*2,bw*.025))lvl=Math.max(lvl,s.levelDbm-carrier/Math.max(df,bw*.025)*3);
        } else if (s.kind === 'tone' || s.kind === 'gsm' || s.kind === 'damps' || s.kind === 'nmt' || s.kind === 'ssb') {
          const sd = Math.abs(f - s.fcMHz);
          const isGsm = s.kind === 'gsm', isDa = s.kind === 'damps';
          // Keep narrow carriers >= ~3 bins wide so 3-bin dB smoothing does not erase them on the waterfall.
          const wN = Math.max(isGsm ? 0.18 : 0.15, df * 2.2);
          if (sd < wN) {
            let pulse = 0;
            if (isGsm && s.bursts) pulse = Math.sin(tSec * 10.5 + s.fcMHz * 2.1) > -0.35 ? 0 : -9;
            else if (isDa) pulse = Math.sin(tSec * (s.pulsing ? 7.2 : 2.2) + s.fcMHz) > 0.1 ? 0 : (s.pulsing ? -12 : -2.5);
            else if (s.kind === 'ssb') pulse = Math.sin(tSec * 13.0 + s.fcMHz) > 0.25 ? 0 : -13;
            else if (s.pulsing) pulse = Math.sin(tSec * 3.4) > 0.2 ? 0 : -16;
            lvl = s.levelDbm - (sd / wN) ** 2 * 6.5 + pulse + (Math.random() - 0.5) * 0.8;
          }
        } else {
          // OFDM-like block: flat top, steep shoulders, subcarrier ripple & centre pilot.
          const ripple = Math.sin(i * 1.9 + tSec * 3) * 0.5 + (Math.random() - 0.5) * 1.1;
          if (off <= 0.9) lvl = s.levelDbm + ripple;
          else if (off < 1.12) lvl = s.levelDbm - ((off - 0.9) / 0.22) * 24 + ripple;
          if (Math.abs(f - s.fcMHz) < df * 0.9) lvl += 3;
          if (s.fading) lvl -= (Math.sin(tSec * 2.2) > 0.35 ? 18 : 2);
        }
        if (lvl > p) p = 10 * Math.log10(10 ** (p / 10) + 10 ** (lvl / 10));
      }
      this.target[i] = p;
      if (this._needSeed) { this.bins[i] = p; this.wfBins[i] = p; }
      else {
        this.bins[i] = lerp(this.bins[i], p, clamp(dt * 10, 0.08, 0.6));
        this.wfBins[i] = lerp(this.wfBins[i], p, clamp(dt * 5, 0.05, 0.35));
      }
    }
    if (this._needSeed) { this.noiseFloor = noiseBase; this._needSeed = false; }

    // VFO measurement: max bin inside passband, noise estimated from lower quartile across view.
    const halfBins = Math.max(1, Math.round((this.bwMHz / 2) / df));
    const vIdx = clamp(Math.round((this.vfoMHz - f0) / df), 0, BINS - 1);
    let peak = -140;
    for (let i = Math.max(0, vIdx - halfBins); i <= Math.min(BINS - 1, vIdx + halfBins); i++) peak = Math.max(peak, this.bins[i]);
    const sorted = Array.from(this.bins).sort((a, b) => a - b);
    // Dense views (e.g. several LTE blocks filling >80% of bins) must not mistake carrier bottoms for thermal noise.
    const floor = Math.min(sorted[Math.floor(BINS * 0.12)], noiseBase + 2.5);
    this.noiseFloor = Math.max(floor, noiseBase);
    const nearest = (sc.signals || []).slice().sort((a, b) => Math.abs(a.fcMHz - this.vfoMHz) - Math.abs(b.fcMHz - this.vfoMHz))[0] || null;
    this.measure = {
      powerDbm: peak,
      snrDb: clamp(peak - Math.max(floor, noiseBase), -5, 42),
      offTuneHz: nearest ? (this.vfoMHz - nearest.fcMHz) * 1e6 : 9e6,
      nearest,
      jammed: !!(sc.signals || []).some(s => s.kind === 'rogue'),
      vIdx,
    };
    // Track a few local maxima for unobtrusive peak labels.
    if (this.step % 6 === 0) {
      const pk = [];
      for (let i = 3; i < BINS - 3; i++) {
        const v = this.bins[i];
        if (v > noiseBase + 8 && v >= this.bins[i - 2] && v >= this.bins[i + 2] && v >= this.bins[i - 3] && v >= this.bins[i + 3]) {
          pk.push({ i, v, f: f0 + i * df });
        }
      }
      pk.sort((a, b) => b.v - a.v);
      const chosen = [];
      for (const c of pk) {
        if (chosen.every(o => Math.abs(o.i - c.i) > Math.max(14, Math.round(3.2 / df)))) chosen.push(c);
        if (chosen.length >= 4) break;
      }
      this.peaks = chosen;
    }
  }

  _view(canvas, large) {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const rect = canvas.getBoundingClientRect();
    const w = Math.max(80, Math.round(rect.width)), h = Math.max(80, Math.round(rect.height));
    let v = this.views.get(canvas);
    if (!v) {
      v = { w: 0, h: 0, dpr, wf: document.createElement('canvas'), rowAcc: 0, lastT: 0, dirty: true, drag: null };
      this.views.set(canvas, v);
      this._bind(canvas, v, large);
    }
    if (v.w !== w || v.h !== h || v.dpr !== dpr) {
      v.w = w; v.h = h; v.dpr = dpr;
      canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
      v.wf.width = w; v.wf.height = Math.max(20, Math.round(h * (large ? 0.56 : 0.52)));
      v.dirty = true; v.lastT = 0;
    }
    return v;
  }

  _bind(canvas, v, large) {
    const freqAt = e => {
      const r = canvas.getBoundingClientRect();
      const left = large ? 40 : 30, right = 10;
      const t = clamp((e.clientX - r.left - left) / Math.max(20, r.width - left - right), 0, 1);
      return this.centerMHz - this.spanMHz / 2 + t * this.spanMHz;
    };
    const allowed = () => !large || !this.largeActiveFn || this.largeActiveFn();
    canvas.addEventListener('pointerdown', e => {
      if (!allowed()) return;
      e.preventDefault();
      e.stopPropagation();
      canvas.setPointerCapture?.(e.pointerId);
      v.drag = { x: e.clientX, vfo: this.vfoMHz, moved: false, pointerId: e.pointerId };
      this.setVfo(freqAt(e));
    });
    canvas.addEventListener('pointermove', e => {
      if (!allowed() || !v.drag) return;
      if (Math.abs(e.clientX - v.drag.x) > 3) v.drag.moved = true;
      this.setVfo(freqAt(e));
    });
    const up = e => {
      if (v.drag && allowed()) e.stopPropagation();
      v.drag = null;
    };
    canvas.addEventListener('pointerup', up);
    canvas.addEventListener('pointercancel', () => { v.drag = null; });
    canvas.addEventListener('wheel', e => {
      if (!allowed()) return;
      e.preventDefault();
      this.zoom(e.deltaY > 0 ? 1.18 : 0.85, freqAt(e));
    }, { passive: false });
  }

  // Contrast referenced to the measured noise floor: hiss stays dark, carriers stand out without neon.
  _wfLevel(db) {
    const lo = (this.noiseFloor != null ? this.noiseFloor : DB_BOT + 12) + 2.2;
    const hi = Math.max(-62, lo + 34);
    return Math.pow(clamp((db - lo) / (hi - lo), 0, 1), 1.12);
  }

  _smoothBin(i) {
    const a = this.wfBins[Math.max(0, i - 1)], b = this.wfBins[i], c = this.wfBins[Math.min(BINS - 1, i + 1)];
    return a * 0.22 + b * 0.56 + c * 0.22;
  }

  _writeWfRow(wctx, ww, y, lut, age = 0) {
    const img = wctx.createImageData(ww, 1);
    const d = img.data;
    for (let x = 0; x < ww; x++) {
      const bi = clamp(Math.round((x / Math.max(1, ww - 1)) * (BINS - 1)), 0, BINS - 1);
      const drift = age ? Math.sin(bi * 0.19 + age * 0.31) * 0.45 : 0;
      const li = Math.round(this._wfLevel(this._smoothBin(bi) + drift) * 255) * 4;
      const p = x * 4;
      d[p] = lut[li]; d[p + 1] = lut[li + 1]; d[p + 2] = lut[li + 2]; d[p + 3] = 255;
    }
    wctx.putImageData(img, 0, y);
  }

  draw(canvas, opts = {}) {
    const large = !!opts.large;
    const v = this._view(canvas, large);
    if (v.w < 40 || v.h < 40) return;
    const ctx = canvas.getContext('2d');
    const { w, h, dpr } = v;
    const now = opts.tSec || 0;
    // Independent clock per view: mini + large canvases no longer steal dt from each other.
    const dt = v.lastT ? clamp(now - v.lastT, 0, 0.1) : 1 / 60;
    v.lastT = now;
    const accent = opts.accent || '#fe8019';
    const left = large ? 42 : 30, right = large ? 14 : 8, top = large ? (w < 680 ? 74 : 44) : 10;
    const fftH = Math.round((h - top) * (large ? 0.46 : 0.80));
    const splitY = top + fftH + (large ? 18 : 13);
    const wfH = Math.max(12, h - splitY - 4);
    const plotW = w - left - right;
    const f0 = this.centerMHz - this.spanMHz / 2;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.textAlign = 'left'; ctx.globalAlpha = 1;
    ctx.fillStyle = '#0b0e12';
    ctx.fillRect(0, 0, w, h);

    // Quiet neutral grid
    ctx.strokeStyle = large ? 'rgba(255,255,255,.075)' : 'rgba(255,255,255,.06)';
    ctx.lineWidth = 1;
    ctx.font = `${large ? 10 : 8.5}px "JetBrains Mono", Consolas, monospace`;
    ctx.fillStyle = '#7f8b98';
    for (let db = -50; db >= -110; db -= 20) {
      const y = top + ((DB_TOP - db) / (DB_TOP - DB_BOT)) * fftH;
      ctx.beginPath(); ctx.moveTo(left, y + 0.5); ctx.lineTo(w - right, y + 0.5); ctx.stroke();
      ctx.fillText(String(db), 4, y + 3);
    }
    const nTicks = large ? 8 : 5;
    for (let k = 0; k <= nTicks; k++) {
      const x = left + (k / nTicks) * plotW;
      ctx.beginPath(); ctx.moveTo(x + 0.5, top); ctx.lineTo(x + 0.5, top + fftH); ctx.stroke();
      const f = f0 + (k / nTicks) * this.spanMHz;
      const label = f.toFixed(this.spanMHz<.1?4:this.spanMHz<1?3:this.spanMHz<10?2:1);
      ctx.fillStyle = '#8d99a6';
      ctx.textAlign = k === 0 ? 'left' : (k === nTicks ? 'right' : 'center');
      ctx.fillText(label, x, splitY - 5);
    }
    ctx.textAlign = 'left';

    // VFO passband: thin neutral bracket, no colored wash
    const xOf = f => left + ((f - f0) / this.spanMHz) * plotW;
    const vX = xOf(this.vfoMHz);
    const bwPx = Math.max(4, (this.bwMHz / this.spanMHz) * plotW);
    ctx.fillStyle = 'rgba(255,255,255,.045)';
    ctx.fillRect(vX - bwPx / 2, top, bwPx, fftH);
    ctx.strokeStyle = 'rgba(220,228,236,.45)';
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.moveTo(vX - bwPx / 2 + 0.5, top); ctx.lineTo(vX - bwPx / 2 + 0.5, top + fftH);
    ctx.moveTo(vX + bwPx / 2 - 0.5, top); ctx.lineTo(vX + bwPx / 2 - 0.5, top + fftH);
    ctx.stroke();
    ctx.setLineDash([]);

    // Steady anomaly bracket after dispatcher hint (no pulsing)
    const sc = this.getScenario();
    const rogue = (sc.signals || []).find(s => s.kind === 'rogue');
    if (this.hintRogue && rogue) {
      const rx = xOf(rogue.fcMHz);
      const rw = (rogue.bwMHz / this.spanMHz) * plotW;
      ctx.strokeStyle = 'rgba(201,154,69,.8)';
      ctx.setLineDash([4, 3]);
      ctx.strokeRect(rx - rw / 2 - 3 + 0.5, top + 3.5, rw + 6, fftH - 7);
      ctx.setLineDash([]);
    }

    // FFT trace + very light fill
    const yOf = db => top + clamp((DB_TOP - db) / (DB_TOP - DB_BOT), 0, 1) * fftH;
    const grad = ctx.createLinearGradient(0, top, 0, top + fftH);
    grad.addColorStop(0, 'rgba(232,237,242,.16)');
    grad.addColorStop(0.65, 'rgba(160,175,190,.05)');
    grad.addColorStop(1, 'rgba(120,135,150,0)');
    ctx.beginPath();
    ctx.moveTo(left, top + fftH);
    for (let i = 0; i < BINS; i++) ctx.lineTo(left + (i / (BINS - 1)) * plotW, yOf(this.bins[i]));
    ctx.lineTo(w - right, top + fftH);
    ctx.closePath();
    ctx.fillStyle = grad;
    ctx.fill();

    ctx.beginPath();
    for (let i = 0; i < BINS; i++) {
      const x = left + (i / (BINS - 1)) * plotW, y = yOf(this.bins[i]);
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.strokeStyle = '#edf1f5';
    ctx.lineWidth = large ? 1.4 : 1.05;
    ctx.stroke();

    // VFO center line
    ctx.strokeStyle = accent;
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(vX + 0.5, top - 3); ctx.lineTo(vX + 0.5, top + fftH + 2); ctx.stroke();
    ctx.fillStyle = accent;
    ctx.beginPath(); ctx.moveTo(vX - 4, top - 3); ctx.lineTo(vX + 4, top - 3); ctx.lineTo(vX, top + 2); ctx.fill();

    // Peak callouts & markers
    if (large) {
      ctx.font = '9.5px "JetBrains Mono", Consolas, monospace';
      for (const p of this.peaks) {
        const x = left + (p.i / (BINS - 1)) * plotW, y = yOf(p.v);
        const sig = (sc.signals || []).find(s => Math.abs(s.fcMHz - p.f) < Math.max(1, (s.bwMHz || 4) / 2));
        ctx.fillStyle = sig && sig.kind === 'rogue' ? '#dfba73' : '#b9c4cf';
        ctx.fillText(`${p.f.toFixed(1)}`, clamp(x - 16, left, w - right - 36), Math.max(top + 10, y - 5));
      }
    }
    for (const m of this.markers) {
      const mx = xOf(m.fcMHz);
      if (mx < left || mx > w - right) continue;
      ctx.strokeStyle = m.onRogue ? '#dfba73' : '#c9d2dc';
      ctx.setLineDash([2, 3]);
      ctx.beginPath(); ctx.moveTo(mx, top); ctx.lineTo(mx, top + fftH); ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = m.onRogue ? '#dfba73' : '#c9d2dc';
      ctx.fillText('⌖', mx - 4, top + 11);
    }

    // Waterfall: full-height prefill + time-calibrated scroll (~WF_SECONDS top to bottom).
    if (v.dirty || v.wf.height !== Math.round(wfH) || v.wf.width !== Math.max(20, Math.round(plotW))) {
      v.wf.width = Math.max(20, Math.round(plotW));
      v.wf.height = Math.max(12, Math.round(wfH));
      const wctx = v.wf.getContext('2d');
      wctx.fillStyle = '#0a0d11'; wctx.fillRect(0, 0, v.wf.width, v.wf.height);
      const lut = this.luts[this.cmap] || this.luts.graphite;
      for (let r = v.wf.height - 1; r >= 0; r--) this._writeWfRow(wctx, v.wf.width, r, lut, r);
      v.dirty = false; v.rowAcc = 0;
    }
    const wctx = v.wf.getContext('2d');
    const rate = clamp(v.wf.height / WF_SECONDS, 4, 120);
    v.rowAcc += opts.paused ? 0 : dt * rate;
    const rows = Math.min(8, Math.floor(v.rowAcc));
    if (rows > 0) {
      v.rowAcc -= rows;
      const ww = v.wf.width;
      wctx.drawImage(v.wf, 0, rows);
      const lut = this.luts[this.cmap] || this.luts.graphite;
      for (let r = 0; r < rows; r++) this._writeWfRow(wctx, ww, r, lut, 0);
    }
    ctx.drawImage(v.wf, left, splitY, plotW, wfH);
    ctx.strokeStyle = '#28303a';
    ctx.strokeRect(left + 0.5, splitY + 0.5, plotW - 1, wfH - 1);
    // Subtle VFO guide in waterfall
    ctx.strokeStyle = 'rgba(232,237,242,.35)';
    ctx.beginPath(); ctx.moveTo(vX + 0.5, splitY); ctx.lineTo(vX + 0.5, splitY + wfH); ctx.stroke();
    ctx.fillStyle = '#7f8b98';
    ctx.font = `${large ? 9.5 : 8}px "JetBrains Mono", Consolas, monospace`;
    ctx.fillText('0 с', 4, splitY + 10);
    if (large && wfH > 90) ctx.fillText('−2 с', 4, splitY + Math.round(wfH / 2) + 3);
    ctx.fillText(`−${WF_SECONDS} с`, 4, splitY + wfH - 4);
    if (large) {
      const cap = `SPAN ${this.spanMHz.toFixed(this.spanMHz<1?3:1)} МГц · полоса ${this.bwMHz} МГц`;
      ctx.font = '9.5px "JetBrains Mono", Consolas, monospace';
      const cw = ctx.measureText(cap).width + 12;
      ctx.fillStyle = 'rgba(11,14,18,.88)';
      ctx.fillRect(w - right - cw - 5, splitY + wfH - 20, cw, 16);
      ctx.fillStyle = '#9aa6b2'; ctx.textAlign = 'right';
      ctx.fillText(cap, w - right - 10, splitY + wfH - 8);
      ctx.textAlign = 'left';
    }
  }
}

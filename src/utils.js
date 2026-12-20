// SPDX-License-Identifier: AGPL-3.0-or-later
// SPDX-FileCopyrightText: Copyright (C) 2026 orandzhs
// Signal Engineer: free software under GNU AGPL v3.0 or later; see LICENSE.

export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
// Position a measured floating readout inside its own viewport, including edges.
export function floatingBoxPosition(x,y,w,h,boxW,boxH){
 const pad=8;
 const left=x+14+boxW>w-pad?x-boxW-14:x+14;
 const top=y+12+boxH>h-pad?y-boxH-12:y+12;
 return {left:clamp(left,pad,Math.max(pad,w-boxW-pad)),top:clamp(top,pad,Math.max(pad,h-boxH-pad))};
}
export const lerp = (a, b, t) => a + (b - a) * t;
export const invLerp = (a, b, v) => clamp((v - a) / (b - a), 0, 1);
export const smoothstep = (a, b, v) => { const t = invLerp(a, b, v); return t * t * (3 - 2 * t); };
export const rad = d => d * Math.PI / 180;
export const deg = r => r * 180 / Math.PI;
export const dist = (x1, y1, x2, y2) => Math.hypot(x2 - x1, y2 - y1);
export const wrap180 = a => ((a + 180) % 360 + 360) % 360 - 180;
export const wrap360 = a => ((a % 360) + 360) % 360;
// Angle convention: 0 deg = North (+up, i.e. -y), clockwise.
export const bearingDeg = (x1, y1, x2, y2) => wrap360(deg(Math.atan2(x2 - x1, -(y2 - y1))));
export const dirVec = az => ({ x: Math.sin(rad(az)), y: -Math.cos(rad(az)) });

export const dbSum = vals => {
  let max = -200;
  for (const v of vals) if (v > max) max = v;
  if (max < -180) return -200;
  let s = 0;
  for (const v of vals) if (v > -170) s += Math.pow(10, (v - max) / 10);
  return max + 10 * Math.log10(s || 1e-20);
};

export function fmtInt(n) { return Math.round(n).toLocaleString('ru-RU'); }
export function fmtFreqHz(hz) {
  const mhz = hz / 1e6;
  return mhz.toFixed(3).replace('.', ',') + ' МГц';
}
export function fmtDb(v, digits = 1) {
  if (!Number.isFinite(v) || v < -180) return '—';
  return v.toFixed(digits).replace('.', ',') + ' дБ';
}
export function fmtDbm(v, digits = 1) {
  if (!Number.isFinite(v) || v < -180) return 'нет сигнала';
  return v.toFixed(digits).replace('.', '.') + ' dBm';
}
export function fmtKm(km) {
  return (km < 1 ? Math.round(km * 1000) + ' м' : km.toFixed(2).replace('.', ',') + ' км');
}
export function fmtTime(sec) {
  sec = Math.max(0, Math.floor(sec));
  const m = Math.floor(sec / 60), s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}
export function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const storage = {
  get(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw == null ? fallback : JSON.parse(raw);
    } catch { return fallback; }
  },
  set(key, val) {
    try { localStorage.setItem(key, JSON.stringify(val)); } catch { /* sandboxed iframe / private mode */ }
  },
};

export function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

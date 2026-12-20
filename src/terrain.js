// SPDX-License-Identifier: AGPL-3.0-or-later
// SPDX-FileCopyrightText: Copyright (C) 2026 orandzhs
// Signal Engineer: free software under GNU AGPL v3.0 or later; see LICENSE.

// Primorye-inspired coastal terrain + transparent RF model.
// Coordinates are in km: x east [0..8], y south [0..6].
import { clamp, lerp, deg, rad, wrap180, bearingDeg, dbSum, mulberry32, smoothstep } from './utils.js';
import { formatFor } from './data.js';

export const WORLD = { w: 8.0, h: 6.0, nx: 160, ny: 120 };
const CELL = WORLD.w / WORLD.nx; // 0.05 km = 50 m
export const RS_OFFSET_DB = 30; // wideband sector power -> reference-signal level (textbook simplification)

// Both maps use the same three panel patterns. A points north at 0°;
// B and C follow clockwise, spaced by 120°.
export function sectorGain(bearing, azimuth = 0) {
  let best = -30;
  for (let s = 0; s < 3; s++) {
    const dAz = wrap180(bearing - (azimuth + s * 120));
    best = Math.max(best, -Math.min(30, 12 * (dAz / 65) ** 2));
  }
  return best;
}

export function verticalGain(deltaHeight, dKm, tilt = 4) {
  const elevation = deg(Math.atan2(deltaHeight, dKm * 1000));
  return -Math.min(20, 12 * ((elevation + tilt) / 11) ** 2);
}

const gauss = (x, y, cx, cy, sx, sy, amp) => amp * Math.exp(-(((x - cx) / sx) ** 2 + ((y - cy) / sy) ** 2));

export function coastY(x) {
  return 3.96 - 0.44 * Math.exp(-(((x - 3.85) / 1.05) ** 2)) + 0.07 * Math.sin(x * 2.3);
}

function rawHeight(x, y) {
  if (y > coastY(x)) return -4 - (y - coastY(x)) * 8;
  let h = 15 + 3.5 * Math.sin(x * 1.7) * Math.cos(y * 1.4);
  h += gauss(x, y, 1.50, 1.42, 0.52, 0.46, 94);   // Сопка Сосновая (~110 m)
  // North-south saddle ridge separates west village from east FAP; P2 sits on its crest.
  h += gauss(x, y, 3.42, 2.08, 0.30, 0.40, 47);
  h += gauss(x, y, 3.44, 2.48, 0.28, 0.34, 34);
  h += gauss(x, y, 4.82, 1.68, 0.52, 0.44, 44);   // Восточная сопка
  h += gauss(x, y, 2.35, 0.48, 0.70, 0.40, 42);
  h += gauss(x, y, 4.30, 0.55, 0.65, 0.40, 38);
  h += gauss(x, y, 0.52, 2.52, 0.24, 0.24, 22);   // Кнолл опорного узла ядра
  h -= gauss(x, y, 2.20, 2.88, 0.62, 0.45, 12);   // Долина центра посёлка
  h -= gauss(x, y, 4.38, 2.72, 0.45, 0.35, 6);    // Терраса у ФАП
  // Smooth shore falloff
  const shore = coastY(x) - y;
  if (shore < 0.25) h = lerp(1.5, h, smoothstep(0, 0.25, shore));
  return Math.max(1.2, h);
}

export function createWorld() {
  const { nx, ny } = WORLD;
  const elev = new Float32Array(nx * ny);
  const land = new Uint8Array(nx * ny); // 0 water, 1 open, 2 forest, 3 village, 4 urban, 5 glass
  const rng = mulberry32(210826);
  const noise = new Float32Array(nx * ny);
  for (let i = 0; i < noise.length; i++) noise[i] = rng();

  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      const x = (i + 0.5) * CELL, y = (j + 0.5) * CELL;
      const idx = j * nx + i;
      elev[idx] = rawHeight(x, y);
      if (elev[idx] <= 0) { land[idx] = 0; continue; }
      const n = noise[(j >> 1) * nx + (i >> 1)];
      // Forest belt on hills & around dachas; clearings near village, roads and pads.
      const dachaD = Math.hypot(x - 1.35, y - 2.05);
      const hillForest = elev[idx] > 42 && n > 0.18;
      const dachaForest = dachaD < 0.48 && n > 0.12;
      land[idx] = (hillForest || dachaForest) ? 2 : 1;
      if (Math.hypot(x - 2.30, y - 2.88) < 0.42 || Math.hypot(x - 2.02, y - 2.72) < 0.20 || Math.hypot(x - 4.38, y - 2.68) < 0.30) land[idx] = 3;
      if (Math.hypot(x - 2.80, y - 3.28) < 0.24) land[idx] = 5;
      if (Math.hypot(x - 2.62, y - 3.18) < 0.18) land[idx] = 4;
    }
  }
  // Clear pads & core so placement is never inside dense trees.
  for (const p of [...PADS, CORE]) clearLand(land, elev, p.x, p.y, 0.09);
  return { elev, land };
}

function clearLand(land, elev, x, y, r) {
  const { nx, ny } = WORLD;
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const px = (i + 0.5) * CELL, py = (j + 0.5) * CELL;
    if (elev[j * nx + i] > 0 && Math.hypot(px - x, py - y) < r) land[j * nx + i] = 1;
  }
}

export const CORE = { id: 'core', name: 'Опорный узел · ядро сети', short: 'Ядро сети', x: 0.52, y: 2.52, mastH: 25 };

export const PADS = [
  { id: 'p1', name: 'Сопка Сосновая', x: 1.50, y: 1.42, cost: 28, note: 'Высоко · видно центр и дачи' },
  { id: 'p2', name: 'Сопка Ветров', x: 3.42, y: 2.08, cost: 28, note: 'Гребень хребта · видно обе стороны' },
  { id: 'p3', name: 'Опора у восточной трассы', x: 4.52, y: 2.16, cost: 28, note: 'Близко к ФАП · оптика вдоль дороги' },
  { id: 'p4', name: 'Береговая площадка', x: 2.42, y: 3.48, cost: 26, note: 'Низко у ЖК и причала · закрыта от дач' },
];

export const ROADS = [
  [[0.52, 2.52], [1.15, 2.62], [2.02, 2.76], [2.55, 3.00], [3.35, 2.98], [4.38, 2.68], [4.72, 2.30], [5.30, 1.82], [5.85, 1.55]],
  [[2.02, 2.76], [2.55, 3.15], [2.80, 3.30], [3.35, 3.52], [3.70, 3.60]],
  [[1.15, 2.62], [1.35, 2.10], [1.48, 1.62]],
  [[4.72, 2.30], [5.5, 2.6], [6.4, 2.85], [7.6, 3.1]],
  [[5.3, 1.82], [6.1, 1.4], [7.5, 1.1]],
];

export const BUILDINGS = [
  { id: 'core_b', name: 'Узел связи', x: 0.47, y: 2.57, w: 0.11, h: 0.08, height: 7, mat: 'concrete' },
  { id: 'school', name: 'Школа', x: 1.97, y: 2.69, w: 0.11, h: 0.07, height: 12, mat: 'school' },
  { id: 'fap', name: 'ФАП', x: 4.35, y: 2.67, w: 0.07, h: 0.06, height: 5, mat: 'fap' },
  { id: 'lcd1', name: 'ЖК «Меридиан» · башня 1', x: 2.74, y: 3.21, w: 0.08, h: 0.09, height: 42, mat: 'glass' },
  { id: 'lcd2', name: 'ЖК «Меридиан» · башня 2', x: 2.84, y: 3.29, w: 0.07, h: 0.08, height: 36, mat: 'glass' },
  { id: 'bc', name: 'Деловой корпус', x: 2.59, y: 3.14, w: 0.08, h: 0.07, height: 28, mat: 'glass' },
  { id: 'pier', name: 'Морской вокзал / причал', x: 3.60, y: 3.58, w: 0.12, h: 0.06, height: 8, mat: 'concrete' },
];

// Low-rise houses generated deterministically around village, dachas and east streets.
export const HOUSES = (() => {
  const rng = mulberry32(8021);
  const list = [];
  const addAround = (cx, cy, count, spread, mat) => {
    for (let k = 0; k < count; k++) {
      const a = rng() * Math.PI * 2, r = (0.25 + 0.75 * rng()) * spread;
      const x = cx + Math.cos(a) * r, y = cy + Math.sin(a) * r * 0.72;
      if (y > coastY(x) - 0.04) continue;
      if (rawHeight(x, y) > 55) continue;
      list.push({ x, y, w: 0.045 + rng() * 0.025, h: 0.035 + rng() * 0.02, height: mat === 'urban' ? 16 : 5, mat });
    }
  };
  addAround(2.30, 2.90, 24, 0.38, 'house');
  addAround(1.35, 2.06, 12, 0.32, 'dacha');
  addAround(4.38, 2.70, 13, 0.28, 'house');
  addAround(2.62, 3.20, 6, 0.14, 'urban');
  return list;
})();

export const CLUSTERS = [
  { id: 'central', name: 'Первая Речка · центр', short: 'Центр', icon: '⌂', x: 2.30, y: 2.90, r: 0.36, pop: 190, indoor: 6, kind: 'village' },
  { id: 'school', name: 'Школа и кружки', short: 'Школа', icon: '★', x: 2.02, y: 2.74, r: 0.13, pop: 90, indoor: 8, kind: 'village', critical: true, need: 'уроки и кружки онлайн' },
  { id: 'dacha', name: 'Склоны Первой Речки', short: 'Дачи', icon: '♣', x: 1.35, y: 2.06, r: 0.30, pop: 85, indoor: 5, kind: 'forest' },
  { id: 'glass', name: 'ЖК «Меридиан» (стекло-металл)', short: 'ЖК «Меридиан»', icon: '▥', x: 2.79, y: 3.26, r: 0.15, pop: 135, indoor: 15, kind: 'glass' },
  { id: 'pier', name: 'Амурский залив · набережная', short: 'Причал', icon: '≈', x: 3.55, y: 3.56, r: 0.24, pop: 55, indoor: 1, kind: 'open' },
  { id: 'fap', name: 'Вторая Речка · поликлиника', short: 'ФАП', icon: '✚', x: 4.38, y: 2.69, r: 0.26, pop: 95, indoor: 6, kind: 'village', critical: true, need: 'связь с врачом и вызов помощи' },
  { id: 'highway', name: 'Проспект 100-летия Владивостока', short: 'Трасса', icon: '⇄', x: 5.05, y: 1.88, r: 0.28, pop: 50, indoor: 3, kind: 'open' },
];

export function makeSubscribers() {
  const rng = mulberry32(1208);
  const pts = [];
  for (const c of CLUSTERS) {
    const n = 22;
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2 + rng() * 0.2;
      const r = c.r * Math.sqrt((k + 0.5) / n) * 0.92;
      let x = c.x + Math.cos(a) * r;
      let y = c.y + Math.sin(a) * r * 0.78;
      if (y > coastY(x) - 0.03) y = coastY(x) - 0.05;
      const h = Math.max(2, rawHeight(x, y));
      pts.push({ id: `${c.id}_${k}`, clusterId: c.id, x: k === 0 ? c.x : x, y: k === 0 ? c.y : y, h, weight: c.pop / n, indoor: c.indoor, kind: c.kind });
    }
  }
  return pts;
}

export class TerrainModel {
  constructor() {
    const w = createWorld();
    this.elev = w.elev;
    this.land = w.land;
    this.subs = makeSubscribers();
  }

  height(x, y) {
    const fx = clamp(x / CELL - 0.5, 0, WORLD.nx - 1.001);
    const fy = clamp(y / CELL - 0.5, 0, WORLD.ny - 1.001);
    const i = Math.floor(fx), j = Math.floor(fy);
    const tx = fx - i, ty = fy - j;
    const e = this.elev, nx = WORLD.nx;
    const a = e[j * nx + i], b = e[j * nx + i + 1], c = e[(j + 1) * nx + i], d = e[(j + 1) * nx + i + 1];
    return lerp(lerp(a, b, tx), lerp(c, d, tx), ty);
  }

  landAt(x, y) {
    const i = clamp(Math.floor(x / CELL), 0, WORLD.nx - 1);
    const j = clamp(Math.floor(y / CELL), 0, WORLD.ny - 1);
    return this.land[j * WORLD.nx + i];
  }

  isWater(x, y) { return this.height(x, y) <= 0 || y > coastY(x); }

  buildingAt(x, y) {
    for (const b of BUILDINGS) if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) return b;
    return null;
  }

  distToRoad(x, y) {
    let best = 99;
    for (const line of ROADS) for (let i = 0; i < line.length - 1; i++) {
      const [x1, y1] = line[i], [x2, y2] = line[i + 1];
      const dx = x2 - x1, dy = y2 - y1;
      const t = clamp(((x - x1) * dx + (y - y1) * dy) / (dx * dx + dy * dy), 0, 1);
      best = Math.min(best, Math.hypot(x - (x1 + t * dx), y - (y1 + t * dy)));
    }
    return best;
  }

  // Ray sample between antenna tip A and receiver B.
  trace(ax, ay, ah, bx, by, bh, opts = {}) {
    const dKm = Math.hypot(bx - ax, by - ay);
    const dM = Math.max(1, dKm * 1000);
    const steps = clamp(Math.ceil(dM / 35), 4, 140);
    let maxObs = -999, obsKm = 0, obsH = 0, forestKm = 0, buildLoss = 0, glassBlock = false;
    const targetB = opts.ignoreBuilding;
    const minX = Math.min(ax, bx) - 0.03, maxX = Math.max(ax, bx) + 0.03;
    const minY = Math.min(ay, by) - 0.03, maxY = Math.max(ay, by) + 0.03;
    const nearBuildings = BUILDINGS.filter(b => b !== targetB && b.id !== 'core_b' && b.x + b.w >= minX && b.x <= maxX && b.y + b.h >= minY && b.y <= maxY)
      .map(b => ({ b, top: Math.max(2, this.height(b.x + b.w / 2, b.y + b.h / 2)) + b.height }));
    for (let s = 1; s < steps; s++) {
      const t = s / steps;
      const x = lerp(ax, bx, t), y = lerp(ay, by, t);
      const d1 = dKm * t, d2 = dKm * (1 - t);
      const bulgeM = d1 * d2 * 0.0589; // k = 4/3 Earth bulge in metres (0.13 m at 3 km midpoint)
      const rayH = lerp(ah, bh, t) - bulgeM;
      const h = this.height(x, y);
      const obs = h - rayH;
      if (obs > maxObs) { maxObs = obs; obsKm = d1; obsH = h; }
      if (this.landAt(x, y) === 2) forestKm += dKm / steps;
      for (const { b, top } of nearBuildings) {
        if (x >= b.x - 0.015 && x <= b.x + b.w + 0.015 && y >= b.y - 0.015 && y <= b.y + b.h + 0.015) {
          const bo = top - rayH;
          if (bo > 0) {
            buildLoss = Math.max(buildLoss, Math.min(24, 6 + bo * 0.55));
            if (b.mat === 'glass') glassBlock = true;
          }
        }
      }
    }
    let diffLoss = 0;
    if (maxObs > 1.5) diffLoss = Math.min(40, 6 + (maxObs - 1.5) * 0.62);
    else if (maxObs > -3) diffLoss = (maxObs + 3) * 0.9;
    return { dKm, maxObs, obsKm, obsH, diffLoss, buildLoss, glassBlock, forestKm, los: maxObs <= 1.5 && buildLoss < 6 };
  }

  // First Fresnel zone radius at midpoint (m).
  fresnelMid(dKm, fGHz = 15) {
    if (dKm <= 0.02) return 0;
    return 17.32 * Math.sqrt((dKm / 2) * (dKm / 2) / (fGHz * dKm));
  }

  rrlCheck(a, b, crane) {
    const ah = this.height(a.x, a.y) + (a.mastH || 30) - 4;
    const bh = this.height(b.x, b.y) + (b.mastH || 25) - 3;
    const tr = this.trace(a.x, a.y, ah, b.x, b.y, bh);
    const f1 = this.fresnelMid(tr.dKm, 15);
    let craneBlock = false;
    if (crane && crane.active) {
      // Crane boom tip crosses the corridor between core and east relay.
      const cd = this.pointToSeg(crane.x, crane.y, a.x, a.y, b.x, b.y);
      if (cd.dist < 0.16 && crane.boomUp) craneBlock = true;
    }
    const clearance = -tr.maxObs;
    const clearEnough = tr.maxObs < -0.6 * f1 && !craneBlock;
    const rsl = clearEnough ? (-43 - tr.dKm * 2.2) : (craneBlock && tr.maxObs < 0 ? -91 : -88 - Math.max(0, tr.maxObs) * 0.3);
    return { ok: clearEnough, dKm: tr.dKm, rsl, f1, clearance, maxObs: tr.maxObs, craneBlock, obsKm: tr.obsKm, obsH: tr.obsH };
  }

  pointToSeg(px, py, x1, y1, x2, y2) {
    const dx = x2 - x1, dy = y2 - y1;
    const t = clamp(((px - x1) * dx + (py - y1) * dy) / (dx * dx + dy * dy || 1), 0, 1);
    return { dist: Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy)), t };
  }

  roadLength(x, y) {
    // Approximate trench length along roads from core to target: core -> nearest road spine point -> target.
    let best = 99;
    const spine = ROADS[0];
    const proj = (px, py) => {
      let bd = 99, bi = 0, bt = 0;
      for (let i = 0; i < spine.length - 1; i++) {
        const r = this.pointToSeg(px, py, spine[i][0], spine[i][1], spine[i + 1][0], spine[i + 1][1]);
        if (r.dist < bd) { bd = r.dist; bi = i; bt = r.t; }
      }
      return { d: bd, i: bi, t: bt };
    };
    const p0 = proj(CORE.x, CORE.y), p1 = proj(x, y);
    const pts = [[CORE.x, CORE.y]];
    if (p0.d > 0.02) pts.push([lerp(spine[p0.i][0], spine[p0.i + 1][0], p0.t), lerp(spine[p0.i][1], spine[p0.i + 1][1], p0.t)]);
    const forward = p1.i > p0.i || (p1.i === p0.i && p1.t >= p0.t);
    if (forward) {
      for (let i = p0.i + 1; i <= p1.i; i++) pts.push(spine[i]);
    } else {
      for (let i = p0.i; i > p1.i; i--) pts.push(spine[i]);
    }
    pts.push([lerp(spine[p1.i][0], spine[p1.i + 1][0], p1.t), lerp(spine[p1.i][1], spine[p1.i + 1][1], p1.t)]);
    pts.push([x, y]);
    let len = 0;
    for (let i = 0; i < pts.length - 1; i++) len += Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]);
    best = len;
    return best;
  }

  computeBackhaul(bs, allStations, env) {
    const candidates = [];
    const nodes = [{ ...CORE }, ...allStations.filter(s => s.id !== bs.id && s.backhaul && s.backhaul.ok && !s._visited)];
    // Direct RRL to core or an already-connected station; fiber along road always available (but costly).
    for (const n of nodes) {
      if (bs.forceType === 'fiber' && !bs.rerouted) continue;
      const crane = env.crane && env.crane.active ? env.crane : null;
      const chk = this.rrlCheck({ x: bs.x, y: bs.y, mastH: bs.mastH }, n, crane);
      const d = Math.hypot(bs.x - n.x, bs.y - n.y);
      if (d < 0.25 || d > 4.6) continue;
      candidates.push({ type: 'rrl', targetId: n.id, targetName: n.short || n.name, ok: chk.ok, cost: bs.prewired ? 0 : 10, rsl: chk.rsl, reason: chk.craneBlock ? 'В луче радиомоста работает автокран' : (chk.maxObs >= -0.6 * chk.f1 ? 'Сопка перекрывает створ радиомоста' : ''), dKm: chk.dKm, chk });
    }
    const fiberKm = bs.trainingFiberPath?.length>1?bs.trainingFiberPath.slice(1).reduce((d,p,i)=>d+Math.hypot(p.x-bs.trainingFiberPath[i].x,p.y-bs.trainingFiberPath[i].y),0):this.roadLength(bs.x, bs.y);
    const fiberCut = env.fiberCut && env.fiberCut.active && !bs.rerouted && fiberKm > env.fiberCut.km && (bs.x > 2.4);
    const fiberCost = Math.max(8, Math.ceil(fiberKm * 4.2));
    if (bs.forceType !== 'rrl') {
      candidates.push({ type: 'fiber', targetId: 'core', targetName: bs.trainingFiberPath?'ядро (проложенная оптика)':'ядро (оптика вдоль дороги)', ok: !fiberCut, cost: bs.prewired ? 0 : fiberCost, fiberKm, reason: fiberCut ? `Оптика оборвана на ${env.fiberCut.km.toFixed(1)} км` : '' });
    }
    candidates.sort((a, b) => a.cost - b.cost);
    let chosen;
    if (bs.rerouted) chosen = candidates.find(c => c.type === 'rrl' && c.ok);
    if (!chosen && bs.forceType === 'fiber' && !bs.rerouted) chosen = candidates.find(c => c.type === 'fiber');
    if (!chosen && bs.forceType === 'rrl' && !bs.rerouted) chosen = candidates.find(c => c.type === 'rrl' && c.ok) || candidates.find(c => c.type === 'rrl');
    // Prefer working RRL (cheapest), else working fiber; if none works, keep cheapest broken link to explain why.
    if (!chosen) chosen = candidates.find(c => c.ok && c.type === 'rrl') || candidates.find(c => c.ok) || candidates.find(c => c.type === 'rrl') || candidates[0];
    bs.bhOptions = candidates.map(c => { const { chk, ...rest } = c; return { ...rest, selected: c === chosen }; });
    return chosen;
  }

  autoAim(bs, stations) {
    // Aim sector A between the two strongest population directions so 3 sectors wrap targets sensibly.
    const dirs = CLUSTERS.map(c => {
      const d = Math.hypot(c.x - bs.x, c.y - bs.y);
      return { az: bearingDeg(bs.x, bs.y, c.x, c.y), w: c.pop / Math.max(0.45, d) };
    }).sort((a, b) => b.w - a.w);
    const primary = dirs[0].az;
    // Put primary cluster near the boresight of sector A; auto-tilt from median target depression.
    bs.azimuth = Math.round(primary);
    const ha = this.height(bs.x, bs.y) + bs.mastH;
    const near = dirs.slice(0, 3);
    let depSum = 0, wSum = 0;
    for (const c of CLUSTERS) {
      const dM = Math.max(150, Math.hypot(c.x - bs.x, c.y - bs.y) * 1000);
      const el = deg(Math.atan2(this.height(c.x, c.y) + 2 - ha, dM)); // negative looking down
      const w = c.pop / Math.max(0.5, dM / 1000);
      depSum += el * w; wSum += w;
    }
    const meanEl = depSum / Math.max(1, wSum);
    bs.tilt = clamp(Math.round(-meanEl + 1), 2, 9);
    if (bs.powerDbm == null || bs.powerTouched !== true) bs.powerDbm = bs.powerDbm || 46;
    return near;
  }

  // Received reference level + interference breakdown for one receiver point.
  linkAt(bs, rx, env) {
    const ha = this.height(bs.x, bs.y) + bs.mastH;
    const hr = rx.h != null ? rx.h + 1.6 : Math.max(1.5, this.height(rx.x, rx.y)) + 1.6;
    const targetB = this.buildingAt(rx.x, rx.y);
    const tr = this.trace(bs.x, bs.y, ha, rx.x, rx.y, hr, { ignoreBuilding: targetB });
    const dKm = Math.max(0.03, tr.dKm);
    const fmt = formatFor(bs);
    const f = bs.freqMHz || fmt.freqMHz;
    const lowBand = f <= 1000;
    const fspl = 32.44 + 20 * Math.log10(dKm) + 20 * Math.log10(f);
    const azTo = bearingDeg(bs.x, bs.y, rx.x, rx.y);
    const bestGh = sectorGain(azTo, bs.azimuth);
    const gv = verticalGain(hr - ha, dKm, bs.tilt || 4);
    const wet = env.weather === 'clear' ? 1 : (env.weather === 'rain' ? 1.3 : 1.5);
    const baseForest = lowBand ? 6.5 : (f < 2000 ? 9 : (f < 2500 ? 10.5 : (f < 3200 ? 12.5 : 15)));
    const perKmForest = baseForest * wet;
    const forestLoss = tr.forestKm * perKmForest;
    const wxPerKm = env.weather === 'clear' ? 0 : (env.weather === 'rain' ? (f >= 3200 ? 1.5 : (lowBand ? 0.3 : 0.45)) : (f >= 3200 ? 3.2 : (lowBand ? 0.7 : 1.2)));
    const weatherLoss = dKm * wxPerKm;
    const land = this.landAt(rx.x, rx.y);
    const clutterLoss = rx.kind === 'glass' ? 5 : (land === 3 || rx.kind === 'village' ? 4 : (land === 4 ? 6 : 0));
    const indoorLoss = rx.indoor || 0;
    const openRural = land === 1 && indoorLoss <= 3 && rx.kind !== 'village';
    const excess = dKm > 0.35 ? (openRural ? (lowBand ? 9.5 : 11) : (lowBand ? 14.5 : 16)) * Math.log10(dKm / 0.35) : 0; // Hata-like terrestrial slope
    const eirp = (bs.powerDbm || 46) + 17 - 0.8;
    const rangePenalty = fmt.id === 'dect' ? Math.max(0, dKm - 0.3) * 80 : 0;
    const rsrp = -rangePenalty + eirp + bestGh + gv - fspl - tr.diffLoss - tr.buildLoss - forestLoss - weatherLoss - clutterLoss - indoorLoss - excess - RS_OFFSET_DB;
    return {
      bsId: bs.id, rsrp, dKm, fspl, eirp, gh: bestGh, gv, diffLoss: tr.diffLoss, buildLoss: tr.buildLoss,
      glassBlock: tr.glassBlock || rx.kind === 'glass', forestLoss, weatherLoss, clutterLoss, indoorLoss, excess, los: tr.los,
      maxObs: tr.maxObs, obsKm: tr.obsKm, obsH: tr.obsH,
      formatId: fmt.id, interf: fmt.interf, voiceOnly: !!fmt.voiceOnly, minRsrp: fmt.minRsrp,
    };
  }

  // Rogue repeater contribution at a point. When rp.interf is omitted (campaign M3),
  // it behaves as legacy wideband oscillating noise; sandbox jammers target one band.
  _rogueAt(rp, x, y, interfKey) {
    if (!rp || !rp.active) return -160;
    if (rp.interf && interfKey && rp.interf !== interfKey) return -160;
    const f = rp.freqMHz || 1800;
    const d = Math.max(0.06, Math.hypot(x - rp.x, y - rp.y));
    const pl = 32.44 + 20 * Math.log10(d) + 20 * Math.log10(f) + (d > 1 ? 8 * Math.log10(d) : 0);
    return (rp.eirpDbm != null ? rp.eirpDbm : 32) - pl - RS_OFFSET_DB;
  }

  evaluate(stations, env = {}, opts = {}) {
    const weather = env.weather || 'clear';
    const fullEnv = { weather, repeater: env.repeater, crane: env.crane, fiberCut: env.fiberCut, mainsFail: env.mainsFail };
    // Resolve backhaul in placement order (core-connected first).
    const resolved = [];
    const pending = [...stations];
    const maxPasses = Math.max(4, stations.length + 1);
    for (let pass = 0; pass < maxPasses && pending.length; pass++) {
      for (let i = pending.length - 1; i >= 0; i--) {
        const s = pending[i];
        const bh = this.computeBackhaul(s, resolved, fullEnv);
        if (bh.ok || pass === 3 || bh.type === 'fiber') {
          s.backhaul = bh;
          resolved.push(s);
          pending.splice(i, 1);
        }
      }
    }
    const mf = fullEnv.mainsFail;
    for (const s of resolved) {
      const onBatt = !!(mf && mf.active && !opts.ignorePower && ((!mf.targetId && !mf.targetPad) || mf.targetId === s.id || mf.targetPad === s.padId));
      s.onBattery = onBatt;
      s.online = s.backhaul.ok && (!onBatt || s.batteryPct == null || s.batteryPct > 0);
    }

    const active = resolved.filter(s => s.online);
    const evalPoint = (rx) => {
      if (!active.length) return { rsrp: -140, sinr: -30, status: 'none', reason: 'Нет работающей станции', link: null, voiceOnly: false };
      const links = active.map(s => ({ s, l: this.linkAt(s, rx, fullEnv) }));
      let best = links[0];
      for (let i = 1; i < links.length; i++) if (links[i].l.rsrp > best.l.rsrp) best = links[i];
      // Multi-RAT camping: a phone prefers a broadband carrier (3G/4G/5G) once it is usable,
      // and falls back to 2G / D-AMPS near the coverage edge.
      if (best.l.voiceOnly) {
        const wide = links.filter(x => !x.l.voiceOnly && x.l.rsrp >= -107 && x.l.rsrp >= best.l.rsrp - 10)
          .sort((a, b) => b.l.rsrp - a.l.rsrp)[0];
        if (wide) best = wide;
      }
      const sameBand = links.filter(x => x.s.id !== best.s.id && x.l.interf === best.l.interf).map(x => x.l.rsrp);
      const rogue = this._rogueAt(fullEnv.repeater, rx.x, rx.y, best.l.interf);
      const noise = -124;
      const interf = dbSum([...sameBand, rogue, noise]);
      const bestLink = best.l;
      const rsrp = bestLink.rsrp;
      const minR = bestLink.minRsrp != null ? bestLink.minRsrp : -108;
      const sinr = rsrp - interf;
      let status = 'good';
      if (rsrp < minR - 5) status = 'none';
      else if (sinr < -3 || rsrp < minR + 1) status = 'weak';
      if (rogue > rsrp - 3 && rsrp > minR - 4) status = 'jammed';
      let reason = 'Чистый сигнал в прямой видимости';
      if (status === 'jammed') reason = 'Палочки есть, но «серый» усилитель забивает эфир помехой';
      else if (sinr < -3 && sameBand.length && rsrp > minR + 5) reason = 'Соседние вышки в одном диапазоне «перекрикивают» друг друга';
      else if (rsrp < minR + 1) {
        if (bestLink.diffLoss >= 12) reason = `Сопка закрывает луч (радиотень +${Math.round(bestLink.diffLoss)} дБ)`;
        else if (bestLink.glassBlock && bestLink.indoorLoss >= 12) reason = 'Металлизированное стекло ЖК экранирует сигнал';
        else if (bestLink.buildLoss >= 10) reason = 'Высотка на пути луча отбрасывает тень';
        else if (bestLink.forestLoss >= 6) reason = `Густой${weather !== 'clear' ? ' мокрый' : ''} лес ослабил сигнал`;
        else if (bestLink.weatherLoss >= 2.5) reason = 'Дождь / мокрый снег съели запас дальности';
        else if (bestLink.gh < -10) reason = 'Точка сбоку от главного луча сектора';
        else reason = 'Далеко от станции — не хватает запаса мощности';
      }
      return { rsrp, sinr, status, reason, link: bestLink, rogue, voiceOnly: !!bestLink.voiceOnly, formatId: bestLink.formatId, minRsrp: minR };
    };

    // Weighted subscriber points + busy-hour load with load-based handover to neighbour cell.
    const trafficScale = env.trafficScale != null && Number.isFinite(Number(env.trafficScale)) ? clamp(Number(env.trafficScale), 0.2, 3) : 1;
    const demandOf = { school: 0.85, glass: 0.34, central: 0.30, fap: 0.30, dacha: 0.22, pier: 0.20, highway: 0.20 };
    const capOf = s => formatFor(s).capMbps;
    const loadMap = new Map(active.map(s => [s.id, 0]));
    let totalPop = 0, covPop = 0, qualPop = 0;
    const rawSubs = [];
    for (const p of this.subs) {
      const r = evalPoint(p);
      const online = r.rsrp >= (r.minRsrp != null ? r.minRsrp : -108) && r.sinr >= -3;
      const demand = r.voiceOnly ? p.weight * 0.03 : p.weight * (demandOf[p.clusterId] || 0.25) * trafficScale;
      let alt = null;
      if (online && r.link) {
        loadMap.set(r.link.bsId, loadMap.get(r.link.bsId) + demand);
        for (const s of active) {
          if (s.id === r.link.bsId) continue;
          const l = this.linkAt(s, p, fullEnv);
          if (r.voiceOnly && l.voiceOnly) continue;
          const altMin = l.minRsrp != null ? l.minRsrp : -108;
          if (l.rsrp >= altMin + 3 && l.rsrp >= r.rsrp - 10) alt = { link: l, rsrp: l.rsrp, sinr: l.rsrp - -124, gap: r.rsrp - l.rsrp, voiceOnly: !!l.voiceOnly, minRsrp: altMin, formatId: l.formatId };
        }
      }
      rawSubs.push({ p, r, online, demand, alt });
    }
    // Edge users move to less-loaded neighbour first (standard load-balancing idea, simplified).
    const movers = rawSubs.filter(x => x.online && x.alt).sort((a, b) => a.alt.gap - b.alt.gap);
    for (const m of movers) {
      const from = m.r.link.bsId, to = m.alt.link.bsId;
      const sFrom = active.find(s => s.id === from), sTo = active.find(s => s.id === to);
      if (!sFrom || !sTo) continue;
      const fromVoice = !!m.r.voiceOnly;
      const toCap = fromVoice ? capOf(sTo) : capOf(sTo) * 0.92;
      if ((fromVoice || loadMap.get(from) > capOf(sFrom) * 0.82) && loadMap.get(to) + m.demand <= toCap) {
        loadMap.set(from, loadMap.get(from) - m.demand);
        loadMap.set(to, loadMap.get(to) + m.demand);
        m.r = { ...m.r, rsrp: m.alt.rsrp, sinr: m.alt.sinr, link: m.alt.link, voiceOnly: m.alt.voiceOnly, minRsrp: m.alt.minRsrp, formatId: m.alt.formatId, handedOver: true };
        m.online = m.r.rsrp >= m.r.minRsrp && m.r.sinr >= -3;
        m.alt = null;
      }
    }
    for (const s of resolved) {
      s.loadMbps = Math.round(loadMap.get(s.id) || 0);
      s.capMbps = capOf(s);
      s.loadRatio = s.loadMbps / s.capMbps;
      s.overloaded = s.online && s.loadRatio > 1.05;
    }
    const subResults = [];
    for (const { p, r, online } of rawSubs) {
      const serv = r.link ? resolved.find(s => s.id === r.link.bsId) : null;
      const congested = !!(serv && serv.overloaded);
      const minR = r.minRsrp != null ? r.minRsrp : -108;
      let quality = online && !r.voiceOnly && r.rsrp >= minR + 1 && r.sinr >= 3 && !congested;
      let reason = r.reason;
      if (online && r.voiceOnly && serv) reason = `${formatFor(serv).short}: голос и SMS есть, но для интернета нужна полоса 3G/4G/5G`;
      else if (online && congested) reason = `Палочки есть, но станция перегружена вечером (${serv.loadMbps} из ${serv.capMbps} Мбит/с)`;
      totalPop += p.weight;
      if (online) covPop += p.weight;
      if (quality) qualPop += p.weight;
      subResults.push({ ...p, ...r, reason, online, quality, congested });
    }
    const clusters = CLUSTERS.map(c => {
      const ps = subResults.filter(s => s.clusterId === c.id);
      const onlineRatio = ps.filter(p => p.online).length / ps.length;
      const meanRsrp = ps.reduce((a, p) => a + Math.max(-135, p.rsrp), 0) / ps.length;
      const meanSinr = ps.reduce((a, p) => a + clamp(p.sinr, -25, 30), 0) / ps.length;
      const worst = ps.find(p => !p.online) || ps[0];
      const centerRes = evalPoint({ x: c.x, y: c.y, h: Math.max(2, this.height(c.x, c.y)), indoor: c.indoor, kind: c.kind });
      const cMin = centerRes.minRsrp != null ? centerRes.minRsrp : -108;
      const ok = c.critical
        ? (onlineRatio >= 0.7 && !centerRes.voiceOnly && centerRes.rsrp >= cMin + 2 && centerRes.sinr >= -2)
        : onlineRatio >= 0.6;
      const why = centerRes.voiceOnly && onlineRatio >= 0.6
        ? 'Голос/SMS есть, для данных нужна 3G/4G/5G'
        : (centerRes.rsrp < cMin + 1 ? centerRes.reason : worst.reason);
      return { ...c, onlineRatio, meanRsrp, meanSinr, ok, centerRes, reason: ok ? 'Связь работает' : why };
    });

    // Visual grid heatmap (land only) with per-station link cache for snappy UI updates.
    if (!this._gridCache) this._gridCache = new Map();
    const cache = this._gridCache;
    const totalCells = WORLD.nx * WORLD.ny;
    const perStation = new Map();
    for (const s of active) {
      const sFmt = formatFor(s);
      const key = `${s.id}|${s.x.toFixed(3)}|${s.y.toFixed(3)}|${s.mastH}|${s.freqMHz}|${sFmt.id}|${s.azimuth}|${s.tilt}|${s.powerDbm}|${weather}`;
      let entry = cache.get(key);
      if (!entry) {
        const rsrp = new Float32Array(totalCells);
        const info = new Array(totalCells);
        for (let j = 0; j < WORLD.ny; j++) for (let i = 0; i < WORLD.nx; i++) {
          const idx = j * WORLD.nx + i;
          if (this.elev[idx] <= 0) continue;
          const x = (i + 0.5) * CELL, y = (j + 0.5) * CELL;
          const kind = this.land[idx] === 5 ? 'glass' : (this.land[idx] === 3 ? 'village' : 'open');
          const l = this.linkAt(s, { x, y, h: Math.max(1.5, this.elev[idx]), indoor: 3, kind }, fullEnv);
          rsrp[idx] = l.rsrp;
          info[idx] = l;
        }
        if (cache.size > 24) cache.clear();
        entry = { rsrp, info, freq: s.freqMHz, interf: sFmt.interf };
        cache.set(key, entry);
      }
      perStation.set(s.id, entry);
    }
    const grid = new Array(totalCells);
    for (let j = 0; j < WORLD.ny; j++) {
      for (let i = 0; i < WORLD.nx; i++) {
        const idx = j * WORLD.nx + i;
        if (this.elev[idx] <= 0) { grid[idx] = null; continue; }
        let best = null, bestEntry = null;
        const same = [];
        for (const s of active) {
          const e = perStation.get(s.id);
          const v = e.rsrp[idx];
          if (!best || v > best.rsrp) { best = { rsrp: v, link: e.info[idx], freq: e.freq, interf: e.interf }; bestEntry = e; }
          else if (best.link && best.link.voiceOnly && e.info[idx] && !e.info[idx].voiceOnly && v >= -107 && v >= best.rsrp - 10) {
            best = { rsrp: v, link: e.info[idx], freq: e.freq, interf: e.interf }; bestEntry = e;
          }
        }
        if (!best) { grid[idx] = { rsrp: -140, sinr: -30, status: 'none', link: null }; continue; }
        for (const s of active) {
          if (s.id === best.link.bsId) continue;
          const e = perStation.get(s.id);
          if (e.interf === best.interf) same.push(e.rsrp[idx]);
        }
        const rogue = this._rogueAt(fullEnv.repeater, (i + 0.5) * CELL, (j + 0.5) * CELL, best.interf);
        const sinr = best.rsrp - dbSum([...same, rogue, -124]);
        const l = best.link;
        const gMin = l && l.minRsrp != null ? l.minRsrp : -108;
        let status = 'good';
        if (best.rsrp < gMin - 5) status = 'none';
        else if (sinr < -3 || best.rsrp < gMin + 1) status = 'weak';
        if (rogue > best.rsrp - 3 && best.rsrp > gMin - 4) status = 'jammed';
        let reason = 'Чистый сигнал';
        if (status === 'jammed') reason = '«Серый» усилитель забивает эфир помехой';
        else if (sinr < -3 && same.length && best.rsrp > -103) reason = 'Соседние вышки мешают друг другу';
        else if (status !== 'good') {
          if (l.diffLoss >= 12) reason = 'Сопка закрывает луч (радиотень)';
          else if (l.forestLoss >= 6) reason = 'Лес ослабляет сигнал';
          else if (l.weatherLoss >= 2.5) reason = 'Дождь / мокрый снег ослабляют сигнал';
          else reason = 'Далеко от станции';
        }
        grid[idx] = { rsrp: best.rsrp, sinr, status, reason, link: l };
      }
    }
    const covPct = totalPop ? Math.round(100 * covPop / totalPop) : 0;
    const qualPct = totalPop ? Math.round(100 * qualPop / totalPop) : 0;
    const capOk = !resolved.some(s => s.overloaded);
    const demandMbps = Math.round(rawSubs.reduce((a, x) => a + (x.online && !x.r.voiceOnly ? x.demand : 0), 0));
    const capacityMbps = active.reduce((a, s) => a + (formatFor(s).voiceOnly ? 0 : capOf(s)), 0);
    return { stations: resolved, active, subResults, clusters, grid, covPct, qualPct, capOk, totalPop: Math.round(totalPop), onlinePop: Math.round(covPop), demandMbps, capacityMbps, trafficScale };
  }

  profile(bs, x2, y2) {
    const ha = this.height(bs.x, bs.y) + bs.mastH;
    const hb = Math.max(1.5, this.height(x2, y2)) + 1.6;
    const dKm = Math.hypot(x2 - bs.x, y2 - bs.y);
    const n = Math.max(24, Math.ceil(dKm * 1000 / 25));
    const pts = [];
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const x = lerp(bs.x, x2, t), y = lerp(bs.y, y2, t);
      const d = dKm * t;
      const bulge = d * (dKm - d) * 0.0589;
      const ray = lerp(ha, hb, t) - bulge;
      const f1 = 17.32 * Math.sqrt(Math.max(0, d * (dKm - d)) / (15 * Math.max(0.05, dKm)));
      pts.push({ d, x, y, h: Math.max(0, this.height(x, y)), ray, fTop: ray + f1, fBot: ray - f1, land: this.landAt(x, y) });
    }
    const tr = this.trace(bs.x, bs.y, ha, x2, y2, hb);
    return { pts, dKm, ha, hb, tr, blocked: tr.maxObs > 1.5, maxObs: tr.maxObs, obsKm: tr.obsKm };
  }
}

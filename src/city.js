// Offline city planning model. Land is Natural Earth, not a survey of buildable sites.
import { CITY_LAND } from './city-map-data.js';
import { TerrainModel } from './terrain.js';
import { formatFor } from './data.js';
import { clamp, bearingDeg, wrap180 } from './utils.js';

export const CITY_BOUNDS = { minX: -116.4, maxX: 132, minY: -132.7, maxY: 100.7 };
export const CITY_STEP = 0.25;
export const CITY_NX = Math.ceil((CITY_BOUNDS.maxX - CITY_BOUNDS.minX) / CITY_STEP);
export const CITY_NY = Math.ceil((CITY_BOUNDS.maxY - CITY_BOUNDS.minY) / CITY_STEP);
export const cityCoord = (lon, lat) => ({ x: 2.3 + (lon - 131.91) * 81.3, y: 2.9 + (43.13 - lat) * 111.1 });
export const cityGeo = (x, y) => ({ lon: 131.91 + (x - 2.3) / 81.3, lat: 43.13 - (y - 2.9) / 111.1 });
export const REGION_PHONE_ENDPOINTS = [
  { id: 'vladivostok', name: 'Владивосток', ...cityCoord(131.885, 43.115) },
  { id: 'ussuriysk', name: 'Уссурийск', ...cityCoord(131.951, 43.797) },
  { id: 'nakhodka', name: 'Находка', ...cityCoord(132.893, 42.823) },
  { id: 'khasan', name: 'Хасан', ...cityCoord(130.638, 42.431) },
];
// Latitude buckets keep exact shoreline point checks responsive even on a large region.
const LAT_BUCKET = 0.02;
function indexRing(ring) {
  const buckets = new Map();
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i], b = ring[j];
    if (a[1] === b[1]) continue;
    const lo = Math.floor(Math.min(a[1], b[1]) / LAT_BUCKET), hi = Math.floor(Math.max(a[1], b[1]) / LAT_BUCKET);
    for (let k = lo; k <= hi; k++) { let edges = buckets.get(k); if (!edges) buckets.set(k, edges = []); edges.push([a, b]); }
  }
  return buckets;
}
function ringContains(index, x, y) {
  let inside = false;
  for (const [[xi, yi], [xj, yj]] of index.get(Math.floor(y / LAT_BUCKET)) || []) {
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
export function isCityLand(x, y) {
  if (!Number.isFinite(x) || !Number.isFinite(y) || x < CITY_BOUNDS.minX || x > CITY_BOUNDS.maxX || y < CITY_BOUNDS.minY || y > CITY_BOUNDS.maxY) return false;
  const { lon, lat } = cityGeo(x, y);
  return LAND_POLYGONS.some(({ indexes, bounds }) => lon >= bounds[0] && lon <= bounds[2] && lat >= bounds[1] && lat <= bounds[3] && ringContains(indexes[0], lon, lat) && !indexes.slice(1).some(index => ringContains(index, lon, lat)));
}
const LAND_POLYGONS = CITY_LAND.map(rings => {
  const bounds = [Infinity, Infinity, -Infinity, -Infinity];
  for (const [x, y] of rings[0]) { bounds[0] = Math.min(bounds[0], x); bounds[1] = Math.min(bounds[1], y); bounds[2] = Math.max(bounds[2], x); bounds[3] = Math.max(bounds[3], y); }
  return { rings, indexes: rings.map(indexRing), bounds };
});
// Rasterize polygon intersections by scanline instead of testing every cell against every vertex.
function makeLandGrid() {
  const cells = new Uint8Array(CITY_NX * CITY_NY);
  for (let j = 0; j < CITY_NY; j++) {
    const y = cityGeo(0, CITY_BOUNDS.minY + (j + 0.5) * CITY_STEP).lat;
    const intersections = [];
    for (const { rings, bounds } of LAND_POLYGONS) {
      if (y < bounds[1] || y > bounds[3]) continue;
      for (const ring of rings) for (let i = 0, k = ring.length - 1; i < ring.length; k = i++) {
        const [xi, yi] = ring[i], [xk, yk] = ring[k];
        if ((yi > y) !== (yk > y)) intersections.push(xi + (y - yi) * (xk - xi) / (yk - yi));
      }
    }
    intersections.sort((a, b) => a - b);
    for (let k = 0; k + 1 < intersections.length; k += 2) {
      const x0 = cityCoord(intersections[k], y).x, x1 = cityCoord(intersections[k + 1], y).x;
      const begin = Math.max(0, Math.ceil((x0 - CITY_BOUNDS.minX) / CITY_STEP - 0.5));
      const end = Math.min(CITY_NX, Math.ceil((x1 - CITY_BOUNDS.minX) / CITY_STEP - 0.5));
      cells.fill(1, j * CITY_NX + begin, j * CITY_NX + end);
    }
  }
  return cells;
}

// Approximate one-off macro-site CAPEX, not a vendor quote or local tender.
export function cityCost(s) {
  const fmt = formatFor(s);
  const radio = ({ lte1800: 60000, lte2600: 70000, nr3500: 90000, gsm900: 40000, umts2100: 50000 })[fmt.id] || 50000;
  return { tower: s.mastH > 30 ? 260000 : 230000, radio, power: 20000, backhaul: 25000, commissioning: 20000 };
}
export const cityCostTotal = s => Object.values(cityCost(s)).reduce((a, b) => a + b, 0);
export const dollars = n => '$' + Math.round(n).toLocaleString('en-US');

export class CityTerrain extends TerrainModel {
  constructor() {
    super();
    this.cityCells = makeLandGrid();
    this.landCount = this.cityCells.reduce((sum, v) => sum + v, 0);
  }
  height(x, y) { return this.isWater(x, y) ? -4 : 20; } // No elevation dataset; do not claim real terrain.
  landAt(x, y) { return this.isWater(x, y) ? 0 : 1; }
  isWater(x, y) { return !isCityLand(x, y); }
  buildingAt() { return null; }
  distToRoad() { return 0; }
  autoAim(bs) { bs.azimuth = 0; bs.tilt = 4; bs.powerDbm = 46; }
  trace(ax, ay, ah, bx, by) {
    const dKm = Math.hypot(bx - ax, by - ay);
    return { dKm, maxObs: -10, obsKm: dKm / 2, obsH: 20, diffLoss: 0, buildLoss: 0, glassBlock: false, forestKm: 0, los: true };
  }
  // Same simplified signal calculation is used for heatmap and click-to-measure.
  linkAt(bs, rx, env = {}) {
    const fmt = formatFor(bs), dKm = Math.max(0.05, Math.hypot(rx.x - bs.x, rx.y - bs.y));
    const fspl = 32.44 + 20 * Math.log10(dKm) + 20 * Math.log10(fmt.freqMHz);
    const az = bearingDeg(bs.x, bs.y, rx.x, rx.y);
    let gh = -30;
    for (let sector = 0; sector < 3; sector++) gh = Math.max(gh, -Math.min(30, 12 * (wrap180(az - ((bs.azimuth || 0) + sector * 120)) / 65) ** 2));
    const rangePenalty = fmt.id === 'dect' ? Math.max(0, dKm - 0.3) * 80 : 0;
    const clutter = rangePenalty + 12 + Math.max(0, 15 * Math.log10(Math.max(1, dKm / 0.35)));
    const weatherLoss = env.weather === 'clear' || !env.weather ? 0 : dKm * (env.weather === 'rain' ? 0.5 : 1);
    const eirp = (bs.powerDbm || 46) + 16.2;
    const rsrp = eirp + gh - fspl - clutter - weatherLoss - 30 + (bs.mastH > 30 ? 2 : 0);
    return { bsId: bs.id, rsrp, dKm, fspl, eirp, gh, gv: 0, diffLoss: 0, buildLoss: 0, glassBlock: false, forestLoss: 0, weatherLoss, clutterLoss: clutter, indoorLoss: 0, excess: 0, los: true, maxObs: -10, obsKm: dKm / 2, obsH: 20, formatId: fmt.id, interf: fmt.interf, voiceOnly: !!fmt.voiceOnly, minRsrp: fmt.minRsrp };
  }
  evaluate(stations, env = {}) {
    for (const s of stations) {
      s.backhaul = { ok: true, type: 'fiber', cost: 0, reason: 'Условное подключение; наличие оптики не проверено' };
      s.online = true; s.loadMbps = 0; s.capMbps = formatFor(s).capMbps; s.overloaded = false;
    }
    const grid = new Array(this.cityCells.length); const land = this.landCount; let covered = 0, quality = 0;
    // Restrict the expensive propagation calculation to a 12 km window around each station.
    const candidates = new Map();
    for (const s of stations) {
      const i0 = Math.max(0, Math.floor((s.x - 12 - CITY_BOUNDS.minX) / CITY_STEP));
      const i1 = Math.min(CITY_NX - 1, Math.ceil((s.x + 12 - CITY_BOUNDS.minX) / CITY_STEP));
      const j0 = Math.max(0, Math.floor((s.y - 12 - CITY_BOUNDS.minY) / CITY_STEP));
      const j1 = Math.min(CITY_NY - 1, Math.ceil((s.y + 12 - CITY_BOUNDS.minY) / CITY_STEP));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const idx = j * CITY_NX + i; if (!this.cityCells[idx]) continue;
        let list = candidates.get(idx); if (!list) candidates.set(idx, list = []); list.push(s);
      }
    }
    for (const [idx, nearby] of candidates) {
      const j = Math.floor(idx / CITY_NX), i = idx % CITY_NX;
      const rx = { x: CITY_BOUNDS.minX + (i + 0.5) * CITY_STEP, y: CITY_BOUNDS.minY + (j + 0.5) * CITY_STEP };
      let best = null; const links = [];
      for (const s of nearby) { const l = this.linkAt(s, rx, env); links.push(l); if (!best || l.rsrp > best.rsrp) best = l; }
      const interferers = links.filter(l => l.bsId !== best.bsId && l.interf === best.interf);
      const power = interferers.reduce((sum, l) => sum + 10 ** ((l.rsrp + 124) / 10), 1);
      const sinr = best.rsrp - (-124 + 10 * Math.log10(power));
      const online = best.rsrp >= best.minRsrp && sinr >= -3;
      const good = online && sinr >= 3 && !best.voiceOnly;
      if (online) covered++; if (good) quality++;
      grid[idx] = { rsrp: best.rsrp, sinr, link: best, status: online ? 'good' : 'weak' };
    }
    return { stations, clusters: [], grid, covPct: land ? Math.round(10000 * covered / land) / 100 : 0, qualPct: land ? Math.round(10000 * quality / land) / 100 : 0, capOk: true, totalPop: 0, onlinePop: 0, demandMbps: 0, capacityMbps: 0 };
  }
}

// Regional campaign: grant amounts are in USD and decrease at each stage.
export const REGION_STAGES = [
  { goal: 'Постройте первую станцию 3G', type: 'build', count: 1 },
  { goal: 'Измерьте сигнал рядом с Владивостоком', type: 'measure', city: 'vladivostok' },
  { goal: 'Обеспечьте сигнал на 0,02% суши', type: 'coverage', coverage: 0.02 },
  { goal: 'Постройте две станции', type: 'build', count: 2, unlock: 'lte1800' },
  { goal: 'Измерьте сигнал рядом с Уссурийском', type: 'measure', city: 'ussuriysk' },
  { goal: 'Постройте три станции', type: 'build', count: 3 },
  { goal: 'Обеспечьте сигнал на 0,05% суши', type: 'coverage', coverage: 0.05 },
  { goal: 'Постройте четыре станции', type: 'build', count: 4, unlock: 'lte2600' },
  { goal: 'Измерьте сигнал рядом с Находкой', type: 'measure', city: 'nakhodka' },
  { goal: 'Постройте пять станций', type: 'build', count: 5, unlock: 'nr3500' },
  { goal: 'Измерьте сигнал рядом с Хасаном', type: 'measure', city: 'khasan' },
  { goal: 'Обеспечьте сигнал на 0,10% суши', type: 'coverage', coverage: 0.10 },
].map((stage, index) => ({ ...stage, grant: (1800 - 100 * index) * 1000 }));
export function regionFormats(stage) {
  return ['umts2100', ...REGION_STAGES.slice(0, stage + 1).filter(s => s.unlock).map(s => s.unlock)];
}
export function regionFunding(stage, legacyCredit = 0) {
  return legacyCredit + REGION_STAGES.slice(0, stage + 1).reduce((sum, s) => sum + s.grant, 0);
}
export function regionGoalDone(stage, stations, evaluation, point, terrain, env) {
  const task = REGION_STAGES[stage];
  if (!task) return false;
  if (task.type === 'build') return stations.length >= task.count;
  if (task.type === 'coverage') return (evaluation?.covPct || 0) >= task.coverage;
  const town = REGION_PHONE_ENDPOINTS.find(c => c.id === task.city);
  return !!point && Math.hypot(point.x - town.x, point.y - town.y) <= 3 && stations.some(s => s.online && terrain.linkAt(s, point, env).rsrp >= -110);
}

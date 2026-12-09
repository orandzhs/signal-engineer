// Offline city planning model. Land is Natural Earth, not a survey of buildable sites.
import { CITY_LAND } from './city-map-data.js';
import { TerrainModel } from './terrain.js';
import { formatFor } from './data.js';
import { clamp, bearingDeg, wrap180 } from './utils.js';

export const CITY_BOUNDS = { minX: -12.2, maxX: 37.2, minY: -25.9, maxY: 27.1 };
export const CITY_STEP = 0.5;
export const CITY_NX = Math.ceil((CITY_BOUNDS.maxX - CITY_BOUNDS.minX) / CITY_STEP);
export const CITY_NY = Math.ceil((CITY_BOUNDS.maxY - CITY_BOUNDS.minY) / CITY_STEP);
export const cityCoord = (lon, lat) => ({ x: 2.3 + (lon - 131.91) * 81.3, y: 2.9 + (43.13 - lat) * 111.1 });
export const cityGeo = (x, y) => ({ lon: 131.91 + (x - 2.3) / 81.3, lat: 43.13 - (y - 2.9) / 111.1 });
function ringContains(ring, x, y) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
export function isCityLand(x, y) {
  if (!Number.isFinite(x) || !Number.isFinite(y) || x < CITY_BOUNDS.minX || x > CITY_BOUNDS.maxX || y < CITY_BOUNDS.minY || y > CITY_BOUNDS.maxY) return false;
  const { lon, lat } = cityGeo(x, y);
  return CITY_LAND.some(poly => ringContains(poly[0], lon, lat) && !poly.slice(1).some(ring => ringContains(ring, lon, lat)));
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
    this.cityCells = new Uint8Array(CITY_NX * CITY_NY);
    for (let j = 0; j < CITY_NY; j++) for (let i = 0; i < CITY_NX; i++) {
      this.cityCells[j * CITY_NX + i] = isCityLand(CITY_BOUNDS.minX + (i + 0.5) * CITY_STEP, CITY_BOUNDS.minY + (j + 0.5) * CITY_STEP) ? 1 : 0;
    }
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
    const clutter = 12 + Math.max(0, 15 * Math.log10(Math.max(1, dKm / 0.35)));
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
    const grid = new Array(this.cityCells.length); let land = 0, covered = 0, quality = 0;
    for (let j = 0; j < CITY_NY; j++) for (let i = 0; i < CITY_NX; i++) {
      const idx = j * CITY_NX + i;
      if (!this.cityCells[idx]) continue;
      land++;
      const rx = { x: CITY_BOUNDS.minX + (i + 0.5) * CITY_STEP, y: CITY_BOUNDS.minY + (j + 0.5) * CITY_STEP };
      let best = null; const links = [];
      for (const s of stations) { if (Math.abs(s.x - rx.x) > 12 || Math.abs(s.y - rx.y) > 12) continue; const l = this.linkAt(s, rx, env); links.push(l); if (!best || l.rsrp > best.rsrp) best = l; }
      if (!best) continue;
      const interferers = links.filter(l => l.bsId !== best.bsId && l.interf === best.interf);
      const power = interferers.reduce((sum, l) => sum + 10 ** ((l.rsrp + 124) / 10), 1);
      const sinr = best.rsrp - (-124 + 10 * Math.log10(power));
      const online = best.rsrp >= best.minRsrp && sinr >= -3;
      const good = online && sinr >= 3 && !best.voiceOnly;
      if (online) covered++; if (good) quality++;
      grid[idx] = { rsrp: best.rsrp, sinr, link: best, status: online ? 'good' : 'weak' };
    }
    return { stations, clusters: [], grid, covPct: land ? Math.round(100 * covered / land) : 0, qualPct: land ? Math.round(100 * quality / land) : 0, capOk: true, totalPop: 0, onlinePop: 0, demandMbps: 0, capacityMbps: 0 };
  }
}

import {earthBulge,seaDiffraction} from './earth-propagation.js';
import {regionalElevation,regionalTile} from './region-elevation.js';
import {contextElevation,hasContextElevation} from './context-elevation.js';
import {CONTEXT_RF} from './context-rf.js';
import {cityCoord,cityGeo,isPrimorye,REGION_CONTEXT,polygonsOf,PRIMORYE_GEOMETRY} from './region-geography.js';
export {cityCoord,cityGeo};
import {aircraftScatter} from './aviation.js';
import {shortwavePropagation} from './ionosphere.js';
import {isCellularFormat} from './cellular-site.js';
import { broadcastFormat, broadcastReception, broadcastAzimuthGain } from './broadcast.js';
import { multipath, digitalReception } from './radio-effects.js';
import { weatherLossDb, weatherSignature, tropoEffect } from './weather.js';
// SPDX-License-Identifier: AGPL-3.0-or-later
// Offline city planning model. Land is OpenStreetMap, not a survey of buildable sites.
import { CITY_LAND } from './city-map-data.js';
import { DEM, DEM_DATA } from './city-elevation-data.js';
import { sectorGain, verticalGain, RS_OFFSET_DB } from './terrain.js';
import { formatFor } from './data.js';
import { clamp, bearingDeg, lerp } from './utils.js';

// The detailed SRTM raster keeps its original origin; the playable grid covers all Primorye.
export const DEM_BOUNDS = { minX: -116.4, maxX: 132, minY: -132.7, maxY: 100.7 };
const regionNW=cityCoord(130.35,48.6),regionSE=cityCoord(139.2,42.2);
export const CITY_BOUNDS = {
  minX:DEM_BOUNDS.minX+Math.floor((regionNW.x-DEM_BOUNDS.minX)/.25)*.25,maxX:regionSE.x,
  minY:DEM_BOUNDS.minY+Math.floor((regionNW.y-DEM_BOUNDS.minY)/.25)*.25,maxY:regionSE.y
};
const DEM_CELL_NX=Math.ceil((DEM_BOUNDS.maxX-DEM_BOUNDS.minX)/.25);
const DEM_CELL_NY=Math.ceil((DEM_BOUNDS.maxY-DEM_BOUNDS.minY)/.25);
export const CITY_STEP = 0.25;
export const CITY_NX = Math.ceil((CITY_BOUNDS.maxX - CITY_BOUNDS.minX) / CITY_STEP);
export const CITY_NY = Math.ceil((CITY_BOUNDS.maxY - CITY_BOUNDS.minY) / CITY_STEP);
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
  if (!Number.isFinite(x) || !Number.isFinite(y)) return false;
  const { lon, lat } = cityGeo(x, y);
  return (inDetailedMap(x,y)?LAND_POLYGONS:CONTEXT_LAND_POLYGONS).some(({ indexes, bounds }) => lon >= bounds[0] && lon <= bounds[2] && lat >= bounds[1] && lat <= bounds[3] && ringContains(indexes[0], lon, lat) && !indexes.slice(1).some(index => ringContains(index, lon, lat)));
}
function inDetailedMap(x,y){return x>=DEM_BOUNDS.minX&&x<=DEM_BOUNDS.maxX&&y>=DEM_BOUNDS.minY&&y<=DEM_BOUNDS.maxY;}
function indexPolygon(rings) {
  const bounds = [Infinity, Infinity, -Infinity, -Infinity];
  for (const [x, y] of rings[0]) { bounds[0] = Math.min(bounds[0], x); bounds[1] = Math.min(bounds[1], y); bounds[2] = Math.max(bounds[2], x); bounds[3] = Math.max(bounds[3], y); }
  return { indexes: rings.map(indexRing), bounds };
}
const LAND_POLYGONS = CITY_LAND.map(indexPolygon);
const CONTEXT_LAND_POLYGONS=REGION_CONTEXT.flatMap(r=>polygonsOf(r.geometry)).map(indexPolygon);
const BUILD_POLYGONS=polygonsOf(PRIMORYE_GEOMETRY).map(indexPolygon);
// Decode lazily: training never needs the regional elevation raster. Each
// residual predicts against the preceding column and the preceding row.
function decodeElevation() {
  const src = atob(DEM_DATA);
  let bit = 0, zeros = 0;
  function read(count) {
    let n = 0;
    while (count--) {
      n = (n << 1) | ((src.charCodeAt(bit >> 3) >> (7 - (bit & 7))) & 1);
      bit++;
    }
    return n;
  }
  const elev = new Uint16Array(DEM.nx * DEM.ny);
  for (let j = 0; j < DEM.ny; j++) {
    let delta = 0;
    for (let i = 0; i < DEM.nx; i++) {
      if (zeros) zeros--;
      else {
        let q = 0;
        while (q < 8 && !read(1)) q++;
        const z = q === 8 ? read(12) : q * 4 + read(2);
        if (z >= 2048) zeros = z - 2048;
        else delta += (z >> 1) ^ -(z & 1);
      }
      const k = j * DEM.nx + i;
      elev[k] = delta * DEM.quantum + (j ? elev[k - DEM.nx] : 0);
    }
  }
  return elev;
}

// Match the OSM shore (including islands). Rasterize at
// the DEM nodes once so that tracing a ray never walks polygon edges.
function makeRegionGrid() {
  const elev = decodeElevation();
  const detailedCells=new Uint8Array(DEM_CELL_NX*DEM_CELL_NY);
  for (let j = 0; j < DEM.ny; j++) {
    const lat = cityGeo(0, DEM_BOUNDS.minY + j * DEM.step).lat;
    const intersections = [];
    for (const { indexes } of LAND_POLYGONS) for (const index of indexes) {
      for (const [[xi, yi], [xk, yk]] of index.get(Math.floor(lat / LAT_BUCKET)) || []) {
        if ((yi > lat) !== (yk > lat)) intersections.push(xi + (lat - yi) * (xk - xi) / (yk - yi));
      }
    }
    intersections.sort((a, b) => a - b);
    const row = j * DEM.nx;
    const column = lon => clamp(Math.ceil((cityCoord(lon, lat).x - DEM_BOUNDS.minX) / DEM.step), 0, DEM.nx);
    let last = 0;
    for (let k = 0; k + 1 < intersections.length; k += 2) {
      const start = column(intersections[k]), end = column(intersections[k + 1]);
      elev.fill(0, row + last, row + start);
      if(j&1)detailedCells.fill(1,(j>>1)*DEM_CELL_NX+(start>>1),(j>>1)*DEM_CELL_NX+(end>>1));
      last = end;
    }
    elev.fill(0, row + last, row + DEM.nx);
  }
  // Rasterize administrative land with scanlines, not millions of point-in-polygon calls.
  const cells=new Uint8Array(CITY_NX*CITY_NY);
  for(let j=0;j<CITY_NY;j++){
    const lat=cityGeo(0,CITY_BOUNDS.minY+(j+.5)*CITY_STEP).lat;
    for(const {indexes} of BUILD_POLYGONS){
      const xs=[];
      for(const index of indexes)for(const [[a,b],[c,d]] of index.get(Math.floor(lat/LAT_BUCKET))||[])
        if((b>lat)!==(d>lat))xs.push(a+(lat-b)*(c-a)/(d-b));
      xs.sort((a,b)=>a-b);
      for(let k=0;k+1<xs.length;k+=2){
        const col=lon=>clamp(Math.ceil((cityCoord(lon,lat).x-CITY_BOUNDS.minX)/CITY_STEP-.5),0,CITY_NX);
        cells.fill(1,j*CITY_NX+col(xs[k]),j*CITY_NX+col(xs[k+1]));
      }
    }
  }
  // Retain the exact old shoreline grid and cell centres in the detailed south.
  const dx=Math.round((DEM_BOUNDS.minX-CITY_BOUNDS.minX)/CITY_STEP);
  const dy=Math.round((DEM_BOUNDS.minY-CITY_BOUNDS.minY)/CITY_STEP);
  for(let j=0;j<DEM_CELL_NY;j++)for(let i=0;i<DEM_CELL_NX;i++){
    const k=(j+dy)*CITY_NX+i+dx;
    cells[k]&=detailedCells[j*DEM_CELL_NX+i];
  }
  return { elev, cells,detailedCells,landCount:cells.reduce((sum,v)=>sum+v,0) };
}

// Approximate one-off macro-site CAPEX, not a vendor quote or local tender.
export function cityCost(s) {
  const fmt = formatFor(s);
  if (fmt.omni) return { tower: (s.mastH || 6) > 6 ? 5000 : 1000, radio: fmt.id === 'wifi868' ? 800 : fmt.id === 'wifi5000' ? 500 : 300, power: 100, backhaul: 500, commissioning: 300 };
  const radio = ({ lte1800: 60000, lte2600: 70000, nr3500: 90000, gsm900: 40000, umts2100: 50000 })[fmt.id] || 50000;
  if(s.cellularHostId&&isCellularFormat(fmt.id))return {tower:0,radio,power:0,backhaul:0,commissioning:20000};
  return { tower: s.mastH > 30 ? 260000 : 230000, radio, power: 20000, backhaul: 25000, commissioning: 20000 };
}
export const cityCostTotal = s => Object.values(cityCost(s)).reduce((a, b) => a + b, 0);
export const dollars = n => '$' + Math.round(n).toLocaleString('en-US');

// Keep the path budget independent of azimuth and weather: rotating the
// array must not retrace thousands of identical paths through the DEM.
function receive(path, azimuth, env) {
  const gh = path.omni ? 0 : path.broadcast?broadcastAzimuthGain(path.bearing,azimuth):sectorGain(path.bearing, azimuth);
  const weatherLoss = weatherLossDb(path.dKm, path.freqMHz || 1800, env);
  const echo=multipath(path);
  const hf=path.broadcast&&path.freqMHz>=3&&path.freqMHz<=30?shortwavePropagation({frequencyMHz:path.freqMHz,distanceKm:path.dKm,eirpDbm:path.eirp,night:!!env.broadcastNight,elevationDeg:path.hfElevationDeg||35,timeSeconds:env.ionosphereHour*3600||0}):null;
  const nightGain=path.broadcast&&!hf&&env.broadcastNight?(path.freqMHz<.4?2:path.freqMHz<3?8:path.freqMHz<30?12:0):0;
  const aircraft=path.aircraftPath?aircraftScatter({...path.aircraftPath,frequencyMHz:path.freqMHz,planes:env.aircraft||[],seconds:env.aviationSeconds||0}):{gainDb:0,dopplerHz:0,count:0};
  const tropo=tropoEffect({id:path.formatId,freqMHz:path.freqMHz},env);
  return { ...path, gh, weatherLoss, tropoGain: tropo.gainDb, rangeFactor:tropo.rangeFactor,
    aircraft,ionosphere:hf,multipath:echo, rsrp: (hf?hf.levelDbm:path.level) + gh - weatherLoss + (hf?0:tropo.gainDb + echo.gainDb) + nightGain + aircraft.gainDb };
}

function reception(links) {
  let best = links[0];
  for (const l of links) if (l.rsrp > best.rsrp) best = l;
  let power = 1; // referenced to a -124 dBm noise floor
  for (const l of links) if (l !== best && l.interf === best.interf) power += 10 ** ((l.rsrp + 124) / 10);
  const sinr = best.rsrp - (-124 + 10 * Math.log10(power)) - (best.multipath?.penaltyDb||0);
  const bc=broadcastFormat(best.formatId);
  const broadcast=bc?broadcastReception(bc,sinr,best.rsrp):null;
  const digital=digitalReception(best.formatId,best.modulation,sinr,best.bwMHz);
  const cellular=isCellularFormat(best.formatId);
  const online = broadcast?broadcast.ok:best.rsrp >= best.minRsrp+(cellular?3:0) && sinr >= (cellular?0:-3) && (!digital||digital.ok);
  return { rsrp: best.rsrp, sinr, digital, broadcast, link: best, status: online ? 'good' : 'weak', quality: online && (broadcast?broadcast.score>=70:sinr >= (cellular?8:3) && (!cellular||best.rsrp>=best.minRsrp+8) && !best.voiceOnly) };
}

const RX_HEIGHT = 1.6; // handheld receiver above ground, metres
const MAX_DIFF_DB = 40;

let sharedRegionGrid;
export class CityTerrain {
  constructor() {
    const { elev, cells,landCount,detailedCells } = sharedRegionGrid ||= makeRegionGrid();
    this.elev = elev;
    this.cityCells = cells;
    this.detailedCells=detailedCells;
    this.landCount = landCount;
    this.clearCoverage();
  }

  // The raster is shared across sessions; cached paths belong to one network.
  clearCoverage() {
    this.fields = new WeakMap();
    this.network = null;
  }

  // Bilinear samples in the map's kilometre projection. Use exact shore
  // checks at arbitrary endpoints and the rasterized shore inside rays.
  hasDetailedElevation(x,y) {const {lon,lat}=cityGeo(x,y);return inDetailedMap(x,y)||!!regionalTile(lon,lat);}
  hasElevation(x,y) {const {lon,lat}=cityGeo(x,y);return hasContextElevation(lon,lat);}
  elevationSource(x,y) {return this.hasDetailedElevation(x,y)?'SRTM · около 100–155 м':'ETOPO · 10′ (около 13–19 км)';}
  height(x, y, raster = false) {
    if(!inDetailedMap(x,y)){
      if(!raster&&this.isWater(x,y))return 0;
      const {lon,lat}=cityGeo(x,y);return regionalElevation(lon,lat)??contextElevation(lon,lat);
    }
    if (!raster && this.isWater(x, y)) return 0;
    const fx = (x - DEM_BOUNDS.minX) / DEM.step, fy = (y - DEM_BOUNDS.minY) / DEM.step;
    const i = Math.floor(fx), j = Math.floor(fy);
    const k = j * DEM.nx + i, e = this.elev;
    const top = lerp(e[k], e[k + 1], fx - i);
    const bottom = lerp(e[k + DEM.nx], e[k + DEM.nx + 1], fx - i);
    return lerp(top, bottom, fy - j);
  }
  landAt(x, y) { return this.isWater(x, y) ? 0 : 1; }
  isWater(x, y) { return !isCityLand(x, y); }
  buildingAt() { return null; }
  distToRoad() { return 0; }
  autoAim(bs) { bs.azimuth = 0; bs.tilt = 4; bs.powerDbm = formatFor(bs).txDbm ?? 46; }

  // Effective Earth radius k = 4/3. In km, the bulge in metres is
  // 1000 d1 d2 / (2 k R). Sample twice per DEM interval, including the
  // exact same intermediate points for coverage and the visible profile.
  trace(ax, ay, ah, bx, by, bh, { freqMHz = 1800, pts, maxLoss = Infinity, coarse = false } = {}) {
    const dKm = Math.hypot(bx - ax, by - ay);
    // Detailed sampling where the native southern raster is available; the
    // rest of the region uses 250 m ray steps; overview-only traces are coarser.
    const traceStep=coarse?4:inDetailedMap(ax,ay)&&inDetailedMap(bx,by)?DEM.step:.5;
    const n = Math.max(4, Math.min(coarse?48:Infinity,Math.ceil(dKm * 2 / traceStep)));
    const fScale = 17.32 * Math.sqrt(dKm / (freqMHz / 1000));
    // For heatmaps only, stop once even an aligned sector in clear weather
    // would be below the field cutoff. Inverse of the knife-edge loss below.
    const limit = maxLoss >= MAX_DIFF_DB ? Infinity : Math.max(-0.78, 0.1 + Math.sinh((maxLoss - 6.9) * Math.LN10 / 20));
    let maxObs = -Infinity, obsKm = 0, obsH = 0, v = -Infinity, waterSamples = 0;
    if (pts) pts.push({ d: 0, x: ax, y: ay, h: this.height(ax, ay), ray: ah, fTop: ah, fBot: ah });
    for (let i = 1; i < n; i++) {
      const t = i / n, d = t * dKm;
      const x = lerp(ax, bx, t), y = lerp(ay, by, t);
      const water = inDetailedMap(x,y)
        ? !this.detailedCells[Math.floor((y-DEM_BOUNDS.minY)/CITY_STEP)*DEM_CELL_NX+Math.floor((x-DEM_BOUNDS.minX)/CITY_STEP)]
        : this.isWater(x,y);
      if (water) waterSamples++;
      const h = water ? 0 : this.height(x, y, true);
      const ray = lerp(ah, bh, t) - earthBulge(d,dKm);
      const f1 = fScale * Math.sqrt(t * (1 - t));
      // Mark the highest obstruction. The worst *relative* Fresnel
      // clearance may be elsewhere, even on a line-of-sight path.
      if (h - ray > maxObs) { maxObs = h - ray; obsKm = d; obsH = h; }
      if (f1) v = Math.max(v, Math.SQRT2 * (h - ray) / f1);
      if (v > limit) return null;
      if (pts) pts.push({ d, x, y, h, water, ray, fTop: ray + f1, fBot: ray - f1 });
    }
    if (pts) pts.push({ d: dKm, x: bx, y: by, h: this.height(bx, by), ray: bh, fTop: bh, fBot: bh });
    // Land: single knife edge, capped for the game. Beyond the marine horizon,
    // use smooth-Earth diffraction instead of treating the whole Earth as one ridge.
    const knifeLoss = v <= -0.78 ? 0 : clamp(6.9 + 20 * Math.asinh(v - 0.1) / Math.LN10, 0, MAX_DIFF_DB);
    const waterFraction=waterSamples/(n-1),sea=seaDiffraction(dKm,freqMHz,ah,bh,waterFraction);
    const diffLoss=Math.max(knifeLoss,sea.lossDb);
    return { dKm, radioHorizonKm:sea.horizonKm,seaDiffractionDb:sea.lossDb,diffractionModel:sea.lossDb>knifeLoss?'smooth-earth-sea':'knife-edge',waterKm: dKm * waterFraction, maxObs, obsKm, obsH, diffLoss, los: maxObs <= 0, buildLoss: 0, glassBlock: false, forestKm: 0 };
  }

  profile(bs, x, y) {
    const freqMHz = formatFor(bs).freqMHz;
    const key = [bs.x, bs.y, bs.mastH, freqMHz, x, y].join(':');
    if (key === this.profileKey) return this.lastProfile;
    const ha = this.height(bs.x, bs.y) + (bs.mastH || 30), hb = this.height(x, y) + RX_HEIGHT;
    const pts = [];
    const tr = this.trace(bs.x, bs.y, ha, x, y, hb, { freqMHz, pts });
    // Endpoint surface classification is needed to draw continuous coastlines.
    pts[0].water=this.isWater(bs.x,bs.y);
    pts[pts.length-1].water=this.isWater(x,y);
    this.profileKey = key;
    this.lastProfile = { pts, dKm: tr.dKm, ha, hb, tr, blocked: !tr.los, maxObs: tr.maxObs, obsKm: tr.obsKm };
    return this.lastProfile;
  }

  linkAt(bs, rx, env = {}, { ha, grid = false, minLevel = -Infinity, coarse = false } = {}) {
    ha ??= this.height(bs.x, bs.y) + (bs.mastH || 30);
    const fmt = formatFor(bs), hr = this.height(rx.x, rx.y, grid) + RX_HEIGHT;
    const dKm = Math.max(0.05, Math.hypot(rx.x - bs.x, rx.y - bs.y));
    const fspl = 32.44 + 20 * Math.log10(dKm) + 20 * Math.log10(fmt.freqMHz);
    const bearing = bearingDeg(bs.x, bs.y, rx.x, rx.y);
    const gv = fmt.omni && !fmt.broadcast ? 0 : verticalGain(hr - ha, dKm, bs.tilt);
    const rangePenalty = fmt.broadcast ? (fmt.longwave?dKm*(fmt.freqMHz<.4?.65:fmt.freqMHz<3?.9:1.1):0) : fmt.id === 'dect' ? Math.max(0, dKm - 0.3) * 80 : fmt.omni ? Math.max(0, dKm - fmt.coverageRadius / 3) * 100 : 0;
    const landClutter = 12 + 15 * Math.log10(Math.max(1, dKm / 0.35));
    const eirp = (fmt.txDbm ?? bs.powerDbm ?? 46) + (fmt.antennaGain ?? 16.2);
    const freeUpperLevel = eirp + gv - fspl - rangePenalty - (fmt.referenceOffset ?? RS_OFFSET_DB);
    const reserve=fmt.broadcast?26:14;
    if (!(fmt.broadcast&&fmt.freqMHz>=3&&fmt.freqMHz<=30)&&freeUpperLevel + reserve < minLevel) return null;
    const tr = fmt.longwave?{dKm,waterKm:0,diffLoss:0,los:true,maxObs:0,obsKm:0}:this.trace(bs.x, bs.y, ha, rx.x, rx.y, hr, { freqMHz: fmt.freqMHz, maxLoss: freeUpperLevel + reserve - minLevel, coarse });
    if (!tr) return null;
    // Land clutter is not accumulated as if an open sea path were a city street.
    const landFraction=Math.max(0,1-(tr.waterKm||0)/dKm);
    const clutterLoss=rangePenalty+landClutter*landFraction;
    const level=freeUpperLevel-landClutter*landFraction-tr.diffLoss;
    if(grid&&!(fmt.broadcast&&fmt.freqMHz>=3&&fmt.freqMHz<=30)&&level+reserve<minLevel)return null;
    return receive({
      aircraftPath:grid?null:{tx:{x:bs.x,y:bs.y,mastH:bs.mastH},rx:{x:rx.x,y:rx.y,mastH:RX_HEIGHT}},bsId: bs.id, hfElevationDeg:bs.hfElevationDeg||35,broadcast:!!fmt.broadcast, freqMHz: fmt.freqMHz,txHeightM:ha,rxHeightM:hr, ...tr, omni: !!fmt.omni, bearing, gv, fspl, eirp, level, clutterLoss,
      forestLoss: 0, indoorLoss: 0, excess: 0, formatId: fmt.id, interf: fmt.interf,
      voiceOnly: !!fmt.voiceOnly, minRsrp: fmt.minRsrp, modulation:bs.modulation||'auto', bwMHz:fmt.bwMHz ?? (fmt.id==='nr3500'?18:fmt.id.startsWith('lte')?10:5),
    }, bs.azimuth, env);
  }

  measureAt(stations, point, env) {
    const links = stations.filter(s => s.online !== false).map(s => this.linkAt(s, point, env));
    return { point, links, ...(links.length ? reception(links) : { link: null }) };
  }

  _field(s, env) {
    const fmt = formatFor(s);
    const key = [s.id, s.x, s.y, s.mastH, fmt.id, s.tilt, s.powerDbm, s.freqMHz, s.modulation,s.antennaPattern,s.hfElevationDeg].join(':');
    let field = this.fields.get(s);
    if (!field || field.key !== key) {
      const ha = this.height(s.x, s.y) + (s.mastH || 30);
      const options = { ha, grid: true, minLevel: fmt.broadcast?fmt.minRsrp-25:-140 };
      const cells = [];
      // Keep the regional calculation local, extending the window for the
      // longer reach of low-band retro stations.
      const radius = fmt.broadcast?8:1.6 * (fmt.coverageRadius ?? (fmt.id === 'dect' ? 1.5 : fmt.freqMHz < 600 ? 30 : fmt.freqMHz < 1000 ? 20 : 12));
      const i0 = Math.max(0, Math.floor((s.x - radius - CITY_BOUNDS.minX) / CITY_STEP));
      const i1 = Math.min(CITY_NX - 1, Math.ceil((s.x + radius - CITY_BOUNDS.minX) / CITY_STEP));
      const j0 = Math.max(0, Math.floor((s.y - radius - CITY_BOUNDS.minY) / CITY_STEP));
      const j1 = Math.min(CITY_NY - 1, Math.ceil((s.y + radius - CITY_BOUNDS.minY) / CITY_STEP));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const idx = j * CITY_NX + i;
        // The political/build boundary must not cut off RF over water or neighbours.
        const x = CITY_BOUNDS.minX + (i + 0.5) * CITY_STEP, y = CITY_BOUNDS.minY + (j + 0.5) * CITY_STEP;
        if ((x - s.x) ** 2 + (y - s.y) ** 2 > radius ** 2) continue;
        const link = this.linkAt(s, { x, y }, env, options);
        if (link) cells.push({ idx, link });
      }
      // Broadcasting: a coarse outer halo reveals weak reception beyond the
      // old local circle, without tracing every distant 250 m cell separately.
      if(fmt.broadcast) {
        // The land mask and 2 km block membership are station-independent.
        // Build them once, not by scanning 8 million cells per transmitter.
        if(!this.broadcastBlocks){
          this.broadcastBlocks=[];
          const stride=8;
          for(let j=0;j<CITY_NY;j+=stride)for(let i=0;i<CITY_NX;i+=stride){
            const targets=[];
            for(let dy=0;dy<stride&&j+dy<CITY_NY;dy++)for(let dx=0;dx<stride&&i+dx<CITY_NX;dx++){
              const idx=(j+dy)*CITY_NX+i+dx;
              if(this.cityCells[idx])targets.push(idx);
            }
            if(targets.length)this.broadcastBlocks.push(Uint32Array.from(targets));
          }
        }
        for(const block of this.broadcastBlocks){
          // Only blocks crossing the small high-resolution disk need filtering.
          const first=block[0],bx=CITY_BOUNDS.minX+(first%CITY_NX+.5)*CITY_STEP,by=CITY_BOUNDS.minY+(Math.floor(first/CITY_NX)+.5)*CITY_STEP;
          let targets=block;
          if(Math.abs(bx-s.x)<radius+2&&Math.abs(by-s.y)<radius+2){
            targets=block.filter(idx=>{
              const x=CITY_BOUNDS.minX+(idx%CITY_NX+.5)*CITY_STEP,y=CITY_BOUNDS.minY+(Math.floor(idx/CITY_NX)+.5)*CITY_STEP;
              return (x-s.x)**2+(y-s.y)**2>radius**2;
            });
          }
          if(!targets.length)continue;
          const idx=targets[Math.floor(targets.length/2)];
          const x=CITY_BOUNDS.minX+(idx%CITY_NX+.5)*CITY_STEP,y=CITY_BOUNDS.minY+(Math.floor(idx/CITY_NX)+.5)*CITY_STEP;
          const link=this.linkAt(s,{x,y},env,{...options,coarse:true});
          if(link&&(fmt.longwave&&fmt.freqMHz>=3||link.level+26>=fmt.minRsrp-25))for(const idx of targets)cells.push({idx,link});
        }
      }
      const contextCells=[];
      for(let j=0;j<CONTEXT_RF.ny;j++)for(let i=0;i<CONTEXT_RF.nx;i++){
        const x=CONTEXT_RF.minX+(i+.5)*CONTEXT_RF.step,y=CONTEXT_RF.minY+(j+.5)*CONTEXT_RF.step;
        const ci=Math.floor((x-CITY_BOUNDS.minX)/CITY_STEP),cj=Math.floor((y-CITY_BOUNDS.minY)/CITY_STEP);
        const insideGrid=ci>=0&&ci<CITY_NX&&cj>=0&&cj<CITY_NY;
        if(insideGrid&&this.cityCells[cj*CITY_NX+ci])continue;
        if(insideGrid&&(x-s.x)**2+(y-s.y)**2<=radius**2)continue;
        const link=this.linkAt(s,{x,y},env,{...options,coarse:true});
        if(link)contextCells.push({idx:j*CONTEXT_RF.nx+i,link});
      }
      field = { key, station:s, cells, contextCells, azimuth: s.azimuth, weather: weatherSignature(env) };
      this.fields.set(s, field);
    }
    return field;
  }

  evaluate(stations, env = {}) {
    const fields = stations.map(s => {
      s.online = (formatFor(s).broadcast || !Array.isArray(env.transportIds) || env.transportIds.includes(s.id))&&!(env.powerOutageIds||[]).includes(s.id)&&!(env.thermalOutageIds||[]).includes(s.id);
      s.backhaul = {ok:s.online,type:formatFor(s).broadcast?'local-programme':Array.isArray(env.transportIds)?'transport':'fiber',cost:0,reason:(env.thermalOutageIds||[]).includes(s.id)?'Термозащита: перегрев оборудования':(env.powerOutageIds||[]).includes(s.id)?'Обрыв питающей электролинии':s.online?(formatFor(s).broadcast?'Местный источник программы':Array.isArray(env.transportIds)?'Подключение к узлу есть':'Условное подключение без проверки транспорта'):'Нет транспортного пути к узлу'}; s.loadMbps = 0; s.capMbps = formatFor(s).capMbps; s.overloaded = false;
      return s.online?this._field(s, env):null;
    }).filter(Boolean);

    // Keep the list of paths reaching each cell while the sites are fixed.
    // Rotating a station only affects its own footprint (including overlaps).
    const prev = this.network;
    const sameSites = prev && fields.length === prev.fields.length && fields.every((f, i) => f === prev.fields[i]);
    if (!sameSites) {
      const paths = Object.create(null), indices = [];
      for (const field of fields) for (const cell of field.cells) {
        const i = cell.idx;
        if (!paths[i]) { paths[i] = []; indices.push(i); }
        paths[i].push(cell);
      }
      const contextPaths=Object.create(null),contextIndices=[];
      for(const field of fields)for(const cell of field.contextCells){
        if(!contextPaths[cell.idx]){contextPaths[cell.idx]=[];contextIndices.push(cell.idx);}
        contextPaths[cell.idx].push(cell);
      }
      this.network = { fields, paths, indices,contextPaths,contextIndices };
    }
    const { paths, indices } = this.network;
    const changed = [], signature=weatherSignature(env);
    for(const field of fields){
      const azimuth=field.station.azimuth;
      if(field.azimuth===azimuth&&field.weather===signature)continue;
      // A broadcast halo deliberately shares one path across a 2 km block.
      // Preserve that sharing when weather/azimuth changes instead of creating
      // and recalculating up to 64 identical receiver objects per block.
      const updated=new Map();
      const update=c=>{
        let link=updated.get(c.link);
        if(!link){link=receive(c.link,azimuth,env);updated.set(c.link,link);}
        c.link=link;
      };
      field.cells.forEach(update);field.contextCells.forEach(update);
      field.azimuth=azimuth;field.weather=signature;changed.push(field);
    }
    // Repeated UI recomputes must not rebuild an unchanged reception grid.
    // A trie also shares reception results for identical coarse-path tuples,
    // including overlapping transmitters; interference is still calculated.
    const memo=new Map();let memoNodes=0;
    const cellReception=cells=>{
      let node=memo;
      for(const c of cells){
        let child=node.get(c.link);
        if(!child){
          if(memoNodes>=100000)return reception(cells.map(c=>c.link));
          child=new Map();node.set(c.link,child);memoNodes++;
        }
        node=child;
      }
      if(!node.result)node.result=reception(cells.map(c=>c.link));
      return node.result;
    };
    const unchanged=sameSites&&changed.length===0;
    const partial=sameSites&&changed.length===1;
    const grid=unchanged?prev.grid:partial?Object.assign(Object.create(null),prev.grid):Object.create(null);
    let covered=unchanged||partial?prev.covered:0,quality=unchanged||partial?prev.quality:0;
    const affected=unchanged?[]:partial?changed[0].cells.map(c=>c.idx):indices;
    for(const idx of affected){
      if(this.cityCells[idx]&&grid[idx]?.status==='good')covered--;
      if(this.cityCells[idx]&&grid[idx]?.quality)quality--;
      const r=cellReception(paths[idx]);grid[idx]=r;
      if(this.cityCells[idx]&&r.status==='good')covered++;
      if(this.cityCells[idx]&&r.quality)quality++;
    }
    const contextGrid=unchanged?prev.contextGrid:partial?Object.assign(Object.create(null),prev.contextGrid):Object.create(null);
    const contextAffected=unchanged?[]:partial?changed[0].contextCells.map(c=>c.idx):this.network.contextIndices;
    for(const idx of contextAffected)contextGrid[idx]=cellReception(this.network.contextPaths[idx]);
    Object.assign(this.network,{grid,covered,quality,contextGrid});
    if(!unchanged)this.coverageRevision=(this.coverageRevision||0)+1;
    const pct = n => Math.round(10000 * n / this.landCount) / 100;
    return {
      revision:this.coverageRevision, stations, clusters: [], grid, indices, contextGrid,contextIndices:this.network.contextIndices, covPct: pct(covered), qualPct: pct(quality),
      coveredKm2: covered * CITY_STEP ** 2, capOk: true, totalPop: 0, onlinePop: 0, demandMbps: 0, capacityMbps: 0,
    };
  }
}

// Regional campaign: 1%, then five percentage-point steps to 40% of land.
// Regional rollout budgets and site limits are separate from the training sandbox.
export const REGION_MAX_STATIONS = 512;
export const REGION_STAGES = [
  { goal: 'Постройте первую станцию', type: 'build', count: 1 },
  { goal: 'Измерьте сигнал рядом с Владивостоком', type: 'measure', city: 'vladivostok' },
  { goal: 'Обеспечьте сигнал на 1% суши', type: 'coverage', coverage: 1 },
  { goal: 'Постройте две станции', type: 'build', count: 2, unlock: 'lte1800' },
  { goal: 'Обеспечьте сигнал на 5% суши', type: 'coverage', coverage: 5 },
  { goal: 'Обеспечьте сигнал на 10% суши', type: 'coverage', coverage: 10 },
  { goal: 'Обеспечьте сигнал на 15% суши', type: 'coverage', coverage: 15 },
  { goal: 'Обеспечьте сигнал на 20% суши', type: 'coverage', coverage: 20, unlock: 'lte2600' },
  { goal: 'Обеспечьте сигнал на 25% суши', type: 'coverage', coverage: 25 },
  { goal: 'Обеспечьте сигнал на 30% суши', type: 'coverage', coverage: 30, unlock: 'nr3500' },
  { goal: 'Обеспечьте сигнал на 35% суши', type: 'coverage', coverage: 35 },
  { goal: 'Обеспечьте сигнал на 40% суши', type: 'coverage', coverage: 40 },
].map((stage, index) => ({ ...stage, grant: (24 - index) * 1000000 }));
// Stage is zero-based: entering stage 7 means six tasks have been completed.
export function regionFormats(stage) {
  return ['umts2100', 'gsm900', 'gsm1800', 'lte800', 'wifi868', 'wifi2400', 'wifi5000', ...(stage >= REGION_STAGES.length / 2 ? ['lte450'] : []), ...REGION_STAGES.slice(0, stage + 1).filter(s => s.unlock).map(s => s.unlock)];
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

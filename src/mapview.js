import {isCellularFormat} from './cellular-site.js';
import {fiberNodes,fiberRouteStats} from './fiber-editor.js';
import {CONTEXT_RF} from './context-rf.js';
import {CONTEXT_BOUNDS,REGION_CONTEXT,PRIMORYE_GEOMETRY,polygonsOf,isPrimorye,contextRegionAt} from './region-geography.js';
import {CIVIL_PORTS} from './maritime.js';
import {AIRPORTS} from './aviation.js';
import {CONNECTIONS,terminalModel} from './infrastructure.js';
import { WEATHER_NAMES } from './weather.js';
// SPDX-License-Identifier: AGPL-3.0-or-later
// SPDX-FileCopyrightText: Copyright (C) 2026 orandzhs
// Signal Engineer: free software under GNU AGPL v3.0 or later; see LICENSE.

// 2D coastal map renderer: calm neutral-graphite hillshade + contours, quiet RF overlay, houses with bars.
import { WORLD, PADS, CORE, ROADS, BUILDINGS, HOUSES, CLUSTERS, coastY } from './terrain.js';
import { formatFor } from './data.js';
import { CITY_LAND, CITY_ROADS, REGION_ROADS } from './city-map-data.js';
import { CITY_BOUNDS, CITY_STEP, CITY_NX, CITY_NY, REGION_PHONE_ENDPOINTS, cityCoord, cityGeo } from './city.js';
import { routeStats } from './telephone.js';
import { ReliefLayer } from './relief.js';
import { clamp, lerp, rad, dirVec, wrap360 } from './utils.js';

// Continuous green/amber signal gradient, evaluated per 250 m cell.
export function regionalHeatColor(g, mode) {
  if(g?.link?.broadcast) {
    const level=g.rsrp-g.link.minRsrp;
    const fmt=formatFor({formatId:g.link.formatId});
    // Green means robust reception, not merely detectable field strength.
    // Both overlays require >=20 dB level reserve; digital needs 10 dB
    // SINR reserve, analog at least 30 dB SINR for a clean picture/programme.
    const requiredSinr=fmt.digital?fmt.threshold:Math.max(20,fmt.threshold||0);
    let metric=Math.min(level-10,g.sinr-requiredSinr);
    // A strong but substantially diffracted path is not the same class as
    // clear reception next to the transmitter. It stays amber at best.
    if((g.link.diffLoss||0)>=10)metric=Math.min(metric,9);
    if(level< -25)return null;
    if(level< -5)return [115,145,195,Math.round((18+(level+25)*1.8)*clamp((level+25)/10,0,1))];
    if(level<0||metric<0)return [200,139,91,62];
    if(metric<10)return [207,178,105,72];
    const strength=clamp((metric-10)/25,0,1);
    return [99,170,143,Math.round(78+strength*27)];
  }
  if (!g?.link || g.rsrp < g.link.minRsrp - 5) return null;
  if(isCellularFormat(g.link.formatId)){
    const reserve=g.rsrp-g.link.minRsrp;
    let score=Math.min((reserve-3)/17,g.sinr/15);
    if((g.link.diffLoss||0)>=10)score=Math.min(score,.35);
    const value=clamp(score,0,1),fade=clamp((reserve+5)/10,0,1);
    // Green needs both level reserve and SINR; shadow remains amber.
    return [Math.round(210-110*value),Math.round(153+22*value),Math.round(90+55*value),Math.round((58+40*value)*fade)];
  }
  const metric = mode === 'quality' ? g.sinr : g.rsrp - g.link.minRsrp;
  const value = clamp((metric + 5) / (mode === 'quality' ? 25 : 30), 0, 1);
  return [Math.round(230 - value * 125), Math.round(130 + value * 85), Math.round(80 + value * 90), Math.round((65 + value * 70)*clamp((g.rsrp-g.link.minRsrp+5)/10,0,1))];
}

export function drawDetailedCoast(ctx,view,detail){
  const b=view.cityCoastBounds;
  ctx.save();
  ctx.beginPath();ctx.rect(b.minX,b.minY,b.maxX-b.minX,b.maxY-b.minY);ctx.clip();
  ctx.fillStyle='#101c27';ctx.fillRect(b.minX,b.minY,b.maxX-b.minX,b.maxY-b.minY);
  ctx.fillStyle='#343332';ctx.fill(view.cityCoastPath,'evenodd');
  ctx.save();ctx.clip(view.cityCoastPath,'evenodd');
  // Match neighbouring-country shading outside the playable region rather
  // than painting the entire rectangular extract as Primorye.
  view.relief.drawContext(ctx,view,detail);
  ctx.save();ctx.clip(view.cityLandPath,'evenodd');
  ctx.fillStyle='#424943';ctx.fill(view.cityLandPath,'evenodd');
  view.relief.drawContext(ctx,view,detail,true);
  view.relief.drawRegional(ctx,view,detail,true);
  view.relief.draw(ctx,view,detail);ctx.restore();ctx.restore();
  ctx.strokeStyle='#718688';ctx.lineWidth=1/view.box.s;ctx.stroke(view.cityCoastOutline);
  ctx.restore();
}

const SCALE = 7; // offscreen px per 50 m cell -> 840 x 630

export class MapView {
  constructor(terrain) {
    this.terrain = terrain;
    this.base = null;
    this.heat = document.createElement('canvas');
    this.heat.width = WORLD.nx; this.heat.height = WORLD.ny;
    this.heatKey = '';
    this.box = { x: 0, y: 0, w: 1, h: 1, s: 1 };
    this.minZoom = 1;
    this.zoom = 1;
    this.center = { x: WORLD.w / 2, y: WORLD.h / 2 };
    this.hover = null;
    this.particles = [];
    this.cars = [0.08, 0.31, 0.57, 0.82];
    this._buildBase();
    this._buildCityPaths();
  }

  _buildBase() {
    const c = document.createElement('canvas');
    c.width = WORLD.nx * SCALE; c.height = WORLD.ny * SCALE;
    const ctx = c.getContext('2d');
    const t = this.terrain;
    const img = ctx.createImageData(c.width, c.height);
    for (let py = 0; py < c.height; py++) {
      for (let px = 0; px < c.width; px++) {
        const x = (px + 0.5) / c.width * WORLD.w;
        const y = (py + 0.5) / c.height * WORLD.h;
        const h = t.height(x, y);
        const idx = (py * c.width + px) * 4;
        if (h <= 0 || y > coastY(x)) {
          const depth = clamp((y - coastY(x)) / 0.7, 0, 1);
          img.data[idx] = 11 + (1 - depth) * 6;
          img.data[idx + 1] = 16 + (1 - depth) * 8;
          img.data[idx + 2] = 22 + (1 - depth) * 10;
        } else {
          const hx = t.height(x + 0.03, y) - t.height(x - 0.03, y);
          const hy = t.height(x, y + 0.03) - t.height(x, y - 0.03);
          const shade = clamp(0.88 + (-hx * 0.9 - hy * 0.7) * 0.08, 0.66, 1.24);
          const e = clamp(h / 115, 0, 1);
          const land = t.landAt(x, y);
          let r = lerp(26, 70, e), g = lerp(30, 74, e), b = lerp(33, 76, e);
          if (land === 2) { r = lerp(22, 44, e); g = lerp(29, 52, e); b = lerp(28, 48, e); }
          else if (land === 3) { r += 7; g += 7; b += 8; }
          else if (land === 5) { r += 10; g += 12; b += 15; }
          const cm = ((h % 12) + 12) % 12;
          const gradMag = Math.hypot(hx, hy) / 0.06;
          const contour = cm < Math.max(0.35, gradMag * 0.012) ? 11 : 0;
          img.data[idx] = clamp(r * shade + contour, 0, 255);
          img.data[idx + 1] = clamp(g * shade + contour, 0, 255);
          img.data[idx + 2] = clamp(b * shade + contour, 0, 255);
        }
        img.data[idx + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);

    // Quiet coastline
    ctx.strokeStyle = 'rgba(185,200,215,.32)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    for (let i = 0; i <= 120; i++) {
      const x = i / 120 * WORLD.w, y = coastY(x);
      const px = x / WORLD.w * c.width, py = y / WORLD.h * c.height;
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.stroke();

    // Forest tree marks
    ctx.fillStyle = 'rgba(150,172,160,.24)';
    for (let j = 1; j < WORLD.ny; j += 2) for (let i = 1; i < WORLD.nx; i += 2) {
      if (t.land[j * WORLD.nx + i] !== 2) continue;
      const px = i * SCALE + ((j * 7) % 5), py = j * SCALE + ((i * 3) % 5);
      ctx.beginPath(); ctx.moveTo(px, py - 3); ctx.lineTo(px - 2.4, py + 2); ctx.lineTo(px + 2.4, py + 2); ctx.fill();
    }
    this.base = c;
  }

  layout(w, h) {
    const padX = 14, padTop = 40, padBot = 16;
    const s = Math.min((w - padX * 2) / WORLD.w, (h - padTop - padBot) / WORLD.h) * this.zoom;
    const bw = WORLD.w * s, bh = WORLD.h * s;
    const cx = w / 2, cy = padTop + (h - padTop - padBot) / 2;
    this.box = { x: cx - this.center.x * s, y: cy - this.center.y * s, w: bw, h: bh, s };
    this.viewport = { w, h };
    return this.box;
  }

  zoomAt(factor, px, py) {
    if (!this.viewport) return;
    const before = this.toWorld(px, py);
    this.zoom = clamp(this.zoom * factor, this.minZoom ?? 0.12, 4);
    this.layout(this.viewport.w, this.viewport.h);
    const after = this.toWorld(px, py);
    this.center.x += before.x - after.x;
    this.center.y += before.y - after.y;
    this.layout(this.viewport.w, this.viewport.h);
  }

  panBy(dx, dy) {
    if (!this.viewport) return;
    this.center.x -= dx / this.box.s;
    this.center.y -= dy / this.box.s;
    this.layout(this.viewport.w, this.viewport.h);
  }

  frameFiberRoute(points){
    if(!this.viewport||points.length<2)return;
    const {w,h}=this.viewport,xs=points.map(p=>p.x),ys=points.map(p=>p.y);
    const minX=Math.min(...xs),maxX=Math.max(...xs),minY=Math.min(...ys),maxY=Math.max(...ys);
    const unit=Math.min((w-28)/WORLD.w,(h-56)/WORLD.h);
    const scale=Math.min(Math.max(120,w-120)/Math.max(2,maxX-minX+1),Math.max(100,h-220)/Math.max(2,maxY-minY+1));
    this.zoom=clamp(scale/unit,this.minZoom??.001,4);
    this.center={x:(minX+maxX)/2,y:(minY+maxY)/2-30/(unit*this.zoom)};
    this.layout(w,h);
  }

  showCity() {
    this.center = {x:(CONTEXT_BOUNDS.minX+CONTEXT_BOUNDS.maxX)/2,y:(CONTEXT_BOUNDS.minY+CONTEXT_BOUNDS.maxY)/2};
    const v=this.viewport||{w:1000,h:600};
    const unit=Math.min((v.w-28)/WORLD.w,(v.h-56)/WORLD.h);
    this.zoom=.92*Math.min((v.w-28)/(CONTEXT_BOUNDS.maxX-CONTEXT_BOUNDS.minX),(v.h-90)/(CONTEXT_BOUNDS.maxY-CONTEXT_BOUNDS.minY))/unit;
    if (this.viewport) this.layout(this.viewport.w, this.viewport.h);
  }

  resetView() {
    this.zoom = 1;
    this.center = { x: WORLD.w / 2, y: WORLD.h / 2 };
    if (this.viewport) this.layout(this.viewport.w, this.viewport.h);
  }

  cityPoint(lon, lat) {
    const p = cityCoord(lon, lat);
    return this.toScreen(p.x, p.y);
  }

  _buildCityPaths() {
    const pathFor = (lines, close = false) => {
      const path = new Path2D();
      for (const line of lines) {
        line.forEach(([lon, lat], i) => {
          const { x, y } = cityCoord(lon, lat);
          if (!i) path.moveTo(x, y); else path.lineTo(x, y);
        });
        if (close) path.closePath();
      }
      return path;
    };
    this.cityLandPath = pathFor(polygonsOf(PRIMORYE_GEOMETRY).flat(), true);
    this.cityCoastPath = pathFor(CITY_LAND.flat(),true);
    // Exact bounds of tools/pack-coast.py, not the administrative polygon.
    const nw=cityCoord(130.40,44.40),se=cityCoord(133.56,42.20);
    this.cityCoastBounds={minX:nw.x,minY:nw.y,maxX:se.x,maxY:se.y};
    this.cityCoastOutline=new Path2D();
    for(const ring of CITY_LAND.flat())for(let i=1;i<ring.length;i++){
      const a=ring[i-1],b=ring[i];
      // Clipped polygon edges are not coastlines. Never stroke extract bounds.
      const clipped=(axis,value)=>Math.abs(a[axis]-value)<.000002&&Math.abs(b[axis]-value)<.000002;
      if(clipped(0,130.40)||clipped(0,133.56)||clipped(1,42.20)||clipped(1,44.40))continue;
      const p=cityCoord(...a),q=cityCoord(...b);
      this.cityCoastOutline.moveTo(p.x,p.y);this.cityCoastOutline.lineTo(q.x,q.y);
    }

    this.contextPaths=REGION_CONTEXT.filter(r=>r.id!=='Primorsky Krai').map(r=>({...r,path:pathFor(polygonsOf(r.geometry).flat(),true)}));
    this.cityRoadPath = pathFor([...CITY_ROADS, ...(this.extraStreets || [])]);
    this.regionRoadPath = pathFor([...REGION_ROADS,...(this.extraRegionRoads||[])]);
  }

  drawCity(ctx, w, h, state) {
    const { x, y, s } = this.box;
    const detail = state.overlay === 'terrain';
    // Keep the terrain and street geometry independent of the changing RF
    // overlay. The SDR animation draws frames even when the map is stationary.
    const key = `${ctx.canvas.width}:${ctx.canvas.height}:${x}:${y}:${s}:${detail}`;
    if (key !== this.cityBaseKey) {
      if (!this.relief) this.relief = new ReliefLayer(this.terrain);
      if (!this.cityBase) this.cityBase = document.createElement('canvas');
      this.cityBase.width = ctx.canvas.width; this.cityBase.height = ctx.canvas.height;
      const bg = this.cityBase.getContext('2d');
      bg.scale(this.cityBase.width / w, this.cityBase.height / h);
      bg.fillStyle = '#101c27'; bg.fillRect(0, 0, w, h);
      bg.translate(x, y); bg.scale(s, s);
      for(const region of this.contextPaths){
        bg.fillStyle='#343332';bg.fill(region.path,'evenodd');
        bg.save();bg.clip(region.path,'evenodd');this.relief.drawContext(bg,this,detail);bg.restore();
        bg.strokeStyle='#817363';bg.lineWidth=1/s;bg.setLineDash([5/s,4/s]);bg.stroke(region.path);
      }
      bg.setLineDash([]);
      bg.fillStyle='#424943';bg.fill(this.cityLandPath,'evenodd');
      bg.save(); bg.clip(this.cityLandPath, 'evenodd');
      this.relief.drawContext(bg,this,detail,true);
      this.relief.drawRegional(bg,this,detail,true);
      this.relief.draw(bg, this, detail);
      bg.restore();
      bg.strokeStyle = '#718688'; bg.lineWidth = 1 / s; bg.stroke(this.cityLandPath);
      // Replace the coarse political shoreline inside the OSM extract. Clearing
      // first is essential: merely painting detailed land cannot reopen bays.
      drawDetailedCoast(bg,this,detail);
      // Administrative borders belong above all terrain/coast replacement.
      bg.strokeStyle='#a39179';bg.lineWidth=1/s;bg.setLineDash([5/s,4/s]);
      for(const region of this.contextPaths)bg.stroke(region.path);
      bg.setLineDash([]);


      bg.strokeStyle = 'rgba(11,18,21,.65)'; bg.lineWidth = 2.8 / s; bg.stroke(this.regionRoadPath);
      bg.strokeStyle = 'rgba(213,220,217,.72)'; bg.lineWidth = 1.1 / s; bg.stroke(this.regionRoadPath);
      if (this.zoom >= 0.06) {
        bg.strokeStyle = detail ? 'rgba(198,211,208,.32)' : 'rgba(198,211,208,.5)';
        bg.lineWidth = (this.zoom < 0.4 ? 0.7 : 1.1) / s; bg.stroke(this.cityRoadPath);
      }
      this.cityBaseKey = key;
    }
    ctx.drawImage(this.cityBase, 0, 0, w, h);
    if (state.evalRes?.stations.length) this._drawCityHeat(ctx, state.mapEval||state.evalRes, state.overlay);
    ctx.save();
    const regionLabels=[['КИТАЙ',130.2,45.6],['КНДР',130.1,42.05],['ХАБАРОВСКИЙ КРАЙ',136,48.7],['САХАЛИН',142.45,47],['ПРИМОРСКИЙ КРАЙ',135.9,46.1]];
    if(this.zoom<.12)for(const [name,lon,lat] of regionLabels){
      const p=this.cityPoint(lon,lat);ctx.font='bold 12px sans-serif';ctx.textAlign='center';
      ctx.strokeStyle='#282828';ctx.lineWidth=3;ctx.fillStyle='#bdae93';
      ctx.strokeText(name,p.x,p.y);ctx.fillText(name,p.x,p.y);
    }
    const labels = [
      ['УССУРИЙСК', 131.951, 43.797], ['НАХОДКА', 132.893, 42.823], ['ХАСАН', 130.638, 42.431],
      ['ВЛАДИВОСТОК', 131.885, 43.115], ['ПЕРВАЯ РЕЧКА', 131.91, 43.13],
      ['ВТОРАЯ РЕЧКА', 131.94, 43.16], ['СЕДАНКА', 131.99, 43.235],
      ['САДГОРОД', 132.035, 43.265], ['ЧУРКИН', 131.935, 43.10],
      ['о. РУССКИЙ', 131.86, 42.99], ['АМУРСКИЙ ЗАЛИВ', 131.78, 43.15],
      ['УССУРИЙСКИЙ ЗАЛИВ', 132.13, 43.12],
      ['ЗОЛОТОЙ РОГ', 131.915, 43.108], ['ДИОМИД', 131.926, 43.086],
      ['ПАТРОКЛ', 131.975, 43.073], ['ЭГЕРШЕЛЬД', 131.852, 43.094],
      ['о. ЕЛЕНЫ', 131.848, 43.056], ['о. ПОПОВА', 131.727, 42.965],
      ['о. РЕЙНЕКЕ', 131.727, 42.916], ['о. ШКОТА', 131.869, 42.808],
      ['БОСФОР ВОСТОЧНЫЙ', 131.887, 43.062], ['БУХТА АЯКС', 131.889, 43.026],
      ['АРТЁМ', 132.189, 43.355], ['БОЛЬШОЙ КАМЕНЬ', 132.354, 43.112],
      ['ФОКИНО', 132.41, 42.973], ['СЛАВЯНКА', 131.385, 42.862],
      ['ТРУДОВОЕ', 132.083, 43.303], ['ТАВРИЧАНКА', 131.865, 43.326],
      ['ДАЛЬНЕРЕЧЕНСК',133.737,45.931],['ЛЕСОЗАВОДСК',133.418,45.478],
      ['ДАЛЬНЕГОРСК',135.616,44.557],['ТЕРНЕЙ',136.609,45.05],
      ['ПЛАСТУН',136.293,44.76],['ЛУЧЕГОРСК',134.727,46.476],['СВЕТЛАЯ',138.326,46.543],
      ['КАВАЛЕРОВО',135.056,44.274],['АРСЕНЬЕВ',133.269,44.162],

    ];
    const occupied = state.stations.map(bs => this.toScreen(bs.x, bs.y));
    const selected = state.stations.find(s => s.id === state.selectedBsId);
    if (selected) occupied.push(...this.sectorHandles(selected));
    if (state.measurePoint) occupied.push(this.toScreen(state.measurePoint.x, state.measurePoint.y));
    ctx.textAlign = 'center'; ctx.lineJoin = 'round';
    for (let i = 0; i < labels.length; i++) {
      if (this.zoom < 0.06 && i >= 4 && !['ДАЛЬНЕРЕЧЕНСК','ЛЕСОЗАВОДСК','ДАЛЬНЕГОРСК','ТЕРНЕЙ','ЛУЧЕГОРСК','СВЕТЛАЯ'].includes(labels[i][0])) continue;
      const [label, lon, lat] = labels[i];
      const p = this.cityPoint(lon, lat);
      if (p.x < -100 || p.x > w + 100 || p.y < -20 || p.y > h + 20) continue;
      if (i >= 4 && occupied.some(q => Math.abs(q.x - p.x) < 100 && Math.abs(q.y - p.y) < 26)) continue;
      ctx.font = i < 4 ? 'bold 11px sans-serif' : '11px sans-serif';
      ctx.lineWidth = 3; ctx.strokeStyle = '#162024'; ctx.fillStyle = '#e5eeeb';
      const shift = [0, 24, -24, 48, -48, 68].find(dy => !occupied.some(q => Math.abs(q.x - p.x) < 62 && Math.abs(q.y - p.y - dy) < 19));
      const ly = p.y + (shift ?? 24);
      ctx.strokeText(label, p.x, ly); ctx.fillText(label, p.x, ly);
      occupied.push({ x: p.x, y: ly });
    }
    if (detail) this.relief.drawPeaks(ctx, this, occupied);
    ctx.restore();
  }

  _coverageCellVisible(index,x,y,context=false){
    if(this.showWaterCoverage!==false)return true;
    const key=context?'contextWaterMask':'cityWaterMask';
    this[key]??=new Map();
    if(!this[key].has(index))this[key].set(index,!this.terrain.isWater(x,y));
    return this[key].get(index);
  }

  _drawCityHeat(ctx, ev, overlay) {
    if (!this.cityHeat) {
      this.cityHeat = document.createElement('canvas');
      this.cityHeat.width = CITY_NX; this.cityHeat.height = CITY_NY;
    }
    if (this.cityHeatKey !== `${ev.revision??ev.stamp}:${overlay}:${this.showWaterCoverage!==false}`) {
      this.cityHeatKey = `${ev.revision??ev.stamp}:${overlay}:${this.showWaterCoverage!==false}`;
      const hc = this.cityHeat.getContext('2d'), img = hc.createImageData(CITY_NX, CITY_NY);
      for (const i of ev.indices) {
        if(!this._coverageCellVisible(i,CITY_BOUNDS.minX+(i%CITY_NX+.5)*CITY_STEP,CITY_BOUNDS.minY+(Math.floor(i/CITY_NX)+.5)*CITY_STEP))continue;
        const col = regionalHeatColor(ev.grid[i], overlay);
        if (col) img.data.set(col, i * 4);
      }
      hc.putImageData(img, 0, 0);
    }
    ctx.save();
    ctx.translate(this.box.x, this.box.y); ctx.scale(this.box.s, this.box.s);
    ctx.imageSmoothingEnabled = true;
    if(ev.contextGrid){
      if(!this.contextHeat)this.contextHeat=document.createElement('canvas');
      if(this.contextHeatKey!==`${ev.revision??ev.stamp}:${overlay}:${this.showWaterCoverage!==false}`){
        this.contextHeatKey=`${ev.revision??ev.stamp}:${overlay}:${this.showWaterCoverage!==false}`;
        this.contextHeat.width=CONTEXT_RF.nx;this.contextHeat.height=CONTEXT_RF.ny;
        const cc=this.contextHeat.getContext('2d'),im=cc.createImageData(CONTEXT_RF.nx,CONTEXT_RF.ny);
        for(const idx of ev.contextIndices){if(!this._coverageCellVisible(idx,CONTEXT_RF.minX+(idx%CONTEXT_RF.nx+.5)*CONTEXT_RF.step,CONTEXT_RF.minY+(Math.floor(idx/CONTEXT_RF.nx)+.5)*CONTEXT_RF.step,true))continue;const col=regionalHeatColor(ev.contextGrid[idx],overlay);if(col)im.data.set(col,idx*4);}
        cc.putImageData(im,0,0);
      }
      ctx.drawImage(this.contextHeat,CONTEXT_RF.minX,CONTEXT_RF.minY,CONTEXT_RF.nx*CONTEXT_RF.step,CONTEXT_RF.ny*CONTEXT_RF.step);
    }
    ctx.drawImage(this.cityHeat, CITY_BOUNDS.minX, CITY_BOUNDS.minY, CITY_NX * CITY_STEP, CITY_NY * CITY_STEP);
    ctx.restore();
  }

  toScreen(x, y) { return { x: this.box.x + x * this.box.s, y: this.box.y + y * this.box.s }; }
  toWorld(px, py) { return { x: (px - this.box.x) / this.box.s, y: (py - this.box.y) / this.box.s }; }
  freePadPoints(state) {
    const stations = state.evalRes ? state.evalRes.stations : state.stations;
    return PADS.filter(pad => !stations.some(s => Math.hypot(s.x - pad.x, s.y - pad.y) < 0.08)).map(pad => this.toScreen(pad.x, pad.y));
  }

  _updateHeat(evalRes, mode) {
    const key = `${this.showWaterCoverage!==false}|${mode}|${evalRes ? evalRes.stations.map(s => `${s.id}:${s.online}:${s.overloaded}:${s.loadMbps}`).join(',') : 'none'}|${evalRes ? evalRes.stamp : ''}`;
    if (key === this.heatKey) return;
    this.heatKey = key;
    const ctx = this.heat.getContext('2d');
    const img = ctx.createImageData(WORLD.nx, WORLD.ny);
    if (evalRes && evalRes.stations.some(s => s.online)) {
      for (let idx = 0; idx < evalRes.grid.length; idx++) {
        const g = evalRes.grid[idx];
        if (!g) continue;
        if(this.showWaterCoverage===false&&this.terrain.isWater((idx%WORLD.nx+.5)*WORLD.w/WORLD.nx,(Math.floor(idx/WORLD.nx)+.5)*WORLD.h/WORLD.ny))continue;
        let r = 0, gg = 0, b = 0, a = 0;
        const gMin = g.link && g.link.minRsrp != null ? g.link.minRsrp : -108;
        if (mode === 'quality') {
          if (g.rsrp < gMin - 4) { r = 150; gg = 160; b = 170; a = 0; }
          else if (g.sinr >= 12) { r = 150; gg = 208; b = 180; a = 104; }
          else if (g.sinr >= 3) { r = 125; gg = 180; b = 156; a = 90; }
          else if (g.sinr >= -3) { r = 205; gg = 168; b = 95; a = 90; }
          else { r = 217; gg = 130; b = 95; a = 100; }
        } else if (g.status === 'jammed') { r = 217; gg = 130; b = 95; a = 108; }
        else if (g.rsrp >= -92 && g.sinr >= 3) { r = 165; gg = 210; b = 190; a = 96; }
        else if (g.rsrp >= -102 && g.sinr >= -3) { r = 140; gg = 185; b = 165; a = 84; }
        else if (g.rsrp >= gMin && g.sinr >= -3) { r = 205; gg = 168; b = 95; a = 78; }
        else if (g.rsrp >= gMin - 5) { r = 175; gg = 145; b = 85; a = 48; }
        else { r = 140; gg = 150; b = 160; a = 0; }
        a*=clamp((g.rsrp-gMin+5)/8,0,1);
        img.data[idx * 4] = r; img.data[idx * 4 + 1] = gg; img.data[idx * 4 + 2] = b; img.data[idx * 4 + 3] = a;
      }
    }
    ctx.putImageData(img, 0, 0);
  }

  draw(ctx, w, h, state, tSec) {
    const b = this.layout(w, h);
    if (state.city) { this.drawCity(ctx, w, h, state); this.drawPlayableCity(ctx, state); return; }
    ctx.fillStyle = '#0b0e12'; ctx.fillRect(0, 0, w, h);
    // Frame shadow + base
    ctx.save();
    ctx.beginPath(); ctx.rect(b.x, b.y, b.w, b.h); ctx.clip();
    ctx.drawImage(this.base, b.x, b.y, b.w, b.h);

    // Subtle km grid
    ctx.strokeStyle = 'rgba(255,255,255,.045)';
    ctx.lineWidth = 1;
    for (let x = 0; x <= WORLD.w; x += 1) { const p = this.toScreen(x, 0); ctx.beginPath(); ctx.moveTo(p.x, b.y); ctx.lineTo(p.x, b.y + b.h); ctx.stroke(); }
    for (let y = 0; y <= WORLD.h; y += 1) { const p = this.toScreen(0, y); ctx.beginPath(); ctx.moveTo(b.x, p.y); ctx.lineTo(b.x + b.w, p.y); ctx.stroke(); }

    // Static water lines + moored boat: no shimmer or moving traffic in the periphery.
    ctx.strokeStyle = 'rgba(170,190,210,.07)';
    for (let k = 0; k < 6; k++) {
      const yy = 3.86 + k * 0.11;
      ctx.beginPath();
      let pen = false;
      for (let i = 0; i <= 60; i++) {
        const x = i / 60 * WORLD.w;
        const y = yy + Math.sin(x * 5 + k) * 0.010;
        if (y < coastY(x) + 0.06) { pen = false; continue; }
        const p = this.toScreen(x, y);
        if (!pen) { ctx.moveTo(p.x, p.y); pen = true; } else ctx.lineTo(p.x, p.y);
      }
      ctx.stroke();
    }
    const boatX = 3.35, boatY = Math.min(4.35, coastY(boatX) + 0.24);
    const bp = this.toScreen(boatX, boatY);
    ctx.fillStyle = '#aebbc8'; ctx.fillRect(bp.x - 3, bp.y - 1, 7, 2.5);

    // Coverage heatmap
    const evalRes = state.evalRes;
    if (state.overlay !== 'terrain') {
      this._updateHeat(evalRes, state.overlay || 'coverage');
      ctx.save();
      ctx.imageSmoothingEnabled = true;
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 0.52;
      ctx.drawImage(this.heat, b.x, b.y, b.w, b.h);
      ctx.restore();
    }

    // Telephone lines are wired connections, not radio coverage.
    if ((state.retro||state.fullSandbox) && state.telephoneLines) {
      const origin = this.toScreen(CORE.x, CORE.y);
      ctx.save(); ctx.strokeStyle = '#e7bb72'; ctx.lineWidth = 2; ctx.setLineDash([5, 3]);
      for (const id of state.telephoneLines) {
        const c = CLUSTERS.find(item => item.id === id); if (!c) continue;
        const p = this.toScreen(c.x, c.y);
        ctx.beginPath(); ctx.moveTo(origin.x, origin.y); ctx.lineTo(p.x, p.y); ctx.stroke();
      }
      ctx.restore();
    }
    ctx.save(); ctx.fillStyle = 'rgba(225,232,238,.68)'; ctx.font = 'bold 12px sans-serif';
    let label = this.toScreen(5.5, 0.65); ctx.fillText('ВЛАДИВОСТОК · ПЕРВАЯ РЕЧКА', label.x, label.y);
    ctx.font = '10px sans-serif'; label = this.toScreen(5.5, 0.85); ctx.fillText('Схематическая учебная карта', label.x, label.y); ctx.restore();

    // Roads (static)
    for (const line of ROADS) {
      ctx.beginPath();
      line.forEach(([x, y], i) => { const p = this.toScreen(x, y); if (i === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y); });
      ctx.strokeStyle = 'rgba(10,13,17,.82)'; ctx.lineWidth = Math.max(3, b.s * 0.035); ctx.stroke();
      ctx.strokeStyle = '#56616d'; ctx.lineWidth = Math.max(1.3, b.s * 0.018); ctx.stroke();
    }

    // Backhaul links
    const stations = evalRes ? evalRes.stations : state.stations;
    for (const s of stations) {
      if (!s.backhaul) continue;
      const bh = s.backhaul;
      const from = this.toScreen(s.x, s.y);
      const target = bh.targetId === 'core' ? CORE : stations.find(o => o.id === bh.targetId);
      if (!target) continue;
      const to = this.toScreen(target.x, target.y);
      const ok = bh.ok && s.online;
      ctx.save();
      ctx.strokeStyle = ok ? (bh.type === 'rrl' ? 'rgba(215,225,235,.75)' : 'rgba(130,190,165,.8)') : 'rgba(212,118,116,0.748)';
      ctx.lineWidth = bh.type === 'rrl' ? 1.6 : 2.2;
      ctx.setLineDash(bh.type === 'rrl' ? [6, 5] : []);
      ctx.lineDashOffset = 0;
      if (bh.type === 'fiber') {
        // Draw along road spine for visual honesty.
        const pts = s.trainingFiberPath?s.trainingFiberPath.map(p=>[p.x,p.y]):[[target.x, target.y], ...ROADS[0].filter(([rx]) => rx > Math.min(s.x, target.x) && rx < Math.max(s.x, target.x)), [s.x, s.y]];
        if (s.x < target.x) pts.reverse();
        ctx.beginPath(); pts.forEach(([x, y], i) => { const p = this.toScreen(x, y); if (i === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y); }); ctx.stroke();
      } else {
        ctx.beginPath(); ctx.moveTo(from.x, from.y); ctx.lineTo(to.x, to.y); ctx.stroke();
        // Fresnel corridor hint when selected or RRL incident active
        if ((state.selectedBsId === s.id || state.highlightRrl) && bh.type === 'rrl') {
          ctx.strokeStyle = ok ? 'rgba(220,190,120,.20)' : 'rgba(212,118,116,0.37)';
          ctx.setLineDash([2, 4]);
          ctx.lineWidth = Math.max(9, b.s * 0.09);
          ctx.beginPath(); ctx.moveTo(from.x, from.y); ctx.lineTo(to.x, to.y); ctx.stroke();
        }
      }
      ctx.restore();
      if(state.missionId==='m2'&&state.selectedBsId===s.id&&!s.trainingFiberPath){drawPill(ctx,(from.x+to.x)/2,(from.y+to.y)/2-12,`${bh.type==='rrl'?'РРЛ':'Оптика'} · автотранспорт`,'#bdae93');}
      if (!ok) {
        const mx = (from.x + to.x) / 2, my = (from.y + to.y) / 2;
        drawBadge(ctx, mx, my, bh.craneBlock ? '↟' : '✕', '#d9825f', tSec);
      }
    }

    // Sector fan: full outline for the selected station; other stations stay quiet to reduce clutter.
    for (const s of stations) {
      if (!s.online) continue;
      const p = this.toScreen(s.x, s.y);
      const fmt = formatFor(s);
      const sel = state.selectedBsId === s.id;
      if (!sel && !state.showSectors) continue;
      for (let k = 0; k < 3; k++) {
        const az = s.azimuth + k * 120;
        const a0 = rad(az - 42), a1 = rad(az + 42);
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        for (let q = 0; q <= 14; q++) {
          const a = lerp(a0, a1, q / 14);
          ctx.lineTo(p.x + Math.sin(a) * fmt.fanKm * b.s, p.y - Math.cos(a) * fmt.fanKm * b.s);
        }
        ctx.closePath();
        if (sel) {
          ctx.fillStyle = fmt.archive ? 'rgba(200,167,106,.07)' : 'rgba(225,233,240,.06)';
          ctx.fill();
          ctx.strokeStyle = fmt.archive ? 'rgba(200,167,106,.5)' : 'rgba(220,230,240,.34)';
        } else {
          ctx.strokeStyle = 'rgba(200,210,220,.10)';
        }
        ctx.lineWidth = 1; ctx.stroke();
      }
    }

    // Measurement line + terrain blocker marker
    if (state.measurePoint && state.selectedBsId) {
      const s = stations.find(o => o.id === state.selectedBsId);
      if (s) {
        const a = this.toScreen(s.x, s.y), m = this.toScreen(state.measurePoint.x, state.measurePoint.y);
        ctx.save(); ctx.setLineDash([3, 4]); ctx.strokeStyle = '#d8b56e'; ctx.lineWidth = 1.4;
        ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(m.x, m.y); ctx.stroke(); ctx.restore();
        ctx.strokeStyle = '#d8b56e'; ctx.beginPath(); ctx.arc(m.x, m.y, 6, 0, Math.PI * 2); ctx.stroke();
      }
    }

    // Houses (small 2.5D blocks)
    for (const hs of HOUSES) {
      const p = this.toScreen(hs.x, hs.y);
      const ww = Math.max(3, hs.w * b.s), hh = Math.max(2.5, hs.h * b.s);
      ctx.fillStyle = hs.mat === 'dacha' ? '#3a424a' : (hs.mat === 'urban' ? '#4b5662' : '#434c56');
      ctx.fillRect(p.x - ww / 2, p.y - hh / 2 - 2, ww, hh);
      ctx.fillStyle = '#232a32'; ctx.fillRect(p.x - ww / 2, p.y + hh / 2 - 2, ww, 2);
    }

    // Key buildings
    for (const bd of BUILDINGS) {
      if (bd.id === 'core_b') continue;
      const p = this.toScreen(bd.x, bd.y);
      const ww = Math.max(6, bd.w * b.s), hh = Math.max(5, bd.h * b.s);
      const lift = clamp(bd.height * b.s * 0.0045, 3, 16);
      ctx.fillStyle = 'rgba(6,8,11,.5)';
      ctx.fillRect(p.x + 3, p.y + 3, ww, hh);
      const glass = bd.mat === 'glass';
      const col = glass ? '#3f4c59' : (bd.mat === 'school' ? '#525c67' : (bd.mat === 'fap' ? '#4c5660' : '#454f59'));
      ctx.fillStyle = col; ctx.fillRect(p.x, p.y - lift, ww, hh);
      ctx.fillStyle = glass ? '#5c6b7a' : '#68737f';
      ctx.beginPath(); ctx.moveTo(p.x, p.y - lift); ctx.lineTo(p.x + 4, p.y - lift - 3); ctx.lineTo(p.x + ww + 4, p.y - lift - 3); ctx.lineTo(p.x + ww, p.y - lift); ctx.fill();
      ctx.fillStyle = glass ? '#2c3641' : '#303842';
      ctx.beginPath(); ctx.moveTo(p.x + ww, p.y - lift); ctx.lineTo(p.x + ww + 4, p.y - lift - 3); ctx.lineTo(p.x + ww + 4, p.y + hh - 3); ctx.lineTo(p.x + ww, p.y + hh); ctx.fill();
      if (glass) {
        ctx.strokeStyle = 'rgba(215,228,240,.32)'; ctx.lineWidth = 1;
        for (let q = 3; q < ww; q += 4) { ctx.beginPath(); ctx.moveTo(p.x + q, p.y - lift); ctx.lineTo(p.x + q, p.y + hh); ctx.stroke(); }
      }
    }

    // Incident props: rogue repeater, crane, fiber cut
    const env = state.env || {};
    if (env.repeater && env.repeater.active) {
      const rp = env.repeater;
      const p = this.toScreen(rp.x, rp.y);
      ctx.save(); ctx.setLineDash([3, 3]);
      ctx.beginPath(); ctx.arc(p.x, p.y, 16, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(216,181,110,.7)'; ctx.lineWidth = 1.3; ctx.stroke(); ctx.restore();
      drawBadge(ctx, p.x, p.y - 10, env.repeater.found ? '⌖!' : '?', '#d8b56e', tSec);
      if (state.missionId === 'sandbox') drawPill(ctx, p.x, p.y + 16, `REP · ${rp.freqMHz || 1800}`, '#d8b56e');
    }
    if (env.crane && env.crane.active) {
      const c = env.crane;
      const p = this.toScreen(c.x, c.y);
      drawCrane(ctx, p.x, p.y, b.s, c.boomUp ? 1 : 0.25, tSec, state.highlightRrl);
    }
    if (env.fiberCut && env.fiberCut.active) {
      const pos = pointAlong(ROADS[0], clamp(env.fiberCut.km / roadTotal(ROADS[0]), 0, 1));
      const p = this.toScreen(pos.x, pos.y);
      drawBadge(ctx, p.x, p.y - 8, '✕', '#d9825f', tSec);
    }

    // Core node
    const cp = this.toScreen(CORE.x, CORE.y);
    drawNode(ctx, cp.x, cp.y, '#c9d3dd', 'core');

    // Candidate pads
    if (state.allowPlace) {
      for (const pad of PADS) {
        if (stations.some(s => Math.hypot(s.x - pad.x, s.y - pad.y) < 0.08)) continue;
        const p = this.toScreen(pad.x, pad.y);
        const hM = Math.round(this.terrain.height(pad.x, pad.y));
        const isHint = state.hintPads && state.hintPads.includes(pad.id);
        ctx.beginPath(); ctx.arc(p.x, p.y, isHint ? 15 : 13, 0, Math.PI * 2);
        ctx.fillStyle = isHint ? 'rgba(216,181,110,.18)' : 'rgba(18,23,29,.88)';
        ctx.fill();
        ctx.setLineDash([3, 3]);
        ctx.strokeStyle = isHint ? '#d8b56e' : (this.hover && this.hover.id === pad.id ? '#ffffff' : '#8d9aa8');
        ctx.lineWidth = 1.4; ctx.stroke(); ctx.setLineDash([]);
        ctx.fillStyle = '#f2f5f8'; ctx.font = 'bold 15px sans-serif'; ctx.textAlign = 'center';
        ctx.fillText('+', p.x, p.y + 5);
        if (b.s > 85 || isHint) {
          drawPill(ctx, p.x, p.y + 18, `+ ${pad.name} · ${hM} м`, isHint ? '#e3c383' : '#dbe3ec');
        }
      }
    }

    // Stations on top
    for (const s of stations) {
      const p = this.toScreen(s.x, s.y);
      const sel = state.selectedBsId === s.id;
      const fmt = formatFor(s);
      const voiceLoad = fmt.voiceOnly;
      const col = !s.online ? '#d9825f' : (fmt.archive ? '#c8a76a' : (s.overloaded && !voiceLoad ? '#d8b56e' : '#e2e8ef'));
      if (sel) {
        ctx.beginPath(); ctx.arc(p.x, p.y, 14, 0, Math.PI * 2);
        ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 1.5; ctx.stroke();
      }
      drawMastIcon(ctx, p.x, p.y, col, s.online);
      const sub = !s.online ? 'нет канала' : (s.overloaded && !voiceLoad ? 'перегруз' : `${fmt.short} · ${s.mastH}м`);
      drawPill(ctx, p.x, p.y - 22, `${s.name || s.id.toUpperCase()} · ${sub}`, col);
      if (s.online && s.capMbps && !voiceLoad) {
        const ratio = clamp(s.loadMbps / s.capMbps, 0, 1.15);
        ctx.fillStyle = '#12171d'; ctx.fillRect(p.x - 13, p.y + 8, 26, 4);
        ctx.fillStyle = ratio > 1 ? '#d9825f' : (ratio > 0.85 ? '#d8b56e' : '#7fb69e');
        ctx.fillRect(p.x - 13, p.y + 8, clamp(ratio, 0, 1) * 26, 4);
      }
    }

    // Cluster labels with signal bars
    const clusters = evalRes ? evalRes.clusters : CLUSTERS.map(c => ({ ...c, ok: false, onlineRatio: 0, meanRsrp: -140, reason: 'Пока нет сигнала' }));
    for (const cl of clusters) {
      const off = clusterLabelOffset(cl.id);
      const p = this.toScreen(cl.x + off.x, cl.y + off.y);
      const sel = state.selectedClusterId === cl.id;
      drawCluster(ctx, p.x, p.y, cl, sel, b.s, tSec);
    }

    if(state.infrastructure||state.infraDraft)this.drawInfrastructure(ctx,state);

    // Weather as a quiet static veil + small tag (no flying particles over the whole map).
    if (state.env && state.env.weather && !['clear','fog'].includes(state.env.weather)) {
      const snow = ['wetsnow','snow','blizzard'].includes(state.env.weather);
      const fog = ctx.createLinearGradient(0, b.y, 0, b.y + b.h);
      fog.addColorStop(0, snow ? 'rgba(205,218,230,.05)' : 'rgba(170,190,205,.03)');
      fog.addColorStop(1, snow ? 'rgba(205,218,230,.12)' : 'rgba(170,190,205,.08)');
      ctx.fillStyle = fog; ctx.fillRect(b.x, b.y, b.w, b.h);
      const wy = state.mapTool === 'repeater' ? b.y + b.h - 38 : b.y + b.h - 18;
      drawPill(ctx, b.x + b.w - 64, wy, WEATHER_NAMES[state.env.weather] || state.env.weather, '#d8e1ea');
    }
    if (state.missionId === 'sandbox' && state.mapTool === 'repeater') {
      drawPill(ctx, b.x + b.w * 0.5, b.y + b.h - 16, 'Репитер: клик по суше — перенести · Esc — назад', '#e8d3a3');
    }

    ctx.restore();
    ctx.strokeStyle = '#2d3640'; ctx.lineWidth = 1;
    ctx.strokeRect(b.x + 0.5, b.y + 0.5, b.w - 1, b.h - 1);

    // Scale bar & compass
    const kmPx = b.s;
    const sx = b.x + 10, sy = b.y + b.h - 12;
    ctx.fillStyle = 'rgba(11,14,18,.85)'; ctx.fillRect(sx - 5, sy - 12, kmPx + 34, 18);
    ctx.strokeStyle = '#aab6c2'; ctx.beginPath(); ctx.moveTo(sx, sy - 6); ctx.lineTo(sx, sy); ctx.lineTo(sx + kmPx, sy); ctx.lineTo(sx + kmPx, sy - 6); ctx.stroke();
    ctx.fillStyle = '#d7dfe8'; ctx.font = '10.5px "JetBrains Mono", monospace'; ctx.textAlign = 'left';
    ctx.fillText('1 км', sx + kmPx + 5, sy);
    const nx = b.x + b.w - 20, ny = b.y + 20;
    ctx.fillStyle = '#d7dfe8'; ctx.textAlign = 'center'; ctx.fillText('С', nx, ny - 8);
    ctx.beginPath(); ctx.moveTo(nx, ny - 5); ctx.lineTo(nx - 4, ny + 5); ctx.lineTo(nx + 4, ny + 5); ctx.fill();
    ctx.textAlign = 'left';
  }

  // These are orientation handles, not a claimed cell boundary. Keep them
  // large enough for touch even at the overview scale.
  sectorHandles(bs) {
    if (formatFor(bs).omni) return [];
    const p = this.toScreen(bs.x, bs.y);
    const radius = clamp(this.box.s, 44, 105);
    return (formatFor(bs).broadcast?[0]:[0, 1, 2]).map(i => {
      const az = wrap360((bs.azimuth || 0) + i * 120), v = dirVec(az);
      return { x: p.x + v.x * radius, y: p.y + v.y * radius, radius, az, i };
    });
  }

  _drawCitySectors(ctx, bs) {
    const p = this.toScreen(bs.x, bs.y);
    ctx.save();
    for (const knob of this.sectorHandles(bs)) {
      const { x, y, az, radius, i } = knob;
      const color = i ? '#dfe8eb' : '#f4cc85';
      ctx.beginPath(); ctx.moveTo(p.x, p.y);
      ctx.arc(p.x, p.y, radius, rad(az - 90 - 32.5), rad(az - 90 + 32.5)); ctx.closePath();
      ctx.fillStyle = i ? 'rgba(218,231,238,.09)' : 'rgba(248,200,117,.16)'; ctx.fill();
      ctx.strokeStyle = i ? 'rgba(228,238,240,.46)' : 'rgba(244,204,133,.72)'; ctx.lineWidth = 1; ctx.stroke();
      ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(x, y); ctx.strokeStyle = color; ctx.stroke();
      ctx.beginPath(); ctx.arc(x, y, 10, 0, Math.PI * 2); ctx.fillStyle = '#10161a'; ctx.fill();
      ctx.lineWidth = 1.5; ctx.stroke();
      ctx.font = 'bold 11px sans-serif'; ctx.textAlign = 'center'; ctx.fillStyle = color;
      ctx.fillText('ABC'[i], x, y + 4);
    }
    ctx.restore();
  }

  drawInfrastructure(ctx,state) {
    const {w,h}=this.viewport;
    const infrastructure=state.infrastructure;
    if(infrastructure) {
      const all=fiberNodes(state);
      for(const l of [...infrastructure.links,...(state.infraDraft?[state.infraDraft]:[])]) {
        const a=all.find(n=>n.id===l.from),b=all.find(n=>n.id===l.to);
        const pts=l.type==='fiber'?l.points:a&&b?[a,b]:[];
        const status=state.infrastructureStatus?.links.find(x=>x.id===l.id)?.status;
        const draft=l===state.infraDraft;
        ctx.save();
        if(l.type==='fiber'){
          this.fiberGeometry??=new WeakMap();
          let geometry=this.fiberGeometry.get(pts);
          if(!geometry||geometry.n!==pts.length||geometry.last!==pts.at(-1)){
            geometry={n:pts.length,last:pts.at(-1),...fiberRouteStats(pts,state.city?null:this.terrain)};this.fiberGeometry.set(pts,geometry);
          }
          ctx.lineWidth=draft?3:3.2;ctx.setLineDash(draft?[7,4]:[]);
          for(const section of geometry.sections){
            const u=this.toScreen(section.a.x,section.a.y),v=this.toScreen(section.b.x,section.b.y);
            ctx.strokeStyle=status&&!status.ok?'#fb4934':section.water?'#71d6ee':'#edc77d';
            ctx.beginPath();ctx.moveTo(u.x,u.y);ctx.lineTo(v.x,v.y);ctx.stroke();
          }
          ctx.setLineDash([]);
          for(const point of pts){const p=this.toScreen(point.x,point.y);ctx.fillStyle='#edc77d';ctx.strokeStyle='#282828';ctx.lineWidth=1.5;ctx.beginPath();ctx.arc(p.x,p.y,draft?4:3,0,Math.PI*2);ctx.fill();ctx.stroke();}
          const last=pts.at(-1);
          if(last){const p=this.toScreen(last.x,last.y);drawPill(ctx,p.x,p.y-18,`${draft?'Проект оптики':'Оптика'} · ${geometry.km.toFixed(2)} км${geometry.waterKm>.01?` · вода ${geometry.waterKm.toFixed(2)} км`:''}`,'#edc77d');}
          if(draft&&last&&b){
            const hover=this.hover;
            const cursor=hover&&Number.isFinite(hover.wx)?{x:hover.wx,y:hover.wy}:null;
            const start=this.toScreen(last.x,last.y),end=this.toScreen(b.x,b.y),preview=cursor?this.toScreen(cursor.x,cursor.y):end;
            ctx.strokeStyle='#fabd2f';ctx.lineWidth=2;ctx.setLineDash([5,4]);
            ctx.beginPath();ctx.moveTo(start.x,start.y);ctx.lineTo(preview.x,preview.y);ctx.stroke();
            if(cursor){ctx.strokeStyle='rgba(237,199,125,.5)';ctx.beginPath();ctx.moveTo(preview.x,preview.y);ctx.lineTo(end.x,end.y);ctx.stroke();}
            ctx.setLineDash([]);ctx.strokeStyle='#fabd2f';ctx.lineWidth=2;
            ctx.beginPath();ctx.arc(end.x,end.y,11,0,Math.PI*2);ctx.stroke();
            drawPill(ctx,end.x,end.y-24,`✓ ${b.name||b.id} · завершить`,'#fabd2f');
            const total=geometry.km+(cursor?Math.hypot(cursor.x-last.x,cursor.y-last.y)+Math.hypot(b.x-cursor.x,b.y-cursor.y):Math.hypot(b.x-last.x,b.y-last.y));
            drawPill(ctx,preview.x,preview.y+22,`До узла · всего ≈ ${total.toFixed(2)} км`,'#fabd2f');
          }
        }else{
          ctx.beginPath();pts.forEach((pt,j)=>{const p=this.toScreen(pt.x,pt.y);if(j)ctx.lineTo(p.x,p.y);else ctx.moveTo(p.x,p.y);});
          ctx.strokeStyle=status?.ok?'#77cef0':'#e78f85';ctx.lineWidth=2;ctx.setLineDash([7,4]);ctx.stroke();
        }
        ctx.restore();
      }
      for(const t of [...infrastructure.houses,...((state.retro||state.fullSandbox)?infrastructure.terminals:[])]) {
        const p=this.toScreen(t.x,t.y);if(p.x<0||p.x>w||p.y<0||p.y>h)continue;
        ctx.fillStyle=t.model?'#f3cf82':'#bda0e2';ctx.fillRect(p.x-4,p.y-4,8,8);
        if(this.zoom>=1.5){ctx.font='10px sans-serif';ctx.fillText(t.model?`${terminalModel(t.model)?.name||t.model} · ${CONNECTIONS[t.connection]||t.connection}`:t.name,p.x+7,p.y+3);}
      }
      const core=this.toScreen(all[0].x,all[0].y);
      if(infrastructure.links.length||state.infraDraft){ctx.fillStyle='#b4e3cf';ctx.fillRect(core.x-6,core.y-6,12,12);}
    }
  }

  drawPlayableCity(ctx, state) {
    const networkStations=state.stations;
    if(state.mapBand && state.mapBand!=='all')state={...state,stations:state.stations.filter(s=>String(formatFor(s).freqMHz)===String(state.mapBand))};
    const { w, h } = this.viewport;
    ctx.save();
    if (state.retro||state.fullSandbox) {
      this.phoneGeometry ??= new WeakMap();
      for (const r of [...(state.telephoneRoutes || []), ...(state.phoneDraft ? [{points:state.phoneDraft,draft:true}] : [])]) {
        let cached = this.phoneGeometry.get(r.points);
        if (!cached || cached.n !== r.points.length || cached.last !== r.points.at(-1)) { cached = {n:r.points.length, last:r.points.at(-1), ...routeStats(r.points)}; this.phoneGeometry.set(r.points,cached); }
        ctx.save(); ctx.lineWidth = r.draft ? 2 : 2.8;
        ctx.setLineDash(r.draft ? [6,4] : []);
        for (const s of cached.sections) {
          const a=this.toScreen(s.a.x,s.a.y), b=this.toScreen(s.b.x,s.b.y);
          ctx.strokeStyle=s.water?'#71d6ee':'#edc77d'; ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);ctx.stroke();
        }
        ctx.setLineDash([]);
        for (const pt of r.points) {const p=this.toScreen(pt.x,pt.y);ctx.fillStyle=r.draft?'#ffffff':'#edc77d';ctx.beginPath();ctx.arc(p.x,p.y,3.5,0,Math.PI*2);ctx.fill();}
        if(r.points.length) {const p=this.toScreen(r.points.at(-1).x,r.points.at(-1).y); drawPill(ctx,p.x,p.y-16,`${r.draft?'Проект':'☎'} ${cached.km.toFixed(1)} км`, '#edc77d');}
        ctx.restore();
      }
    }
    this.drawInfrastructure(ctx,state);
    const selected = state.stations.find(s => s.id === state.selectedBsId);
    if (selected && formatFor(selected).omni && !formatFor(selected).broadcast) {
      const p=this.toScreen(selected.x,selected.y);ctx.save();ctx.strokeStyle='#8fd0b7';ctx.lineWidth=1.5;
      ctx.beginPath();ctx.arc(p.x,p.y,Math.max(8,Math.min(120,formatFor(selected).coverageRadius*this.box.s)),0,Math.PI*2);ctx.stroke();ctx.restore();
    } else if (selected && !formatFor(selected).omni) this._drawCitySectors(ctx, selected);
    if (state.measurePoint) {
      const p = this.toScreen(state.measurePoint.x, state.measurePoint.y);
      const link = state.cityMeasurement?.links.find(l => l.bsId === selected?.id);
      const color = link && !link.los ? '#f59c76' : '#f4cc85';
      ctx.strokeStyle = color; ctx.lineWidth = 1.7;
      if (link) {
        const a = this.toScreen(selected.x, selected.y);
        ctx.setLineDash([4, 4]); ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(p.x, p.y); ctx.stroke(); ctx.setLineDash([]);
        const prof = this.terrain.profile(selected, state.measurePoint.x, state.measurePoint.y);
        ctx.strokeStyle = '#71d6ee'; ctx.lineWidth = 3;
        for (let i=1;i<prof.pts.length;i++) {
          const q=prof.pts[i], prev=prof.pts[i-1]; if(!q.water) continue;
          const u=this.toScreen(prev.x,prev.y),v=this.toScreen(q.x,q.y);
          ctx.beginPath();ctx.moveTo(u.x,u.y);ctx.lineTo(v.x,v.y);ctx.stroke();
        }
        if (!link.los) {
          const t = link.obsKm / link.dKm;
          drawBadge(ctx, lerp(a.x, p.x, t), lerp(a.y, p.y, t), '▲', color);
        }
      }
      ctx.beginPath(); ctx.arc(p.x, p.y, 7, 0, Math.PI * 2); ctx.stroke();
      if (link && link.dKm * this.box.s > 24 && p.x >= 0 && p.x <= w) {
        drawPill(ctx, clamp(p.x, 38, w - 38), p.y - 21, `${link.rsrp.toFixed(0)} dBm`, color);
      }
    }
    // At overview scale several sites can be only a pixel apart.
    const sites = selected ? [...state.stations.filter(s => s !== selected), selected] : state.stations;
    for (const bs of sites) {
      const p = this.toScreen(bs.x, bs.y), active = bs === selected;
      const color = active ? '#f4cc85' : '#d4e7df';
      ctx.beginPath(); ctx.arc(p.x, p.y, active ? 13 : 6, 0, Math.PI * 2);
      ctx.fillStyle = active ? '#151d23' : color; ctx.fill();
      ctx.lineWidth = 2; ctx.strokeStyle = active ? color : '#14252b'; ctx.stroke();
      if (active) drawMastIcon(ctx, p.x, p.y, color, true);
      if (this.zoom >= 0.5) {
        ctx.font = '11px sans-serif'; ctx.lineWidth = 3; ctx.strokeStyle = '#142026';
        ctx.strokeText(bs.name, p.x + 15, p.y - 6); ctx.fillStyle = '#fff'; ctx.fillText(bs.name, p.x + 15, p.y - 6);
      }
    }
    if((state.env.climate?.snowDepthCm||0)>0){ctx.fillStyle=`rgba(218,230,239,${Math.min(.16,state.env.climate.snowDepthCm/300)})`;ctx.fillRect(0,0,w,h);}
    if((state.env.climate?.icingMm||0)>5){ctx.fillStyle='rgba(170,212,234,.035)';ctx.fillRect(0,0,w,h);}
    if(state.env.weather !== 'clear' && state.env.climate) {
      const snow=['snow','wetsnow','blizzard'].includes(state.env.weather);
      ctx.fillStyle=snow?'rgba(210,225,240,.06)':state.env.weather==='fog'?'rgba(205,215,225,.10)':'rgba(130,160,185,.05)';
      ctx.fillRect(0,0,w,h);
    }
    ctx.font='11px sans-serif';
    for(const port of CIVIL_PORTS){const p=this.toScreen(port.x,port.y);if(p.x<0||p.y<0||p.x>w||p.y>h)continue;
      ctx.fillStyle='#8bcbd0';ctx.fillText(`⚓ ${port.name}`,p.x+6,p.y-6);ctx.fillRect(p.x-3,p.y-3,6,6);
    }
    for(const ship of state.env.ships||[]){const p=this.toScreen(ship.x,ship.y);if(p.x<0||p.y<0||p.x>w||p.y>h)continue;
      ctx.save();ctx.translate(p.x,p.y);ctx.rotate(ship.heading);ctx.fillStyle='#a6d8cc';ctx.beginPath();ctx.moveTo(8,0);ctx.lineTo(2,-4);ctx.lineTo(-7,-4);ctx.lineTo(-7,4);ctx.lineTo(2,4);ctx.closePath();ctx.fill();ctx.restore();
      ctx.fillStyle='#a6d8cc';ctx.fillText(`${ship.name} · из ${ship.port}`,p.x+10,p.y+11);
    }
    const event=state.env.climate?.severeEvent;
    if(event){const p=this.toScreen(event.x,event.y),r=event.radiusKm*this.box.s;
      ctx.save();ctx.strokeStyle=event.kind==='typhoon'?'#e9ac68':'#ef7c78';ctx.fillStyle=event.kind==='typhoon'?'rgba(233,172,104,.09)':'rgba(239,124,120,.17)';ctx.lineWidth=2;ctx.setLineDash([7,5]);ctx.beginPath();ctx.arc(p.x,p.y,r,0,Math.PI*2);ctx.fill();ctx.stroke();ctx.setLineDash([]);ctx.font='bold 12px sans-serif';ctx.fillStyle='#ffce99';ctx.fillText(`${event.kind==='typhoon'?'Тайфун':'Смерч'} · ${event.windMs} м/с · учебная зона`,p.x+10,p.y);ctx.restore();
    }
    // Civil aviation overlay. Positions are simulated, never live tracking.
    ctx.font='11px sans-serif';
    for(const airport of AIRPORTS){const p=this.toScreen(airport.x,airport.y);if(p.x<0||p.y<0||p.x>w||p.y>h)continue;
      ctx.fillStyle='#b1ceda';ctx.fillRect(p.x-4,p.y-4,8,8);ctx.fillText(`✈ ${airport.name}${airport.joint?' · совместный':''}`,p.x+8,p.y-7);
    }
    for(const plane of state.env.aircraft||[]){const p=this.toScreen(plane.x,plane.y);if(p.x<0||p.y<0||p.x>w||p.y>h)continue;
      ctx.save();ctx.translate(p.x,p.y);ctx.rotate(Math.atan2(plane.vy,plane.vx));ctx.strokeStyle='#efd298';ctx.lineWidth=2;
      ctx.beginPath();ctx.moveTo(-7,0);ctx.lineTo(8,0);ctx.moveTo(0,-6);ctx.lineTo(3,0);ctx.lineTo(0,6);ctx.stroke();ctx.restore();
      ctx.fillStyle='#efd298';ctx.fillText(`${plane.name} · ${plane.destination} · ${plane.altitudeKm.toFixed(1)} км`,p.x+11,p.y+12);
    }
    this._drawCityScale(ctx, w, h, state);
    ctx.restore();
  }

  _drawCityScale(ctx, w, h, state) {
    const s = this.box.s;
    const km = [50, 20, 10, 5, 2, 1, 0.5, 0.2, 0.1].find(d => d * s <= Math.min(w / 5, 100)) || 0.1;
    const len = km * s, y = h - 30;
    ctx.save();
    ctx.font = '11px sans-serif'; ctx.textAlign = 'left';
    ctx.fillStyle = 'rgba(9,14,18,.86)'; ctx.fillRect(8, y - 18, len + 83, 23);
    ctx.strokeStyle = '#e1e7ec'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(36, y - 7); ctx.lineTo(36, y - 2); ctx.lineTo(36 + len, y - 2); ctx.lineTo(36 + len, y - 7); ctx.stroke();
    ctx.fillStyle = '#e1e7ec'; ctx.fillText('С', 20, y - 6);
    ctx.beginPath(); ctx.moveTo(15, y - 9); ctx.lineTo(12, y - 2); ctx.lineTo(18, y - 2); ctx.fill();
    ctx.fillText(km < 1 ? `${1000 * km} м` : `${km} км`, 42 + len, y - 3);
    const terrain = state.overlay === 'terrain' || !state.stations.length;
    const label = terrain ? (this.relief.interval ? `Горизонтали · SRTM / ETOPO` : 'Рельеф · SRTM / ETOPO') : state.overlay === 'quality' ? 'SINR · дБ' : 'Запас · дБ';
    const width = terrain ? ctx.measureText(label).width + 18 : 174;
    if (w > len + width + 110) {
      const x = w - width - 8;
      ctx.fillStyle = 'rgba(9,14,18,.86)'; ctx.fillRect(x, y - 18, width, 23);
      ctx.fillStyle = '#e1e7ec'; ctx.fillText(label, x + 8, y - 3);
      if (!terrain) {
        const colors = ctx.createLinearGradient(x + 94, 0, x + 139, 0);
        colors.addColorStop(0, '#e68250'); colors.addColorStop(1, '#69d7aa');
        ctx.fillStyle = colors; ctx.fillRect(x + 94, y - 10, 45, 7);
        ctx.fillStyle = '#e1e7ec'; ctx.fillText('−5', x + 73, y - 3);
        ctx.fillText(state.overlay === 'quality' ? '+20' : '+25', x + 144, y - 3);
      }
    }
    ctx.font = '10px sans-serif'; ctx.fillStyle = '#c1ccc8'; ctx.strokeStyle = '#142026'; ctx.lineWidth = 2;
    const credit = w>700?'© OpenStreetMap · ODbL / Natural Earth / SRTM · 100–155 м / ETOPO · 10′':'© OSM · ODbL / Natural Earth / SRTM / ETOPO';
    ctx.strokeText(credit, 10, h - 6, w - 20); ctx.fillText(credit, 10, h - 6, w - 20);
    ctx.restore();
  }

  pick(px, py, state) {
    const w = this.toWorld(px, py);
    if (state.city) {
      const stations = state.stations || [];
      for (const s of stations) {
        const p = this.toScreen(s.x, s.y);
        if (Math.hypot(px - p.x, py - p.y) <= (s.id === state.selectedBsId ? 14 : 10)) {
          return { type: 'station', id: s.id, station: s, wx: w.x, wy: w.y };
        }
      }
      const selected = stations.find(s => s.id === state.selectedBsId);
      if (selected) for (const knob of this.sectorHandles(selected)) {
        if (Math.hypot(px - knob.x, py - knob.y) <= 14) return { type: 'sector', ...knob, station: selected, wx: w.x, wy: w.y };
      }
      return { type: 'ground', wx: w.x, wy: w.y };
    }
    if (w.x < 0 || w.y < 0 || w.x > WORLD.w || w.y > WORLD.h) return { type: 'city', wx: w.x, wy: w.y };
    const stations = state.evalRes ? state.evalRes.stations : state.stations;
    const near = (x, y, rKm) => Math.hypot(w.x - x, w.y - y) <= Math.max(rKm, 17 / this.box.s);
    for (const s of stations) if (near(s.x, s.y, 0.09)) return { type: 'station', id: s.id, station: s, wx: w.x, wy: w.y };
    if (state.env && state.env.crane && state.env.crane.active && near(state.env.crane.x, state.env.crane.y, 0.12)) return { type: 'crane', wx: w.x, wy: w.y };
    if (state.env && state.env.repeater && state.env.repeater.active && near(state.env.repeater.x, state.env.repeater.y, 0.12)) return { type: 'repeater', wx: w.x, wy: w.y };
    if (near(CORE.x, CORE.y, 0.1)) return { type: 'core', wx: w.x, wy: w.y };
    if (state.allowPlace) {
      for (const p of PADS) {
        if (stations.some(s => Math.hypot(s.x - p.x, s.y - p.y) < 0.08)) continue;
        if (near(p.x, p.y, 0.1)) return { type: 'pad', id: p.id, pad: p, wx: w.x, wy: w.y };
      }
    }
    const clusters = state.evalRes ? state.evalRes.clusters : CLUSTERS;
    for (const cl of clusters) {
      const off = clusterLabelOffset(cl.id);
      if (near(cl.x + off.x, cl.y + off.y, 0.14) || near(cl.x, cl.y, 0.1)) return { type: 'cluster', id: cl.id, cluster: cl, wx: cl.x, wy: cl.y };
    }
    return { type: 'ground', wx: clamp(w.x, 0.05, WORLD.w - 0.05), wy: clamp(w.y, 0.05, WORLD.h - 0.05) };
  }

  describe(hit, state) {
    const t = this.terrain;
    if (!hit) return null;
    if (hit.type === 'city') return { title: 'За пределами учебного полигона', lines: ['Вернитесь на карту полигона, чтобы установить станцию.'] };
    if (state.city && hit.type === 'sector') return {
      title: `Сектор ${'ABC'[hit.i]} · ${wrap360(hit.az)}°`,
      lines: ['Потяните за букву для поворота веера.', '0° — север · 90° — восток.'],
    };
    if (state.city && hit.type === 'ground') {
      const { wx: x, wy: y } = hit;
      if(!isPrimorye(x,y)){
        const region=contextRegionAt(x,y);
        return {title:region?.name||'За пределами Приморского края',lines:['Строительство БС разрешено только в Приморском крае.','Эта территория доступна для просмотра и замеров.']};
      }
      const geo = cityGeo(x, y);
      const water = t.isWater(x, y);
      const lines = [`${geo.lat.toFixed(4)}° с. ш. · ${geo.lon.toFixed(4)}° в. д.`];
      lines.push(`Рельеф: ${t.elevationSource(x,y)}${t.hasDetailedElevation(x,y)?'':' · обобщённые реальные высоты'}`);
      if (state.stations.length) {
        const r = t.measureAt(state.stations, { x, y }, state.env);
        if (r.link && r.rsrp > -140) {
          const name = state.stations.find(s => s.id === r.link.bsId).name;
          lines.push(`${name} · ${r.rsrp.toFixed(0)} dBm · SINR ${r.sinr.toFixed(0)} дБ`,
            `${r.link.los ? 'Прямая видимость' : 'Радиотень'} · потери ${r.link.diffLoss.toFixed(1)} дБ`);
        } else lines.push('Нет устойчивого сигнала');
      }
      lines.push(state.mapTool === 'measure' ? 'Клик — замерить сигнал' : water ? 'Опору можно поставить только на суше.' : 'Клик — поставить станцию');
      return { title: water ? 'Акватория · 0 м' : !t.hasElevation(x,y)?'Приморский край · нет данных высот':`Высота · ${Math.round(t.height(x, y))} м над уровнем моря`, lines };
    }
    if (state.city && hit.type === 'station') {
      const bs = hit.station;
      return { title: `${bs.name} · ${formatFor(bs).label}`, lines: [
        `Место ${Math.round(t.height(bs.x, bs.y))} м · опора ${bs.mastH} м`,
        `Сектор A · ${bs.azimuth}°`, state.mapTool === 'measure' ? 'Клик — замерить сигнал' : 'Клик — секторы и смета',
      ] };
    }
    if (hit.type === 'station') {
      const s = hit.station;
      const bh = s.backhaul;
      return {
        title: `${s.name || 'Станция'} · ${formatFor(s).gen} ${formatFor(s).freqMHz}${formatFor(s).altFreqMHz ? '/' + formatFor(s).altFreqMHz : ''} МГц`,
        lines: [
          `Опора: ${s.mastH} м · высота места ${Math.round(t.height(s.x, s.y))} м`,
          `Канал: ${bh ? (bh.ok ? (bh.type === 'rrl' ? `радиомост (${bh.rsl.toFixed(0)} dBm)` : 'оптика вдоль дороги') : `⚠ ${bh.reason}`) : '—'}`,
          s.capMbps ? (formatFor(s).voiceOnly ? 'Голосовой формат: звонки и SMS; для интернета нужна 4G/5G' : `Вечерняя нагрузка: ${s.loadMbps} из ${s.capMbps} Мбит/с`) : '',
          'Клик — настройки станции',
        ].filter(Boolean),
      };
    }
    if (hit.type === 'pad') {
      const p = hit.pad;
      return { title: `Площадка: ${p.name}`, lines: [`Высота сопки: ${Math.round(t.height(p.x, p.y))} м`, p.note, `Площадка: ${p.cost} б. + канал до ядра`, 'Клик — поставить станцию'] };
    }
    if (hit.type === 'cluster') {
      const c = hit.cluster;
      const lines = [];
      if (c.meanRsrp != null && c.meanRsrp > -135) lines.push(`Сигнал ~${c.meanRsrp.toFixed(0)} dBm · онлайн ${Math.round((c.onlineRatio || 0) * 100)}%`);
      if (c.reason) lines.push(c.reason);
      if (c.need) lines.push(`Зачем связь: ${c.need}`);
      lines.push('Клик — показать профиль луча');
      return { title: `${c.icon} ${c.name}`, lines };
    }
    if (hit.type === 'core') return { title: 'Опорный узел · ядро сети', lines: ['Сюда приходят радиомосты и оптика от вышек.', `Высота площадки: ${Math.round(t.height(CORE.x, CORE.y))} м + опора ${CORE.mastH} м`] };
    if (hit.type === 'crane') return { title: 'Автокран на стройплощадке', lines: [state.env.crane.boomUp ? 'Стрела поднята прямо в коридор радиомоста!' : 'Стрела опущена — коридор луча свободен.', 'Клик — проверить радиомост'] };
    if (hit.type === 'repeater') {
      if (state.missionId === 'sandbox') {
        const rp = state.env.repeater;
        return { title: `«Серый» репитер · ${rp.freqMHz || 1800} МГц`, lines: [`Точка ${rp.x.toFixed(2)}, ${rp.y.toFixed(2)} · EIRP ${rp.eirpDbm} дБм`, `Горб на спектре ~${(rp.fcMHz || 1809.4).toFixed(1)} МГц`, 'Кнопка «⌖! Репитер» над картой или «Точка на карте» справа переносит его.'] };
      }
      return { title: 'Подозрительный источник у ЖК', lines: ['В этом квартале эфир «звенит» чужим усилителем.', 'Наведи VFO на пик помехи в спектре.'] };
    }
    if (hit.type === 'ground') {
      const h = t.height(hit.wx, hit.wy);
      if (h <= 0 || hit.wy > coastY(hit.wx)) return { title: 'Бухта', lines: [state.mapTool === 'repeater' ? 'Над водой репитер не стоит — выбери крышу или склон на суше.' : 'Водная гладь — опору тут не поставить.'] };
      if (state.missionId === 'sandbox' && state.mapTool === 'repeater') {
        return { title: `Поставить репитер: ${hit.wx.toFixed(2)}, ${hit.wy.toFixed(2)}`, lines: [`Высота места: ${Math.round(h)} м`, 'Клик — включить / перенести сюда «серый» усилитель', 'Esc — вернуться к установке БС'] };
      }
      const landNames = { 1: 'Открытый склон / луг', 2: 'Лес (листва ослабляет сигнал)', 3: 'Посёлок', 4: 'Плотная застройка', 5: 'Стекло-металл фасадов' };
      const g = state.evalRes ? state.evalRes.grid[clamp(Math.floor(hit.wy / 0.05), 0, WORLD.ny - 1) * WORLD.nx + clamp(Math.floor(hit.wx / 0.05), 0, WORLD.nx - 1)] : null;
      const lines = [`Высота: ${Math.round(h)} м · ${landNames[t.landAt(hit.wx, hit.wy)] || ''}`];
      if (g && g.link) lines.push(`RSRP ${g.rsrp.toFixed(0)} dBm · SINR ${g.sinr.toFixed(0)} дБ`, g.reason);
      else if (state.allowPlace) lines.push(state.placeMode ? 'Клик — поставить станцию здесь (дороже площадки)' : 'Включи «Ставить кликом» и кликни сюда, или выбери кружок «+»');
      return { title: `Точка ${hit.wx.toFixed(2)}, ${hit.wy.toFixed(2)}`, lines };
    }
    return null;
  }
}

function clusterLabelOffset(id) {
  return {
    central: { x: 0.02, y: -0.22 },
    school: { x: -0.22, y: -0.08 },
    dacha: { x: -0.16, y: 0.24 },
    glass: { x: 0.02, y: 0.24 },
    pier: { x: 0.42, y: 0.10 },
    fap: { x: 0.08, y: 0.25 },
    highway: { x: 0.05, y: -0.22 },
  }[id] || { x: 0, y: 0.2 };
}

function drawPill(ctx, x, y, text, color) {
  ctx.font = '600 10.5px Inter, "Segoe UI", sans-serif';
  const w = ctx.measureText(text).width + 12;
  ctx.fillStyle = 'rgba(14,18,23,.92)';
  ctx.strokeStyle = 'rgba(120,135,150,.45)';
  ctx.beginPath(); ctx.roundRect(x - w / 2, y - 9, w, 17, 4); ctx.fill(); ctx.stroke();
  ctx.fillStyle = color || '#e4eaf0'; ctx.textAlign = 'center'; ctx.fillText(text, x, y + 3.5);
  ctx.textAlign = 'left';
}

function drawCluster(ctx, x, y, cl, selected, scale, tSec) {
  const online = cl.onlineRatio || 0;
  const col = cl.ok ? '#55b493' : (online > 0.3 ? '#d0a95c' : '#d9825f');
  ctx.font = '600 11px Inter, "Segoe UI", sans-serif';
  const label = `${cl.short}${cl.critical ? ' ★' : ''}`;
  const tw = ctx.measureText(label).width;
  const w = tw + 36, h = 22;
  ctx.fillStyle = 'rgba(14,18,23,.93)';
  ctx.strokeStyle = selected ? '#ffffff' : (cl.critical && !cl.ok ? 'rgba(217,130,95,.85)' : 'rgba(115,130,145,.7)');
  ctx.lineWidth = selected ? 1.6 : 1;
  ctx.beginPath(); ctx.roundRect(x - w / 2, y - h / 2, w, h, 4); ctx.fill(); ctx.stroke();
  const bars = cl.meanRsrp < -113 ? 0 : (cl.meanRsrp < -106 ? 1 : (cl.meanRsrp < -98 ? 2 : (cl.meanRsrp < -90 ? 3 : 4)));
  const bx = x - w / 2 + 6;
  for (let i = 0; i < 4; i++) {
    const bh = 3 + i * 2.6;
    ctx.fillStyle = i < bars ? col : '#2e3741';
    ctx.fillRect(bx + i * 3.4, y + 5 - bh, 2.5, bh);
  }
  ctx.fillStyle = cl.ok ? '#e3f2ec' : '#e4eaf0';
  ctx.textAlign = 'left';
  ctx.fillText(label, bx + 19, y + 4);
}

function drawMastIcon(ctx, x, y, col, online) {
  ctx.save();
  ctx.strokeStyle = online ? col : '#b87a60';
  ctx.fillStyle = '#14191f';
  ctx.lineWidth = 1.4;
  ctx.beginPath(); ctx.moveTo(x, y - 10); ctx.lineTo(x - 5, y + 7); ctx.lineTo(x + 5, y + 7); ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(x - 3, y - 1); ctx.lineTo(x + 3, y + 3); ctx.moveTo(x + 3, y - 1); ctx.lineTo(x - 3, y + 3); ctx.stroke();
  ctx.fillStyle = col;
  ctx.fillRect(x - 6, y - 8, 2.5, 6); ctx.fillRect(x + 3.5, y - 8, 2.5, 6);
  ctx.beginPath(); ctx.arc(x, y - 10, 2, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

function drawNode(ctx, x, y, col) {
  ctx.save();
  ctx.fillStyle = '#171d24'; ctx.strokeStyle = col; ctx.lineWidth = 1.4;
  ctx.beginPath();
  for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3 - Math.PI / 6; const px = x + Math.cos(a) * 8, py = y + Math.sin(a) * 8; if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py); }
  ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.fillStyle = col; ctx.fillRect(x - 3, y - 3, 6, 6);
  drawPill(ctx, x, y + 19, 'Ядро сети', '#d7dfe8');
  ctx.restore();
}

function drawBadge(ctx, x, y, txt, col, tSec) {
  ctx.save();
  const r = 9;
  ctx.fillStyle = 'rgba(16,20,26,.94)'; ctx.strokeStyle = col; ctx.lineWidth = 1.4;
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#fff'; ctx.font = 'bold 9.5px sans-serif'; ctx.textAlign = 'center';
  ctx.fillText(txt, x, y + 3.2);
  ctx.restore();
}

function drawCrane(ctx, x, y, s, up, tSec, highlight) {
  ctx.save();
  const h = 14 + up * 14;
  ctx.fillStyle = '#3b311d'; ctx.fillRect(x - 9, y + 3, 18, 6);
  ctx.strokeStyle = highlight ? '#d8b56e' : '#f4bc52'; ctx.lineWidth = 1.6;
  ctx.strokeRect(x - 3, y - h * 0.45, 6, h * 0.45 + 3);
  ctx.beginPath(); ctx.moveTo(x, y - h * 0.45);
  const tipX = x - 16 - up * 6, tipY = y - h;
  ctx.lineTo(tipX, tipY); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(x, y - h * 0.45); ctx.lineTo(x + 8, y - h * 0.45 - 3); ctx.stroke();
  if (up > 0.6) {
    ctx.setLineDash([2, 2]); ctx.beginPath(); ctx.moveTo(tipX, tipY); ctx.lineTo(tipX, tipY + 11); ctx.stroke(); ctx.setLineDash([]);
    if (highlight) drawPill(ctx, x, y - h - 12, 'Стрела в створе луча!', '#d8b56e');
  }
  ctx.restore();
}

export function roadTotal(line) {
  let d = 0;
  for (let i = 0; i < line.length - 1; i++) d += Math.hypot(line[i + 1][0] - line[i][0], line[i + 1][1] - line[i][1]);
  return d;
}

export function pointAlong(line, t) {
  const total = roadTotal(line);
  let target = clamp(t, 0, 1) * total;
  for (let i = 0; i < line.length - 1; i++) {
    const [x1, y1] = line[i], [x2, y2] = line[i + 1];
    const seg = Math.hypot(x2 - x1, y2 - y1);
    if (target <= seg || i === line.length - 2) {
      const k = seg ? clamp(target / seg, 0, 1) : 0;
      return { x: lerp(x1, x2, k), y: lerp(y1, y2, k) };
    }
    target -= seg;
  }
  return { x: line[0][0], y: line[0][1] };
}

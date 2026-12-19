import {CONTEXT_DEM,contextElevationGrid} from './context-elevation.js';
import {cityCoord} from './region-geography.js';
// SPDX-License-Identifier: AGPL-3.0-or-later
// Regional relief uses exactly the height samples used by the radio model.
import { DEM } from './city-elevation-data.js';
import { DEM_BOUNDS } from './city.js';
import { clamp } from './utils.js';

// Northwest illumination; exaggeration affects shading, never the RF path.
function hillshade(elev) {
  const canvas = document.createElement('canvas');
  const { nx, ny, step } = DEM;
  canvas.width = nx; canvas.height = ny;
  const ctx = canvas.getContext('2d'), image = ctx.createImageData(nx, ny);
  const gradient = 3 / (2 * step * 1000);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const k = j * nx + i, h = elev[k];
    const dx = (elev[i < nx - 1 ? k + 1 : k] - elev[i ? k - 1 : k]) * gradient;
    const dy = (elev[j < ny - 1 ? k + nx : k] - elev[j ? k - nx : k]) * gradient;
    const light = (0.66 + 0.56 * dx + 0.5 * dy) / Math.sqrt(1 + dx * dx + dy * dy);
    const tone = clamp(32 + 1.6 * Math.sqrt(h) + 54 * (light - 0.66), 17, 115);
    image.data[4 * k] = tone - 5;
    image.data[4 * k + 1] = tone + 4;
    image.data[4 * k + 2] = tone + 5;
    image.data[4 * k + 3] = 255;
  }
  ctx.putImageData(image, 0, 0);
  return canvas;
}

// One real local maximum per 4 km block suffices for region-wide labels.
// Avoid drawing millions of subpixel contour segments on the overview.
function overviewPeaks(e) {
  const peaks = new Map(), { nx, ny } = DEM;
  for (let y = 1; y < ny - 1; y++) for (let x = 1; x < nx - 1; x++) {
    const k = y * nx + x, h = e[k];
    if (h < 100 || !isPeak(e, k)) continue;
    const block = (y >> 5) * nx + (x >> 5);
    if (h > (peaks.get(block)?.h || 0)) peaks.set(block, { x, y, h });
  }
  return [...peaks.values()].sort((a, b) => b.h - a.h);
}

function isPeak(e, k) {
  const h = e[k], n = DEM.nx;
  return h > e[k - 1] && h > e[k + 1] && h > e[k - n] && h > e[k + n]
    && h > e[k - n - 1] && h > e[k - n + 1] && h > e[k + n - 1] && h > e[k + n + 1];
}

// Marching squares on just the visible DEM cells. Work in sample coordinates
// so pan/zoom cannot move contours relative to the raster or the coast.
function contours(e, interval, x0, y0, x1, y1) {
  const { nx } = DEM;
  const major = new Path2D(), minor = new Path2D(), peaks = [];
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
    const k = y * nx + x;
    const a = e[k], b = e[k + 1], c = e[k + nx + 1], d = e[k + nx];
    if (x && y && a >= 30 && isPeak(e, k)) peaks.push({ x, y, h: a });
    const lo = Math.min(a, b, c, d), hi = Math.max(a, b, c, d);
    for (let h = (Math.floor(lo / interval) + 1) * interval; h <= hi; h += interval) {
      const path = h % (interval * 5) ? minor : major;
      const edges = [];
      if ((a < h) !== (b < h)) edges.push([x + (h - a) / (b - a), y]);
      if ((b < h) !== (c < h)) edges.push([x + 1, y + (h - b) / (c - b)]);
      if ((c < h) !== (d < h)) edges.push([x + (h - d) / (c - d), y + 1]);
      if ((d < h) !== (a < h)) edges.push([x, y + (h - a) / (d - a)]);
      // At a saddle, join the pair on the same side of the mean height.
      if (edges.length === 4 && (a < h) !== ((a + b + c + d) / 4 < h)) edges.push(edges.shift());
      for (let i = 0; i < edges.length; i += 2) {
        path.moveTo(...edges[i]); path.lineTo(...edges[i + 1]);
      }
    }
  }
  return { major, minor, peaks: peaks.sort((a, b) => b.h - a.h) };
}

export class ReliefLayer {
  constructor(terrain) {
    this.elev = terrain.elev;
    this.shade = hillshade(this.elev);
    const {nx,ny}=CONTEXT_DEM,g=contextElevationGrid();
    this.contextShade=document.createElement('canvas');this.contextShade.width=nx;this.contextShade.height=ny;
    const ctx=this.contextShade.getContext('2d'),img=ctx.createImageData(nx,ny);
    for(let j=0;j<ny;j++)for(let i=0;i<nx;i++){
      const k=j*nx+i,h=g[k];
      const dx=(g[j*nx+Math.min(nx-1,i+1)]-g[j*nx+Math.max(0,i-1)])/13550;
      const dy=(g[Math.min(ny-1,j+1)*nx+i]-g[Math.max(0,j-1)*nx+i])/18517;
      const light=(.66+2*dx+1.8*dy)/Math.sqrt(1+dx*dx+dy*dy);
      const tone=clamp(35+1.7*Math.sqrt(h)+90*(light-.66),25,140);
      img.data.set([tone-5,tone+4,tone+1,255],k*4);
    }
    ctx.putImageData(img,0,0);
  }

  drawContext(ctx){
    const {west,north,nx,ny,stepDeg}=CONTEXT_DEM;
    const nw=cityCoord(west-stepDeg/2,north+stepDeg/2),se=cityCoord(west+(nx-.5)*stepDeg,north-(ny-.5)*stepDeg);
    ctx.save();ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality='high';
    ctx.drawImage(this.contextShade,nw.x,nw.y,se.x-nw.x,se.y-nw.y);ctx.restore();
  }

  // The caller has already applied the map transform and shore clip.
  draw(ctx, view, detail) {
    const { minX, minY } = DEM_BOUNDS, { nx, ny, step } = DEM;
    const { w, h } = view.viewport, s = view.box.s;
    ctx.save();
    ctx.translate(minX, minY);
    ctx.scale(step, step);
    ctx.imageSmoothingEnabled = true;
    if (s * step < 1) ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(this.shade, -0.5, -0.5);
    this.interval = s < 12 ? 0 : s < 23 ? 200 : s < 42 ? 100 : s < 76 ? 50 : s < 165 ? 20 : 10;
    if (this.interval) {
      const a = view.toWorld(0, 0), b = view.toWorld(w, h);
      const x0 = Math.max(0, Math.floor((a.x - minX) / step)), y0 = Math.max(0, Math.floor((a.y - minY) / step));
      const x1 = Math.min(nx - 1, Math.ceil((b.x - minX) / step)), y1 = Math.min(ny - 1, Math.ceil((b.y - minY) / step));
      const key = `${this.interval}:${x0}:${y0}:${x1}:${y1}`;
      if (key !== this.key) {
        this.lines = contours(this.elev, this.interval, x0, y0, x1, y1);
        this.key = key;
      }
      ctx.lineWidth = 0.85 / (step * s);
      ctx.strokeStyle = detail ? 'rgba(205,221,224,.22)' : 'rgba(205,221,224,.12)';
      ctx.stroke(this.lines.minor);
      ctx.lineWidth = 1.1 / (step * s);
      ctx.strokeStyle = detail ? 'rgba(221,234,237,.36)' : 'rgba(221,234,237,.21)';
      ctx.stroke(this.lines.major);
    }
    ctx.restore();
  }

  drawPeaks(ctx, view, occupied) {
    if (!this.interval && !this.overview) this.overview = overviewPeaks(this.elev);
    const peaks = this.interval ? this.lines.peaks : this.overview;
    const { w, h } = view.viewport;
    ctx.save();
    ctx.font = '600 11px monospace'; ctx.textAlign = 'left';
    ctx.fillStyle = '#d2dee4'; ctx.strokeStyle = '#192226'; ctx.lineWidth = 3;
    for (const peak of peaks) {
      const p = view.toScreen(DEM_BOUNDS.minX + peak.x * DEM.step, DEM_BOUNDS.minY + peak.y * DEM.step);
      if (p.x < 16 || p.y < (w < 860 ? 106 : 76) || p.x > w - 66 || p.y > h - 66) continue;
      if (occupied.some(q => Math.abs(q.x - p.x) < 150 && Math.abs(q.y - p.y) < 90)) continue;
      const text = `▲ ${peak.h} м`;
      ctx.strokeText(text, p.x - 3, p.y + 4); ctx.fillText(text, p.x - 3, p.y + 4);
      occupied.push(p);
    }
    ctx.restore();
  }
}

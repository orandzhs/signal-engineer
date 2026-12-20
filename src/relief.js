import {REGION_DEM,REGION_DEM_TILES,regionalElevationGrid,regionalTile} from './region-elevation.js';
import {CONTEXT_DEM,contextElevationGrid} from './context-elevation.js';
import {cityCoord,contextRegionAt,isPrimorye} from './region-geography.js';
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

function isPeak(e, k, n = DEM.nx) {
  const h = e[k];
  return h > e[k - 1] && h > e[k + 1] && h > e[k - n] && h > e[k + n]
    && h > e[k - n - 1] && h > e[k - n + 1] && h > e[k + n - 1] && h > e[k + n + 1];
}

// Marching squares on just the visible DEM cells. Work in sample coordinates
// so pan/zoom cannot move contours relative to the raster or the coast.
export function reliefContours(e, interval, x0, y0, x1, y1, nx = DEM.nx) {
  const major = new Path2D(), minor = new Path2D(), peaks = [];
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
    const k = y * nx + x;
    const a = e[k], b = e[k + 1], c = e[k + nx + 1], d = e[k + nx];
    if (x && y && a >= 30 && isPeak(e, k, nx)) peaks.push({ x, y, h: a });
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
      const edge=Math.min(i,j,nx-1-i,ny-1-j);
      img.data.set([tone-5,tone+4,tone+1,Math.round(255*Math.min(1,edge/2))],k*4);
    }
    ctx.putImageData(img,0,0);
    this.contextContours=new Map();
    this.contextPeaks=[];
    for(let j=1;j<ny-1;j++)for(let i=1;i<nx-1;i++){
      const k=j*nx+i;if(g[k]<100||!isPeak(g,k,nx))continue;
      const p=cityCoord(CONTEXT_DEM.west+i*CONTEXT_DEM.stepDeg,CONTEXT_DEM.north-j*CONTEXT_DEM.stepDeg);
      if(isPrimorye(p.x,p.y)&&p.x>=DEM_BOUNDS.minX&&p.x<=DEM_BOUNDS.maxX&&p.y>=DEM_BOUNDS.minY&&p.y<=DEM_BOUNDS.maxY)continue;
      if(contextRegionAt(p.x,p.y))this.contextPeaks.push({...p,h:g[k]});
    }
    this.contextPeaks.sort((a,b)=>b.h-a.h);
  }

  drawContext(ctx,view,detail=false,detailedOverlay=false){
    const {west,north,nx,ny,stepDeg}=CONTEXT_DEM;
    const nw=cityCoord(west-stepDeg/2,north+stepDeg/2),se=cityCoord(west+(nx-.5)*stepDeg,north-(ny-.5)*stepDeg);
    ctx.save();ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality='high';
    ctx.drawImage(this.contextShade,nw.x,nw.y,se.x-nw.x,se.y-nw.y);
    if(detail&&view){
      const s=view.box.s;
      this.contextInterval=s<2?500:s<8?250:100;
      let lines=this.contextContours.get(this.contextInterval);
      if(!lines){lines=reliefContours(contextElevationGrid(),this.contextInterval,0,0,nx-1,ny-1,nx);this.contextContours.set(this.contextInterval,lines);}
      // Detailed southern contours take precedence. The existing region clip
      // remains in force, so contours never paint over the sea or another region.
      const clip=new Path2D();clip.rect(nw.x,nw.y,se.x-nw.x,se.y-nw.y);
      clip.rect(DEM_BOUNDS.minX,DEM_BOUNDS.minY,DEM_BOUNDS.maxX-DEM_BOUNDS.minX,DEM_BOUNDS.maxY-DEM_BOUNDS.minY);
      if(detailedOverlay)ctx.clip(clip,'evenodd');
      const origin=cityCoord(west,north),dx=81.3*stepDeg,dy=111.1*stepDeg;
      ctx.translate(origin.x,origin.y);ctx.scale(dx,dy);
      ctx.lineWidth=.8/(s*Math.sqrt(dx*dy));ctx.strokeStyle='rgba(220,225,205,.30)';ctx.stroke(lines.minor);
      ctx.lineWidth=1.3/(s*Math.sqrt(dx*dy));ctx.strokeStyle='rgba(235,230,205,.52)';ctx.stroke(lines.major);
    }
    ctx.restore();
  }

  // Real SRTM tiles cover the entire playable region, not an enlarged ETOPO image.
  drawRegional(ctx,view,detail=false,detailedOverlay=false){
    this.regionalShades??=new Map();this.regionalLines??=new Map();this.regionalPeaks??=new Map();
    const {n,stepDeg}=REGION_DEM,{s}=view.box,{w,h}=view.viewport;
    const a=view.toWorld(0,0),b=view.toWorld(w,h),sx=81.3*stepDeg,sy=111.1*stepDeg;
    ctx.save();
    if(detailedOverlay){
      const clip=new Path2D();clip.rect(a.x,a.y,b.x-a.x,b.y-a.y);
      clip.rect(DEM_BOUNDS.minX,DEM_BOUNDS.minY,DEM_BOUNDS.maxX-DEM_BOUNDS.minX,DEM_BOUNDS.maxY-DEM_BOUNDS.minY);ctx.clip(clip,'evenodd');
    }
    for(const tile of REGION_DEM_TILES){
      const origin=cityCoord(tile.west,tile.north),end=cityCoord(tile.west+1,tile.north-1);
      if(end.x<a.x||origin.x>b.x||end.y<a.y||origin.y>b.y)continue;
      const g=regionalElevationGrid(tile);
      let shade=this.regionalShades.get(tile.id);
      if(!shade){
        shade=document.createElement('canvas');shade.width=n;shade.height=n;
        const c=shade.getContext('2d'),image=c.createImageData(n,n),peaks=new Map();
        for(let j=0;j<n;j++)for(let i=0;i<n;i++){
          const k=j*n+i,height=g[k];
          if(i>0&&j>0&&i<n-1&&j<n-1&&height>100&&isPeak(g,k,n)){
            const block=`${i>>7}:${j>>7}`;
            if(height>(peaks.get(block)?.h||0))peaks.set(block,{...cityCoord(tile.west+i*stepDeg,tile.north-j*stepDeg),h:height});
          }
          const dx=(g[j*n+Math.min(n-1,i+1)]-g[j*n+Math.max(0,i-1)])*3/(2*sx*1000);
          const dy=(g[Math.min(n-1,j+1)*n+i]-g[Math.max(0,j-1)*n+i])*3/(2*sy*1000);
          const light=(.66+.56*dx+.5*dy)/Math.sqrt(1+dx*dx+dy*dy);
          const tone=clamp(32+1.6*Math.sqrt(height)+54*(light-.66),17,115);
          image.data.set([tone-5,tone+4,tone+5,255],k*4);
        }
        c.putImageData(image,0,0);this.regionalShades.set(tile.id,shade);this.regionalPeaks.set(tile.id,[...peaks.values()].sort((a,b)=>b.h-a.h));
      }
      ctx.save();ctx.translate(origin.x,origin.y);ctx.scale(sx,sy);
      ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality='high';
      // Border nodes belong to both tiles: draw exactly one geographic degree.
      const tileClip=new Path2D();tileClip.rect(0,0,n-1,n-1);ctx.clip(tileClip);
      ctx.drawImage(shade,-.5,-.5);
      const interval=s<12?0:s<23?200:s<42?100:s<76?50:s<165?20:10;
      if(interval){
        const x0=Math.max(0,Math.floor((a.x-origin.x)/sx)),y0=Math.max(0,Math.floor((a.y-origin.y)/sy));
        const x1=Math.min(n-1,Math.ceil((b.x-origin.x)/sx)),y1=Math.min(n-1,Math.ceil((b.y-origin.y)/sy));
        const key=`${tile.id}:${interval}:${x0}:${y0}:${x1}:${y1}`;
        let lines=this.regionalLines.get(key);
        if(!lines){lines=reliefContours(g,interval,x0,y0,x1,y1,n);if(this.regionalLines.size>64)this.regionalLines.clear();this.regionalLines.set(key,lines);}
        ctx.lineWidth=.85/(sx*s);ctx.strokeStyle=detail?'rgba(205,221,224,.22)':'rgba(205,221,224,.12)';ctx.stroke(lines.minor);
        ctx.lineWidth=1.1/(sx*s);ctx.strokeStyle=detail?'rgba(221,234,237,.36)':'rgba(221,234,237,.21)';ctx.stroke(lines.major);
      }
      ctx.restore();
    }
    ctx.restore();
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
        this.lines = reliefContours(this.elev, this.interval, x0, y0, x1, y1);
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
    const regionalPeaks=[...(this.regionalPeaks?.values()||[])].flat().sort((a,b)=>b.h-a.h);
    for(const peak of regionalPeaks){
      if(peak.x>=DEM_BOUNDS.minX&&peak.x<=DEM_BOUNDS.maxX&&peak.y>=DEM_BOUNDS.minY&&peak.y<=DEM_BOUNDS.maxY)continue;
      if(!isPrimorye(peak.x,peak.y))continue;
      const p=view.toScreen(peak.x,peak.y);
      if(p.x<16||p.y<(w<860?106:76)||p.x>w-100||p.y>h-66)continue;
      if(occupied.some(q=>Math.abs(q.x-p.x)<150&&Math.abs(q.y-p.y)<90))continue;
      const text=`▲ ${peak.h} м`;
      ctx.strokeText(text,p.x-3,p.y+4);ctx.fillText(text,p.x-3,p.y+4);occupied.push(p);
    }
    for(const peak of this.contextPeaks){
      const lon=131.91+(peak.x-2.3)/81.3,lat=43.13-(peak.y-2.9)/111.1;
      if(regionalTile(lon,lat))continue;
      const p=view.toScreen(peak.x,peak.y);
      if(p.x<16||p.y<(w<860?106:76)||p.x>w-100||p.y>h-66)continue;
      if(occupied.some(q=>Math.abs(q.x-p.x)<150&&Math.abs(q.y-p.y)<90))continue;
      const text=`▲ ≈${Math.round(peak.h/10)*10} м · ETOPO`;
      ctx.strokeText(text,p.x-3,p.y+4);ctx.fillText(text,p.x-3,p.y+4);occupied.push(p);
    }
    ctx.restore();
  }
}

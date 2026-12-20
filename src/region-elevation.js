// SPDX-License-Identifier: AGPL-3.0-or-later
import {REGION_DEM,REGION_DEM_TILES} from './region-elevation-data.js';
export {REGION_DEM,REGION_DEM_TILES};
const cache=new Map();
const tiles=new Map(REGION_DEM_TILES.map(t=>[`${t.west}:${t.north-1}`,t]));
export function regionalTile(lon,lat){return tiles.get(`${Math.floor(lon)}:${Math.floor(lat)}`);}
export function regionalElevationGrid(tile){
 if(cache.has(tile.id))return cache.get(tile.id);
 const src=atob(tile.data),{n,quantum}=REGION_DEM;
 let bit=0,zeros=0;
 const read=count=>{let value=0;while(count--){value=(value<<1)|((src.charCodeAt(bit>>3)>>(7-(bit&7)))&1);bit++;}return value;};
 const grid=new Uint16Array(n*n);
 for(let j=0;j<n;j++){
  let delta=0;
  for(let i=0;i<n;i++){
   if(zeros)zeros--;
   else{let q=0;while(q<8&&!read(1))q++;const z=q===8?read(12):q*4+read(2);if(z>=2048)zeros=z-2048;else delta+=(z>>1)^-(z&1);}
   const k=j*n+i;grid[k]=delta*quantum+(j?grid[k-n]:0);
  }
 }
 cache.set(tile.id,grid);return grid;
}
export function regionalElevation(lon,lat){
 const tile=regionalTile(lon,lat);if(!tile)return null;
 const {n,stepDeg}=REGION_DEM,g=regionalElevationGrid(tile);
 const x=(lon-tile.west)/stepDeg,y=(tile.north-lat)/stepDeg;
 const i=Math.min(n-2,Math.max(0,Math.floor(x))),j=Math.min(n-2,Math.max(0,Math.floor(y))),a=x-i,b=y-j,k=j*n+i;
 return (g[k]*(1-a)+g[k+1]*a)*(1-b)+(g[k+n]*(1-a)+g[k+n+1]*a)*b;
}

import {REGION_CONTEXT} from './region-context-data.js';
export {REGION_CONTEXT};
export const cityCoord=(lon,lat)=>({x:2.3+(lon-131.91)*81.3,y:2.9+(43.13-lat)*111.1});
export const cityGeo=(x,y)=>({lon:131.91+(x-2.3)/81.3,lat:43.13-(y-2.9)/111.1});
export const CONTEXT_GEO_BOUNDS={west:129.5,east:143,south:41.7,north:49};
const nw=cityCoord(129.5,49),se=cityCoord(143,41.7);
export const CONTEXT_BOUNDS={minX:nw.x,maxX:se.x,minY:nw.y,maxY:se.y};
export const polygonsOf=g=>g.type==='Polygon'?[g.coordinates]:g.coordinates;
function containsRing(ring,x,y){
 let inside=false;
 for(let i=0,j=ring.length-1;i<ring.length;j=i++){
  const [a,b]=ring[i],[c,d]=ring[j];
  if((b>y)!==(d>y)&&x<(c-a)*(y-b)/(d-b)+a)inside=!inside;
 }
 return inside;
}
export function containsGeometry(geometry,lon,lat){
 return polygonsOf(geometry).some(rings=>containsRing(rings[0],lon,lat)&&!rings.slice(1).some(r=>containsRing(r,lon,lat)));
}
export const PRIMORYE_GEOMETRY=REGION_CONTEXT.find(r=>r.id==='Primorsky Krai').geometry;
export function isPrimorye(x,y){
 if(!Number.isFinite(x)||!Number.isFinite(y))return false;
 const {lon,lat}=cityGeo(x,y);
 return containsGeometry(PRIMORYE_GEOMETRY,lon,lat);
}
export function contextRegionAt(x,y){
 const {lon,lat}=cityGeo(x,y);
 return REGION_CONTEXT.find(r=>containsGeometry(r.geometry,lon,lat));
}
const crossSvg='<svg xmlns="http://www.w3.org/2000/svg" width="28" height="28" viewBox="0 0 28 28"><path d="M6 6L22 22M22 6L6 22" stroke="#282828" stroke-width="7"/><path d="M6 6L22 22M22 6L6 22" stroke="#fe8019" stroke-width="3"/></svg>';
export const FORBIDDEN_BUILD_CURSOR=`url("data:image/svg+xml,${encodeURIComponent(crossSvg)}") 14 14, not-allowed`;

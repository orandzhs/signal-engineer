import {CONTEXT_DEM,CONTEXT_DEM_DATA} from './context-elevation-data.js';
export {CONTEXT_DEM};
let decoded;
export function contextElevationGrid(){
 if(!decoded){
  const bytes=atob(CONTEXT_DEM_DATA);decoded=new Uint16Array(CONTEXT_DEM.nx*CONTEXT_DEM.ny);
  for(let i=0;i<decoded.length;i++)decoded[i]=bytes.charCodeAt(i*2)|(bytes.charCodeAt(i*2+1)<<8);
 }
 return decoded;
}
export function hasContextElevation(lon,lat){
 const {west,north,nx,ny,stepDeg}=CONTEXT_DEM;
 return Number.isFinite(lon)&&Number.isFinite(lat)&&lon>=west&&lon<=west+(nx-1)*stepDeg&&lat<=north&&lat>=north-(ny-1)*stepDeg;
}
export function contextElevation(lon,lat){
 if(!hasContextElevation(lon,lat))return 0;
 const {west,north,nx,ny,stepDeg}=CONTEXT_DEM,g=contextElevationGrid();
 const x=(lon-west)/stepDeg,y=(north-lat)/stepDeg;
 const i=Math.min(nx-2,Math.floor(x)),j=Math.min(ny-2,Math.floor(y));
 const a=x-i,b=y-j,k=j*nx+i;
 return (g[k]*(1-a)+g[k+1]*a)*(1-b)+(g[k+nx]*(1-a)+g[k+nx+1]*a)*b;
}

// SPDX-License-Identifier: AGPL-3.0-or-later
// Civilian ports only. Markers approximate harbour positions, not berth coordinates.
import {aviationProject} from './aviation.js';
export const CIVIL_PORTS=[
 {id:'vladivostok',name:'Владивосток · торговый порт',lon:131.884,lat:43.106},
 {id:'nakhodka',name:'Находка · торговый порт',lon:132.891,lat:42.809},
 {id:'vostochny',name:'Восточный',lon:133.052,lat:42.744},
 {id:'posyet',name:'Посьет',lon:130.8,lat:42.65},
 {id:'zarubino',name:'Зарубино',lon:131.067,lat:42.633},
 {id:'preobrazheniye',name:'Преображение · рыбный порт',lon:133.894,lat:42.896}
].map(p=>({...p,...aviationProject(p.lon,p.lat)}));
export const CIVIL_SHIPS=[
 {id:'container',name:'Контейнеровоз',speedKmh:32,lengthM:220},
 {id:'bulker',name:'Балкер',speedKmh:24,lengthM:180},
 {id:'ferry',name:'Грузопассажирский паром',speedKmh:30,lengthM:140},
 {id:'trawler',name:'Рыболовный траулер',speedKmh:18,lengthM:55}
];
const goal=aviationProject(132.45,42.42);
export function seaSegmentClear(a,b,isWater){
 const samples=Math.max(1,Math.ceil(Math.hypot(b.x-a.x,b.y-a.y)/.03));
 for(let n=0;n<=samples;n++){const t=n/samples;if(!isWater(a.x+(b.x-a.x)*t,a.y+(b.y-a.y)*t))return false;}
 return true;
}
// Coarse harbour-to-sea path, no navigation/depth claims. Never cross mask land.
export function buildSeaRoute(port,isWater){
 const step=.5,water=new Map();
 const point=(i,j)=>({x:port.x+i*step,y:port.y+j*step});
 const wet=(i,j)=>{const key=`${i},${j}`;if(!water.has(key)){const p=point(i,j);water.set(key,isWater(p.x,p.y));}return water.get(key);};
 let start=null;
 for(let ring=0;ring<=8&&!start;ring++)for(let i=-ring;i<=ring&&!start;i++)for(let j=-ring;j<=ring;j++)if(wet(i,j)){start={i,j};break;}
 if(!start)return [];
 const heuristic=(i,j)=>Math.hypot(point(i,j).x-goal.x,point(i,j).y-goal.y)/step;
 const first={...start,g:0,f:heuristic(start.i,start.j),parent:null};
 const open=[first],best=new Map([[`${first.i},${first.j}`,0]]);
 for(let attempts=0;open.length&&attempts<40000;attempts++){
  let index=0;for(let n=1;n<open.length;n++)if(open[n].f<open[index].f)index=n;
  const cur=open.splice(index,1)[0],p=point(cur.i,cur.j);
  if(Math.hypot(p.x-goal.x,p.y-goal.y)<2){
   const path=[];for(let n=cur;n;n=n.parent)path.push(point(n.i,n.j));return path.reverse();
  }
  for(const [di,dj] of [[1,0],[-1,0],[0,1],[0,-1],[1,1],[-1,-1],[1,-1],[-1,1]]){
   const i=cur.i+di,j=cur.j+dj,key=`${i},${j}`,q=point(i,j),g=cur.g+Math.hypot(di,dj);
   if(q.x< -116||q.x>132||q.y< -30||q.y>100||g>=(best.get(key)??Infinity)||!wet(i,j)||!seaSegmentClear(p,q,isWater))continue;
   best.set(key,g);open.push({i,j,g,f:g+heuristic(i,j),parent:cur});
  }
 }
 return [];
}
export function shipsAt(seconds,routes,isWater=()=>true){
 const ships=[];
 routes.forEach(({port,path},index)=>{
  if(path.length<2)return;
  const model=CIVIL_SHIPS[index%CIVIL_SHIPS.length];
  const distances=[0];for(let n=1;n<path.length;n++)distances.push(distances[n-1]+Math.hypot(path[n].x-path[n-1].x,path[n].y-path[n-1].y));
  const duration=distances.at(-1)/model.speedKmh*3600,wait=900+index*180,cycle=duration+wait;
  // Periodic departures, with initial harbour dwell rather than a constant stream.
  const elapsed=((seconds+index*500)%cycle+cycle)%cycle;
  if(elapsed<wait)return;
  const d=(elapsed-wait)*model.speedKmh/3600;
  let n=1;while(n<distances.length-1&&distances[n]<d)n++;
  const a=path[n-1],b=path[n],t=(d-distances[n-1])/(distances[n]-distances[n-1]);
  if(!isWater(a.x+(b.x-a.x)*t,a.y+(b.y-a.y)*t))return;
  ships.push({id:`merchant-${port.id}`,name:model.name,port:port.name,x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t,heading:Math.atan2(b.y-a.y,b.x-a.x),speedKmh:model.speedKmh,lengthM:model.lengthM});
 });return ships;
}

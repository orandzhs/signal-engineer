// SPDX-License-Identifier: AGPL-3.0-or-later
// User-requested gameplay probabilities, NOT regional meteorological statistics.
const HOUR=3600000,DAY=24*HOUR;
const random=(n,salt)=>{let x=Math.imul(n^salt,0x45d9f3b);x=Math.imul(x^(x>>>16),0x45d9f3b);return ((x^(x>>>16))>>>0)/4294967296;};
export function severeEpisode(year,index){
 const start=Date.UTC(year,4,1)+index*14*DAY,end=Date.UTC(year,9,1);
 if(!Number.isInteger(index)||index<0||start>=end)return null;
 const seed=year*31+index,kind=random(seed,7781)<.7?'typhoon':'tornado';
 const durationHours=kind==='typhoon'?36:1;
 const x=-65+random(seed,432)*90,y=-60+random(seed,627)*110;
 const available=Math.max(0,Math.floor((Math.min(end,start+14*DAY)-start)/HOUR)-durationHours);
 return {id:`${year}-${index}`,enabled:random(seed,5179)<.45,kind,durationHours,
  startMs:start+Math.floor(random(seed,9137)*(available+1))*HOUR,
  from:kind==='typhoon'?{x,y:80}:{x,y},to:kind==='typhoon'?{x:10+random(seed,845)*70,y:-90}:{x:x+20,y:y-15},
  radiusKm:kind==='typhoon'?100:5,windMs:kind==='typhoon'?36:60,precipitation:kind==='typhoon'?32:24};
}
export function severeWeatherAt(timeMs){
 const d=new Date(timeMs),month=d.getMonth();if(month<4||month>8)return null;
 const civil=Date.UTC(d.getFullYear(),month,d.getDate(),d.getHours(),d.getMinutes());
 const index=Math.floor((civil-Date.UTC(d.getFullYear(),4,1))/(14*DAY)),event=severeEpisode(d.getFullYear(),index);
 if(!event?.enabled||civil<event.startMs||civil>=event.startMs+event.durationHours*HOUR)return null;
 const progress=(civil-event.startMs)/(event.durationHours*HOUR);
 return {...event,progress,x:event.from.x+(event.to.x-event.from.x)*progress,y:event.from.y+(event.to.y-event.from.y)*progress};
}
export function severeExposure(event,point){
 if(!event||!point)return 0;
 const distance=Math.hypot(point.x-event.x,point.y-event.y);
 return Math.max(0,1-distance/event.radiusKm);
}
export function severeLineExposure(event,points=[]){
 if(!event||!points.length)return 0;
 let best=severeExposure(event,points[0]);
 for(let n=1;n<points.length;n++){
 const a=points[n-1],b=points[n],dx=b.x-a.x,dy=b.y-a.y;
 const t=Math.max(0,Math.min(1,((event.x-a.x)*dx+(event.y-a.y)*dy)/(dx*dx+dy*dy||1)));
 best=Math.max(best,severeExposure(event,{x:a.x+dx*t,y:a.y+dy*t}));
 }return best;
}

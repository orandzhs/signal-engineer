// SPDX-License-Identifier: AGPL-3.0-or-later
// Public civil airport coordinates: OurAirports via datasets/airport-codes (NOTICE).
// Explicit allowlist: no purely military bases or military flight simulation.
export const CIVIL_AIRPORTS=[
 {id:'VVO',name:'Кневичи · Владивосток',lat:43.396256,lon:132.148155,joint:true},
 {id:'RZH',name:'Преображение',lat:42.921698,lon:133.904438},
 {id:'KVR',name:'Кавалерово',lat:44.2726,lon:135.029},
 {id:'DHG',name:'Дальнегорск',lat:44.558748,lon:135.490005},
 {id:'TLY',name:'Пластун',lat:44.814999,lon:136.292007},
 {id:'NEI',name:'Терней',lat:45.0825,lon:136.5912},
 {id:'DLR',name:'Дальнереченск',lat:45.879857,lon:133.737629},
 {id:'RU-0539',name:'Барановский · Уссурийск',lat:43.751678,lon:132.007553,sport:true}
];
export const AIRCRAFT_MODELS={
 an2:{name:'Ан-2 · спортивный',speedKmh:180,altitudeKm:1.8,rcs:7},
 tu154:{name:'Ту-154М',speedKmh:850,altitudeKm:10.5,rcs:24},
 il62:{name:'Ил-62М',speedKmh:850,altitudeKm:10,rcs:30},
 b777:{name:'Boeing 777-300ER',speedKmh:890,altitudeKm:10.7,rcs:50},
 a330:{name:'Airbus A330-300',speedKmh:870,altitudeKm:10.5,rcs:42},
 b737:{name:'Boeing 737-800',speedKmh:830,altitudeKm:10,rcs:20},
 an24:{name:'Ан-24',speedKmh:450,altitudeKm:4.5,rcs:12},
 dhc6:{name:'DHC-6 Twin Otter',speedKmh:280,altitudeKm:2.8,rcs:5}
};
export const aviationProject=(lon,lat)=>({x:2.3+(lon-131.91)*81.3,y:2.9+(43.13-lat)*111.1});
export const AIRPORTS=CIVIL_AIRPORTS.map(a=>({...a,...aviationProject(a.lon,a.lat)}));
export function flightsAt(seconds=0,retro=false){
 const hub=AIRPORTS[0],local=AIRPORTS[1];
 const routes=[
  {from:AIRPORTS.find(a=>a.id==='RU-0539'),to:aviationProject(132.15,43.82),destination:'Уссурийск · спортивный полёт',model:'an2',offset:0},
  {to:{x:-420,y:-520},destination:'Москва',model:retro?'tu154':'b777',offset:0},
  {to:{x:-360,y:-450},destination:'Москва → Владивосток',model:retro?'il62':'a330',offset:1600,inbound:true},
  {to:local,destination:'Преображение',model:retro?'an24':'dhc6',offset:700},
  {to:{x:60,y:-500},destination:'Хабаровск',model:retro?'tu154':'b737',offset:1000}
 ];
 return routes.map((r,index)=>{
  const origin=r.from||hub;
  const model=AIRCRAFT_MODELS[r.model],distance=Math.hypot(r.to.x-origin.x,r.to.y-origin.y),duration=distance/model.speedKmh*3600;
  const cycle=duration+600,elapsed=((seconds+r.offset)%cycle+cycle)%cycle;
  if(elapsed>duration)return null;
  const u=elapsed/duration,t=r.inbound?1-u:u;
  const x=origin.x+(r.to.x-origin.x)*t,y=origin.y+(r.to.y-origin.y)*t;
  return {id:`civil-${index}`,model:r.model,name:model.name,destination:r.destination,x,y,
   altitudeKm:Math.min(model.altitudeKm,Math.max(.05,Math.min(t,1-t)*distance*.085)),
   vx:(r.to.x-origin.x)/distance*model.speedKmh/3600*(r.inbound?-1:1),
   vy:(r.to.y-origin.y)/distance*model.speedKmh/3600*(r.inbound?-1:1),rcs:model.rcs};
 }).filter(Boolean);
}
export function aircraftScatter({tx,rx,frequencyMHz,planes=[],seconds=0}){
 if(!(frequencyMHz>=30&&frequencyMHz<=6000))return {gainDb:0,dopplerHz:0,count:0};
 let gainDb=0,dopplerHz=0,count=0;
 for(const a of planes){
  const h=a.altitudeKm;if(!(h>.15))continue;
  const dt=Math.hypot(a.x-tx.x,a.y-tx.y),dr=Math.hypot(a.x-rx.x,a.y-rx.y);
  if(dt>3.57*(Math.sqrt(h*1000)+Math.sqrt(tx.mastH||30))||dr>3.57*(Math.sqrt(h*1000)+Math.sqrt(rx.mastH||2)))continue;
  const direct=Math.hypot(tx.x-rx.x,tx.y-rx.y);
  const excess=Math.hypot(dt,h)+Math.hypot(dr,h)-direct;
  // Bounded visibility/geometry proxy, not a calibrated bistatic radar equation.
  const strength=Math.min(.65,(a.rcs/50)*Math.exp(-excess/60)*Math.exp(-(dt+dr)/450));
  if(strength<.015)continue;
  const rate=(a.vx||0)*((a.x-tx.x)/Math.max(1,dt)+(a.x-rx.x)/Math.max(1,dr))+(a.vy||0)*((a.y-tx.y)/Math.max(1,dt)+(a.y-rx.y)/Math.max(1,dr));
  const doppler=-rate*1000/(299.792458/frequencyMHz);
  gainDb+=strength*4*Math.sin(seconds*2.1+excess*.7+frequencyMHz*.013);count++;
  if(Math.abs(doppler)>Math.abs(dopplerHz))dopplerHz=doppler;
 }
 return {gainDb:Math.max(-5,Math.min(3,gainDb)),dopplerHz,count};
}

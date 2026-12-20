// SPDX-License-Identifier: AGPL-3.0-or-later
// User-requested 65% solar heating scenario, not measured regional temperatures.
const hash=n=>{let x=Math.imul(n^0x5916a7,0x45d9f3b);x=Math.imul(x^(x>>>16),0x45d9f3b);return ((x^(x>>>16))>>>0)/4294967296;};
export function solarHeatAt(timeMs,climate){
 const d=new Date(timeMs),month=d.getMonth(),hour=d.getHours()+d.getMinutes()/60;
 const day=Math.floor(Date.UTC(d.getFullYear(),month,d.getDate())/86400000);
 const selected=month>=5&&month<=7&&hash(day)<.65;
 const active=selected&&hour>=10&&hour<18&&climate.precipitation===0&&!climate.severeEvent;
 // Temperature of exposed surface, NOT shaded air. Daily peak is 30..56 C.
 const peak=30+26*hash(day+573);
 const surfaceTempC=active?Math.max(climate.tempC,30+(peak-30)*Math.sin(Math.PI*(hour-10)/8)):climate.tempC;
 return {selected,active,peakC:peak,surfaceTempC:Math.round(surfaceTempC*10)/10};
}
const unitHash=id=>hash([...id].reduce((a,c)=>Math.imul(a,31)+c.charCodeAt(0)|0,0));
export function advanceThermal(st,hours){
 const c=st.env?.climate;
 if(!c||!Number.isFinite(hours)||hours<=0)return false;
 const units=st.thermal||={};let changed=false;
 for(const s of st.stations||[]){
  const h=unitHash(s.id),trip=53+h*7;
  const unit=units[s.id]||={tempC:c.tempC,tripped:false};
  const cooling=s.cooling==='active'?12:s.cooling==='shade'?6:0;
  const ambient=c.solarHeat?.active?c.solarHeat.surfaceTempC:c.tempC;
  const supplyOff=!!st.weatherDamage?.power?.[s.cellularHostId||s.siteHostId||s.id];
  const target=Math.max(c.tempC,ambient-cooling)+(unit.tripped||supplyOff?0:6);
  unit.tempC=target+(unit.tempC-target)*Math.exp(-hours/(.3+h*.3));
  if(!unit.tripped&&unit.tempC>=trip){unit.tripped=true;changed=true;}
  else if(unit.tripped&&unit.tempC<=trip-8){unit.tripped=false;changed=true;}
 }
 return changed;
}
export const thermalOutageIds=st=>(st.stations||[]).filter(s=>st.thermal?.[s.id]?.tripped).map(s=>s.id);

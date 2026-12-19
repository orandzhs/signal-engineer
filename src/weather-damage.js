import {severeExposure,severeLineExposure} from './severe-weather.js';
// SPDX-License-Identifier: AGPL-3.0-or-later
// Persistent educational ice-loading failures, not engineering reliability rates.
const hash=s=>{let h=0;for(const c of s)h=Math.imul(h,31)+c.charCodeAt(0)|0;return (h>>>0)/4294967296;};
export function advanceWeatherDamage(st,hours){
 const c=st.env?.climate;if(!c||!Number.isFinite(hours)||hours<=0)return false;
 const damage=st.weatherDamage||={power:{},fiber:{},load:{}};
 let changed=false;
 const apply=(type,id,exposed,exposure=0)=>{
  const key=type+':'+id;
  if(!exposed||damage[type][id])return;
  const iceStress=c.icingMm>0?(c.icingMm/8)*(1+c.windMs/30):0;
  const stormStress=c.severeEvent?exposure*(c.severeEvent.kind==='tornado'?30:3):0;
  const stress=iceStress+stormStress;
  damage.load[key]=Math.max(0,(damage.load[key]||0)+(stress>0?stress*hours:-.25*hours));
  if(damage.load[key]>3+hash(key)*6){damage[type][id]={time:st.clock?.timeMs||0,reason:stormStress>0?(c.severeEvent.kind==='tornado'?'Обрыв от смерча':'Обрыв от тайфуна'):'Обрыв от гололёдно-ветровой нагрузки'};changed=true;}
 };
 for(const s of st.stations||[])if(!s.cellularHostId&&!s.siteHostId)apply('power',s.id,s.powerLineType!=='underground',severeExposure(c.severeEvent,s));
 for(const l of st.infrastructure?.links||[])if(l.type==='fiber')apply('fiber',l.id,l.deployment!=='underground',severeLineExposure(c.severeEvent,l.points?.length?l.points:[...(st.stations||[]),...(st.infrastructure?.houses||[])].filter(s=>s.id===l.from||s.id===l.to)));
 return changed;
}
export function powerOutageIds(st){
 const damaged=st.weatherDamage?.power||{};
 return (st.stations||[]).filter(s=>damaged[s.cellularHostId||s.siteHostId||s.id]).map(s=>s.id);
}
export function repairWeatherDamage(st,type,id){
 if(!['power','fiber'].includes(type))return;
 const d=st.weatherDamage;if(!d)return;
 delete d[type][id];d.load[type+':'+id]=0;
}

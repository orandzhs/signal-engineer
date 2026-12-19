import {solarHeatAt} from './thermal.js';
import {severeWeatherAt} from './severe-weather.js';
// SPDX-License-Identifier: AGPL-3.0-or-later
// Coastal Vladivostok baseline, not a forecast or a station-by-station model.
// Monthly humidity/temperature: climate-data.org, 1991–2021 (see README).
export const CLIMATE = [
  [-9.3,62,.10],[-6,63,.12],[-.5,64,.18],[6,74,.26],[10.5,83,.40],[14.5,89,.52],
  [19,91,.57],[20,86,.54],[16,75,.35],[9,65,.25],[0,61,.20],[-7,60,.13],
];
export const WEATHER_NAMES = {typhoon:'Тайфун',tornado:'Смерч',clear:'Ясно',fog:'Морской туман',rain:'Дождь',monsoon:'Муссонный дождь',storm:'Шторм',snow:'Снег',blizzard:'Метель',wetsnow:'Мокрый снег'};
export function winterEpisode(year){
 const enabled=random(year,1947)<.3;
 return {enabled,startMs:Date.UTC(year,11,1)+Math.floor(random(year,472)*85)*86400000,durationHours:24};
}
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
function random(n,salt=0) {let x=(n+salt)|0;x=Math.imul(x^(x>>>16),0x45d9f3b);x=Math.imul(x^(x>>>16),0x45d9f3b);return ((x^(x>>>16))>>>0)/4294967296;}
function baseWeatherAt(timeMs) {
  const d=new Date(timeMs),month=d.getMonth();
  // Local civil blocks do not drift across timezones or lose persistence on reload.
  const day=Math.floor(Date.UTC(d.getFullYear(),month,d.getDate())/86400000);
  const block=day*2+Math.floor(d.getHours()/12),[mean,rh,wetChance]=CLIMATE[month];
  const season=month===11?d.getFullYear():d.getFullYear()-1,episode=winterEpisode(season);
  const civilMs=Date.UTC(d.getFullYear(),month,d.getDate(),d.getHours());
  const mixed=episode.enabled&&civilMs>=episode.startMs&&civilMs<episode.startMs+episode.durationHours*3600000;
  const wet=mixed||random(block,71)<wetChance, summer=month>=5&&month<=8;
  const tempC=mixed?-.5:Math.round((mean+(random(block,5)-.5)*9)*10)/10;
  const severe=wet&&random(block,83)<(summer?.19:.12);
  const kind=mixed?'wetsnow':wet?(tempC < -1?(severe?'blizzard':'snow'):tempC<2?'wetsnow':severe?'storm':summer?'monsoon':'rain'):
    summer&&random(block,97)<.38?'fog':'clear';
  const humidity=Math.round(clamp(rh+(random(block,23)-.5)*12+(wet?6:0),35,99));
  const windMs=Math.round((severe?18+random(block,41)*14:3+random(block,41)*8)*10)/10;
  const precipitation=wet?Math.round((severe?12+random(block,53)*23:kind==='monsoon'?2+random(block,53)*10:.3+random(block,53)*3)*10)/10:0;
  const event=severeWeatherAt(timeMs);
  if(event)return {key:`${block}:${event.id}:${Math.floor(timeMs/900000)}`,kind:event.kind,tempC,humidity:98,windMs:event.windMs,precipitation:event.precipitation,windDirection:'ЮВ',winterMixed:false,severeEvent:event};
  return {key:block,kind,tempC,humidity,windMs,precipitation,windDirection:summer?'ЮВ':'СЗ',winterMixed:mixed};
}
export function weatherAt(timeMs) {
  const c=baseWeatherAt(timeMs), previous=baseWeatherAt(timeMs-12*3600000);
  const change=Math.abs(c.tempC-previous.tempC)/6+Math.abs(c.humidity-previous.humidity)/18+
    (c.kind!==previous.kind?.7:0);
  // A persistent synthetic inversion proxy, not measured refractivity / an ITU model.
  const active=c.humidity>=80 && change>=.8;
  let snowWater=0,ice=0;
  // Reconstruct three days of accumulation; deterministic on reload and calendar jumps.
  for(let back=6;back>=0;back--){const w=baseWeatherAt(timeMs-back*12*3600000);
   const snowFraction=w.kind==='wetsnow'?.5:['snow','blizzard'].includes(w.kind)?1:0;
   snowWater=Math.max(0,snowWater+w.precipitation*snowFraction*12-Math.max(0,w.tempC)*2);
   ice=Math.max(0,ice+(w.winterMixed?w.precipitation*1.2:w.kind==='wetsnow'&&w.tempC<=1?w.precipitation*.25:0)-Math.max(0,w.tempC)*.8);
  }
  c.snowDepthCm=Math.round(Math.min(150,snowWater*.8));
  c.icingMm=Math.round(Math.min(35,ice)*10)/10;
  c.rainMmHour=c.precipitation*(c.kind==='wetsnow'?.5:['rain','monsoon','storm','typhoon','tornado'].includes(c.kind)?1:0);
  c.snowMmHour=Math.max(0,c.precipitation-c.rainMmHour);
  c.precipitationPhase=c.kind==='wetsnow'?'Снег с дождём':['snow','blizzard'].includes(c.kind)?'Сухой снег':c.rainMmHour>0?'Дождь':'Без осадков';
  c.solarHeat=solarHeatAt(timeMs,c);
  c.key=String(c.key)+':heat:'+(c.solarHeat.active?Math.floor(timeMs/3600000):'off');
  c.tropo={active,strength:active?clamp((c.humidity-75)/25*.6+change*.15,0,1):0,change};
  return c;
}
export function tropoEffect(fmt,env={}) {
  const t=env.climate?.tropo;
  if(!t?.active)return {rangeFactor:1,gainDb:0};
  const id=fmt.id||fmt.formatId||'',f=fmt.freqMHz||1800;
  const old=/^(nmt|damps|gsm|cdma|dect)/.test(id)?1:id==='umts2100'?.7:id==='nr3500'?.15:.4;
  const low=clamp((3500-f)/3050,0,1);
  const susceptibility=.65*old+.35*low;
  const rangeFactor=1+.3+.3*susceptibility*clamp(t.strength,0,1);
  // Equivalent range scaling for the regional 35 dB/decade distance budget.
  return {rangeFactor,gainDb:35*Math.log10(rangeFactor)};
}
export function weatherSignature(env={}) {
  return [env.weather,env.climate?.humidity,env.climate?.precipitation,env.climate?.windMs,env.climate?.tempC,env.climate?.icingMm,env.climate?.snowDepthCm,env.climate?.key,env.climate?.tropo?.active,env.climate?.tropo?.strength,env.broadcastNight,env.ionosphereHour].join(':');
}
// Pedagogical excess loss: wet vegetation/radomes + precipitation + wind fading.
// Not ITU rain attenuation: below 6 GHz direct rain/gas absorption is small.
export function weatherLossDb(dKm,freqMHz,env={}) {
  const kind=env.weather||'clear', c=env.climate;
  if(!c)return dKm*(kind==='rain'?.5:kind==='wetsnow'?1:0); // training compatibility
  const f=clamp(freqMHz/1000,.3,6),distance=Math.min(Math.max(dKm,0),20);
  const wet=['rain','monsoon','storm','wetsnow','typhoon','tornado'].includes(kind);
  const snow=['snow','blizzard'].includes(kind);
  const moisture=Math.max(0,c.humidity-65)/35;
  const foliage=moisture*(.08+.16*f)*Math.min(distance,5);
  const rain=wet?(c.precipitation*.0008*f*f*distance+(.4+.45*f)*(kind==='wetsnow'?1.8:1)):0;
  const ice=snow?(.15+.1*f)*(kind==='blizzard'?2:1):0;
  const wind=Math.max(0,c.windMs-12)*.04*Math.sqrt(f);
  const accretion=(c.icingMm||0)*(.015+.025*f)+(c.snowDepthCm||0)*.001*f;
  return foliage+rain+ice+wind+accretion;
}
export function weatherText(c) {
  return `${WEATHER_NAMES[c.kind]} · ${c.tempC>0?'+':''}${c.tempC} °C · RH ${c.humidity}% · ${c.windDirection} ${c.windMs} м/с · ${c.precipitation} мм/ч · ${c.precipitationPhase||''} · снег ${c.snowDepthCm||0} см · лёд ${c.icingMm||0} мм${c.winterMixed?' · ⚠ гололёдная нагрузка':''}${c.severeEvent?' · ⚠ опасный ветер, зона на карте':''}${c.solarHeat?.active?' · на солнце '+c.solarHeat.surfaceTempC+' °C · ⚠ нагрев оборудования':''}${c.tropo?.active?' · Тропо ↑':''}`;
}

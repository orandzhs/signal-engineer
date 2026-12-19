import {test} from 'node:test';
import assert from 'node:assert/strict';
import {severeEpisode,severeWeatherAt,severeExposure,severeLineExposure} from '../src/severe-weather.js';
import {weatherAt} from '../src/weather.js';
import {advanceWeatherDamage,repairWeatherDamage} from '../src/weather-damage.js';
const localTime=utc=>{const d=new Date(utc);return new Date(d.getUTCFullYear(),d.getUTCMonth(),d.getUTCDate(),d.getUTCHours(),d.getUTCMinutes()).getTime();};
test('45 percent per 14-day interval, May–September only, stable through reload',()=>{
 let count=0,total=0;const types=new Set();
 for(let year=2000;year<2200;year++)for(let index=0;index<11;index++){
 const e=severeEpisode(year,index);assert.deepEqual(e,severeEpisode(year,index));total++;count+=e.enabled;types.add(e.kind);
 assert.ok(e.startMs>=Date.UTC(year,4,1)+index*14*86400000);
 assert.ok(e.startMs+e.durationHours*3600000<=Math.min(Date.UTC(year,9,1),Date.UTC(year,4,1)+(index+1)*14*86400000));
 }
 assert.ok(count/total>.41&&count/total<.49);assert.equal(types.size,2);
 for(const month of [0,1,2,3,9,10,11])assert.equal(severeWeatherAt(new Date(2026,month,15).getTime()),null);
 assert.equal(severeEpisode(2026,11),null);
});
test('active storm moves and produces rain instead of snow, disappears at end',()=>{
 for(const kind of ['typhoon','tornado']){
 let e;for(let year=2000;year<2100&&!e;year++)for(let index=0;index<11;index++){const candidate=severeEpisode(year,index);if(candidate.enabled&&candidate.kind===kind){e=candidate;break;}}
 const t=localTime(e.startMs),a=severeWeatherAt(t),b=severeWeatherAt(t+1800000);
 assert.equal(a.kind,kind);assert.notEqual(a.x,b.x);assert.equal(severeWeatherAt(t+e.durationHours*3600000),null);
 const c=weatherAt(t);assert.equal(c.kind,kind);assert.ok(c.rainMmHour>0);assert.equal(c.snowMmHour,0);
 }
});
test('localized wind damages only exposed assets in the footprint and persists after passage',()=>{
 for(const kind of ['typhoon','tornado']){
 const event={kind,x:0,y:0,radiusKm:kind==='typhoon'?100:5};
 assert.equal(severeExposure(event,{x:0,y:0}),1);assert.equal(severeExposure(event,{x:1000,y:0}),0);
 assert.equal(severeLineExposure(event,[{x:-200,y:0},{x:200,y:0}]),1);
 const st={env:{climate:{severeEvent:event,windMs:60,icingMm:0}},stations:[{id:'exposed',x:0,y:0},{id:'far',x:1000,y:0},{id:'safe',x:0,y:0,powerLineType:'underground'}],infrastructure:{links:[{id:'f',type:'fiber',points:[{x:-200,y:0},{x:200,y:0}]},{id:'u',type:'fiber',deployment:'underground',points:[{x:0,y:0}]}]}};
 assert.ok(advanceWeatherDamage(st,kind==='typhoon'?12:1));assert.ok(st.weatherDamage.power.exposed);assert.ok(st.weatherDamage.fiber.f);
 assert.ok(!st.weatherDamage.power.far&&!st.weatherDamage.power.safe&&!st.weatherDamage.fiber.u);
 assert.match(st.weatherDamage.fiber.f.reason,kind==='typhoon'?/тайфуна/:/смерча/);
 delete st.env.climate.severeEvent;advanceWeatherDamage(st,100);assert.ok(st.weatherDamage.fiber.f);
 const restored=JSON.parse(JSON.stringify(st));assert.deepEqual(restored.weatherDamage,st.weatherDamage);
 repairWeatherDamage(st,'fiber','f');assert.ok(!st.weatherDamage.fiber.f);
 }
});

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {weatherAt,winterEpisode,weatherLossDb} from '../src/weather.js';
import {advanceWeatherDamage,powerOutageIds,repairWeatherDamage} from '../src/weather-damage.js';
import {emptyInfrastructure,transportStatus} from '../src/infrastructure.js';
test('winter mixed-precipitation episode is seasonal, repeatable and about 30 percent',()=>{
 let count=0;
 for(let year=1900;year<2900;year++){
 const a=winterEpisode(year);assert.deepEqual(a,winterEpisode(year));count+=a.enabled;
 }
 assert.ok(count>250&&count<350,`selected ${count}/1000 winters`);
 const year=Array.from({length:100},(_,n)=>2000+n).find(y=>winterEpisode(y).enabled);
 const date=new Date(winterEpisode(year).startMs);const t=new Date(date.getUTCFullYear(),date.getUTCMonth(),date.getUTCDate(),6).getTime();
 const c=weatherAt(t);assert.ok(c.winterMixed);assert.equal(c.kind,'wetsnow');assert.ok(c.tempC>=-1&&c.tempC<=1);
 assert.ok(c.rainMmHour>0&&c.snowMmHour>0&&c.icingMm>0);
 assert.ok(c.snowDepthCm>=0);assert.equal(c.rainMmHour+c.snowMmHour,c.precipitation);
});
test('ice loading breaks exposed power/fiber persistently, protects underground assets',()=>{
 const st={stations:[{id:'h'},{id:'g',cellularHostId:'h'},{id:'safe',powerLineType:'underground'}],env:{climate:{icingMm:30,windMs:20}},infrastructure:emptyInfrastructure(),clock:{timeMs:1}};
 st.infrastructure.links=[{id:'air',type:'fiber',from:'core',to:'h'},{id:'buried',type:'fiber',deployment:'underground',from:'core',to:'safe'}];
 assert.ok(advanceWeatherDamage(st,10));assert.ok(st.weatherDamage.power.h);assert.ok(st.weatherDamage.fiber.air);
 assert.ok(!st.weatherDamage.power.safe);assert.ok(!st.weatherDamage.fiber.buried);
 assert.deepEqual(powerOutageIds(st),['h','g']);
 assert.equal(transportStatus(st,{}).links[0].status.ok,false);
 st.env.climate.icingMm=0;advanceWeatherDamage(st,100);assert.ok(st.weatherDamage.power.h);
 const restored=JSON.parse(JSON.stringify(st));assert.deepEqual(powerOutageIds(restored),['h','g']);
 repairWeatherDamage(st,'power','h');repairWeatherDamage(st,'fiber','air');
 assert.deepEqual(powerOutageIds(st),[]);assert.ok(transportStatus(st,{}).links[0].status.ok);
});
test('icing and accumulated snow increase RF loss without requiring high rain absorption',()=>{
 const env={weather:'clear',climate:{humidity:60,windMs:3,precipitation:0,tempC:-5,icingMm:0,snowDepthCm:0}};
 const dry=weatherLossDb(2,900,env);env.climate.icingMm=15;env.climate.snowDepthCm=20;
 assert.ok(weatherLossDb(2,900,env)>dry);
});

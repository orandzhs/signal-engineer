import assert from 'node:assert/strict';
import {weatherAt,weatherLossDb,CLIMATE} from '../src/weather.js';
import {CityTerrain,cityCoord,CITY_NX,CITY_STEP,CITY_BOUNDS} from '../src/city.js';
let winterHumidity=0,summerHumidity=0,winterWet=0,summerWet=0;
const seen=new Set();
for(let year=2000;year<2020;year++)for(let month=0;month<12;month++)for(let day=1;day<=28;day++) {
 const t=new Date(year,month,day,6).getTime(),w=weatherAt(t);seen.add(w.kind);
 assert.deepEqual(w,weatherAt(t));if(!w.severeEvent&&!weatherAt(t+3600000).severeEvent&&!w.solarHeat?.active&&!weatherAt(t+3600000).solarHeat?.active)assert.deepEqual(w,weatherAt(t+3600000));
 assert.ok(w.humidity>=35&&w.humidity<=99);assert.ok(w.windMs>=0&&w.windMs<=(w.severeEvent?60:32));
 assert.ok(w.precipitation>=0&&w.precipitation<=35);
 if(month===0){winterHumidity+=w.humidity;winterWet+=w.precipitation>0;assert.ok(!['rain','monsoon','storm'].includes(w.kind));}
 if(month===6){summerHumidity+=w.humidity;summerWet+=w.precipitation>0;assert.ok(!['snow','blizzard','wetsnow'].includes(w.kind));}
}
assert.ok(summerHumidity>winterHumidity*1.3);assert.ok(summerWet>winterWet*2);
for(const kind of ['storm','snow','blizzard','monsoon','fog','wetsnow'])assert.ok(seen.has(kind),kind);
const calm={weather:'clear',climate:{humidity:60,precipitation:0,windMs:5}};
const storm={weather:'storm',climate:{humidity:98,precipitation:25,windMs:26}};
assert.equal(weatherLossDb(3,900,calm),0);
assert.ok(weatherLossDb(3,3500,storm)>weatherLossDb(3,450,storm));
assert.ok(weatherLossDb(3,900,{weather:'snow',climate:{humidity:70,precipitation:1,windMs:8}})>0);
assert.equal(weatherLossDb(3,900,{weather:'rain'}),1.5);
const terrain=new CityTerrain(),bs={id:'wx',...cityCoord(131.91,43.13),formatId:'umts2100',mastH:30,azimuth:0};
const p={x:5.225,y:2.925};
terrain.evaluate([bs],calm);
const cached=terrain.evaluate([bs],storm),fresh=new CityTerrain().evaluate([bs],storm);
const idx=Math.floor((p.y-CITY_BOUNDS.minY)/CITY_STEP)*CITY_NX+Math.floor((p.x-CITY_BOUNDS.minX)/CITY_STEP);
assert.equal(cached.grid[idx].rsrp,fresh.grid[idx].rsrp);
assert.ok(Math.abs(cached.grid[idx].rsrp-terrain.linkAt(bs,p,storm).rsrp)<1e-9);
const weaker=terrain.linkAt(bs,p,storm).rsrp;
// Same named weather, changed humidity/intensity must invalidate cached loss.
const mild={weather:'storm',climate:{humidity:70,precipitation:5,windMs:15}};
assert.ok(terrain.evaluate([bs],mild).grid[idx].rsrp>weaker);
assert.ok(CLIMATE[6][1]>=89);
console.log('Seasonal climate, persistent fronts, monsoons, snow, storms, frequency loss and RF cache consistency passed');

import assert from 'node:assert/strict';
import {weatherAt,tropoEffect} from '../src/weather.js';
import {CityTerrain,cityCoord, CITY_BOUNDS,CITY_NX,CITY_STEP} from '../src/city.js';
const env={weather:'clear',climate:{humidity:95,precipitation:0,windMs:4,tropo:{active:true,strength:1}}};
const normal={...env,climate:{...env.climate,tropo:{active:false,strength:0}}};
for(const id of ['nmt450','gsm900','umts2100','lte800','nr3500']) {
 const f=id==='nmt450'?450:id==='gsm900'?900:id==='umts2100'?2100:id==='lte800'?800:3500;
 const t=tropoEffect({id,freqMHz:f},env);
 assert.ok(t.rangeFactor>=1.3&&t.rangeFactor<=1.6);
 assert.equal(tropoEffect({id,freqMHz:f},normal).gainDb,0);
}
assert.ok(tropoEffect({id:'gsm1800',freqMHz:1800},env).rangeFactor>tropoEffect({id:'lte1800',freqMHz:1800},env).rangeFactor);
assert.ok(tropoEffect({id:'lte450',freqMHz:450},env).rangeFactor>tropoEffect({id:'lte2600',freqMHz:2600},env).rangeFactor);
let active=0,inactive=0;
for(let month=0;month<12;month++)for(let day=1;day<=28;day++) {
 const t=new Date(2000,month,day).getTime(),c=weatherAt(t);
 assert.deepEqual(c,weatherAt(t));
 if(c.tropo.active){active++;assert.ok(c.humidity>=80&&c.tropo.change>=.8);}else inactive++;
 if(c.humidity<80)assert.equal(c.tropo.active,false);
}
assert.ok(active>0&&inactive>0);
const terrain=new CityTerrain(),bs={id:'tropo',...cityCoord(131.91,43.13),formatId:'gsm900',mastH:30,azimuth:0};
const p={x:5.225,y:2.925};
const baseline=terrain.linkAt(bs,p,normal);
const boosted=terrain.linkAt(bs,p,env);
assert.ok(boosted.rsrp>baseline.rsrp);
assert.equal(boosted.diffLoss,baseline.diffLoss); // no magic removal of terrain
terrain.evaluate([bs],normal);
const ev=terrain.evaluate([bs],env),fresh=new CityTerrain().evaluate([bs],env);
const idx=Math.floor((p.y-CITY_BOUNDS.minY)/CITY_STEP)*CITY_NX+Math.floor((p.x-CITY_BOUNDS.minX)/CITY_STEP);
assert.equal(ev.grid[idx].rsrp,fresh.grid[idx].rsrp);
assert.ok(Math.abs(ev.grid[idx].rsrp-boosted.rsrp)<1e-8);
assert.equal(terrain.evaluate([bs],normal).grid[idx].rsrp, new CityTerrain().evaluate([bs],normal).grid[idx].rsrp);
console.log('Tropo humidity/front trigger, 30–60% range, generation/band sensitivity and reversible RF cache passed');

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {solarHeatAt,advanceThermal,thermalOutageIds} from '../src/thermal.js';
import {CityTerrain,cityCoord} from '../src/city.js';
const dry={tempC:22,precipitation:0};
test('summer day heat lottery is reproducible, about 65%, surface remains 30–56 C',()=>{
 let hits=0,total=0;
 for(let year=2000;year<2030;year++)for(let day=1;day<=28;day++){
 const t=new Date(year,6,day,14).getTime(),h=solarHeatAt(t,dry);total++;hits+=h.active;
 assert.deepEqual(h,solarHeatAt(t,dry));if(h.active)assert.ok(h.surfaceTempC>=30&&h.surfaceTempC<=56);
 assert.ok(!solarHeatAt(new Date(year,6,day,23).getTime(),dry).active);
 assert.ok(!solarHeatAt(t,{...dry,precipitation:1}).active);
 assert.ok(!solarHeatAt(t,{...dry,severeEvent:{}}).active);
 }
 assert.ok(hits/total>.60&&hits/total<.70);
 for(const month of [0,1,2,3,4,8,9,10,11])assert.ok(!solarHeatAt(new Date(2026,month,15,14).getTime(),dry).active);
});
test('equipment warms gradually, trips individually and automatically cools and restarts',()=>{
 const st={stations:[{id:'radio'},{id:'cooled',cooling:'active'}],env:{climate:{tempC:25,solarHeat:{active:true,surfaceTempC:56}}}};
 assert.equal(advanceThermal(st,0),false);
 advanceThermal(st,.01);assert.deepEqual(thermalOutageIds(st),[]);
 advanceThermal(st,2);assert.ok(st.thermal.radio.tripped);assert.ok(!st.thermal.cooled.tripped);
 assert.deepEqual(thermalOutageIds(st),['radio']);
 const saved=JSON.parse(JSON.stringify(st));assert.deepEqual(thermalOutageIds(saved),['radio']);
 st.env.climate={tempC:18,solarHeat:{active:false,surfaceTempC:18}};
 assert.ok(advanceThermal(st,2));assert.deepEqual(thermalOutageIds(st),[]);
});
test('thermal outage disables station and explains reason in regional evaluation',()=>{
 const terrain=new CityTerrain(),p=cityCoord(131.91,43.13),s={...p,id:'hot',formatId:'lte800',mastH:30};
 terrain.evaluate([s],{thermalOutageIds:['hot']});assert.equal(s.online,false);assert.match(s.backhaul.reason,/перегрев/);
 terrain.evaluate([s],{thermalOutageIds:[]});assert.equal(s.online,true);
});

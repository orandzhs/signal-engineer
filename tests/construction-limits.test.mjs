import test from 'node:test';
import assert from 'node:assert/strict';
import {finishFiberDraft,fiberConstructionCost} from '../src/fiber-editor.js';
import {broadcastFormat,broadcastPowerLimitKw,enforceBroadcastPowerLimits} from '../src/broadcast.js';
function fiber(length){return {city:true,stations:[{id:'a',x:0,y:0},{id:'b',x:length,y:0}],infrastructure:{links:[],terminals:[],houses:[]},infraDraft:{id:'test',type:'fiber',from:'a',to:'b',points:[{x:0,y:0}]}};}
test('20 km fiber land limit is inclusive and rejected routes stay editable',()=>{
 const terrain={isWater:()=>false};
 assert.equal(finishFiberDraft(fiber(20),terrain).cost,20000);
 const st=fiber(20.1);assert.throws(()=>finishFiberDraft(st,terrain),/20 км/);
 assert.ok(st.infraDraft);assert.equal(st.infrastructure.links.length,0);
 const bends=fiber(10);bends.infraDraft.points.push({x:0,y:15});
 assert.throws(()=>finishFiberDraft(bends,terrain),/20 км/);
});
test('marine fiber is exempt by water distance, with a fivefold cost per kilometre',()=>{
 const sea=finishFiberDraft(fiber(50),{isWater:()=>true});
 assert.equal(sea.cost,250000);assert.equal(sea.landKm,0);
 const mixed=finishFiberDraft(fiber(40),{isWater:x=>x>10});
 assert.ok(Math.abs(mixed.landKm-10)<1e-8);assert.equal(mixed.cost,160000);
 assert.equal(fiberConstructionCost({landKm:5,waterKm:1}),10000);
 const sandbox=fiber(25);sandbox.fullSandbox=true;
 assert.throws(()=>finishFiberDraft(sandbox,{isWater:()=>false}),/20 км/);
});
test('broadcast TV and FM power cap is 5 kW, not applied to sandbox or sub-30 MHz',()=>{
 const state={broadcast:true};
 for(const id of ['bc-fm','bc-pal','bc-dvbt2','bc-isdbt']){
  const fmt=broadcastFormat(id);assert.equal(broadcastPowerLimitKw(state,fmt),5);
  assert.equal(broadcastPowerLimitKw({...state,fullSandbox:true},fmt),100);
 }
 for(const id of ['bc-sw-am','bc-mw-drm','bc-lw-am'])assert.equal(broadcastPowerLimitKw(state,broadcastFormat(id)),100);
 state.stations=[{formatId:'bc-fm',freqMHz:100,powerDbm:80},{formatId:'bc-sw-am',freqMHz:10,powerDbm:80}];
 enforceBroadcastPowerLimits(state);
 assert.ok(Math.abs(state.stations[0].powerDbm-(60+10*Math.log10(5)))<1e-10);
 assert.equal(state.stations[1].powerDbm,80);
});

import assert from 'node:assert/strict';
import { cityCoord, REGION_STAGES, REGION_MAX_STATIONS, regionFunding, regionGoalDone } from '../src/city.js';
import { STREET_TOWNS, normalizeStreets, streetQuery } from '../src/streets.js';
assert.equal(REGION_STAGES.length,12);
assert.deepEqual(REGION_STAGES.filter(s=>s.type==='coverage').map(s=>s.coverage),[1,5,10,15,20,25,30,35,40]);
for(let i=0;i<REGION_STAGES.length;i++) {
  const stage=REGION_STAGES[i];
  if(stage.type!=='coverage')continue;
  assert.equal(regionGoalDone(i,[],{covPct:stage.coverage-.01}),false);
  assert.equal(regionGoalDone(i,[],{covPct:stage.coverage}),true);
}
assert.equal(REGION_MAX_STATIONS,512);
assert.ok(regionFunding(11)>=REGION_MAX_STATIONS*415000,'Budget must allow the full regional site limit');
assert.equal(STREET_TOWNS.length,12);
const t=STREET_TOWNS[0],query=streetQuery(t);
assert.ok(query.includes('[out:json]')&&query.includes('out geom'));
assert.ok(!query.includes('http'));
const geometry=[{lon:t.lon,lat:t.lat},{lon:t.lon+.01,lat:t.lat+.01}];
const result=normalizeStreets({elements:[{type:'way',id:1,geometry},{type:'way',id:1,geometry},{type:'node',id:3,geometry},{type:'way',id:4,geometry:[{lon:NaN,lat:43},{lon:132,lat:43}]}]},t);
assert.equal(result.length,1);
assert.deepEqual(result[0],[[t.lon,t.lat],[131.961,43.807]]);
assert.throws(()=>normalizeStreets({remark:'timeout',elements:[]},t));
assert.throws(()=>normalizeStreets({elements:[]},t));
assert.throws(()=>normalizeStreets({},t));
assert.throws(()=>normalizeStreets({elements:[{type:'way',id:1,geometry:[{lon:0,lat:0},{lon:1,lat:1}]}]},t));
console.log('Campaign percentage boundaries, rollout budget and OSM normalization checks passed');

// Networks above the previous 40-site cap must survive reload; old completion
// flags must not silently complete the new 40% campaign.
globalThis.document = {addEventListener(){}};
const { Game } = await import('../src/game.js');
let saved = {stage:11,complete:true,stations:Array.from({length:60},(_,i)=>({...cityCoord(131.951+i*.0001,43.797),mastH:30,formatId:'lte800'}))};
globalThis.localStorage = {getItem(){return JSON.stringify(saved);}};
const game = {state:{retro:false,stations:[]},terrain:{isWater(){return false;}},makeStation(x,y,opts){return {id:`s${this.state.stations.length}`,x,y,...opts};}};
Game.prototype._loadCityStations.call(game);
assert.equal(game.state.stations.length,60);
assert.equal(game.state.regionStage,11);
assert.equal(game.state.regionComplete,false);
saved={...saved,campaignVersion:2};game.state.stations=[];
Game.prototype._loadCityStations.call(game);
assert.equal(game.state.regionComplete,true);
delete globalThis.localStorage;

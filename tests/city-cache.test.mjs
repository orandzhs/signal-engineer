import test from 'node:test';
import assert from 'node:assert/strict';
import {CityTerrain,cityCoord} from '../src/city.js';
import {weatherSignature} from '../src/weather.js';
function fixture(){
 const terrain=Object.assign(Object.create(CityTerrain.prototype),{height:()=>0,isWater:()=>true,cityCells:new Uint8Array([1,1,1,1]),landCount:4});
 terrain.clearCoverage();
 const origin=cityCoord(137,45);
 const stations=[0,1].map(i=>({...origin,id:`s${i}`,x:origin.x+i,formatId:'bc-mw-drm',freqMHz:.999,powerDbm:60,mastH:60,azimuth:0}));
 terrain._field=function(s,env){
  let field=this.fields.get(s);
  if(!field){
   const link=this.linkAt(s,{x:origin.x+5,y:origin.y},env,{grid:true});
   field={station:s,cells:[0,1,2,3].map(idx=>({idx,link})),contextCells:[{idx:0,link}],azimuth:s.azimuth,weather:weatherSignature(env)};
   this.fields.set(s,field);
  }
  return field;
 };
 return {terrain,stations};
}
test('unchanged regional evaluation reuses reception grids and render revision',()=>{
 const {terrain,stations}=fixture(),a=terrain.evaluate(stations,{}),b=terrain.evaluate(stations,{});
 assert.equal(a.grid,b.grid);assert.equal(a.contextGrid,b.contextGrid);assert.equal(a.revision,b.revision);
 assert.equal(a.grid[0],a.grid[1]); // identical overlapping path tuples share reception
 assert.equal(a.grid[0].link.bsId,'s1');
});
test('weather update preserves coarse path sharing and matches a fresh evaluation',()=>{
 const {terrain,stations}=fixture(),a=terrain.evaluate(stations,{}),b=terrain.evaluate(stations,{broadcastNight:true});
 assert.notEqual(a.revision,b.revision);assert.equal(b.grid[0],b.grid[3]);
 for(const s of stations){const f=terrain.fields.get(s);assert.equal(f.cells[0].link,f.cells[3].link);assert.equal(f.cells[0].link,f.contextCells[0].link);}
 const fresh=fixture(),expected=fresh.terrain.evaluate(fresh.stations,{broadcastNight:true});
 assert.deepEqual(b.grid,expected.grid);assert.deepEqual(b.contextGrid,expected.contextGrid);
 assert.equal(b.coveredKm2,expected.coveredKm2);
});
test('single-site rotation and outage invalidate the affected regional results',()=>{
 const {terrain,stations}=fixture();terrain.evaluate(stations,{});
 stations[0].azimuth=35;
 const partial=terrain.evaluate(stations,{});terrain.network=null;
 const rebuilt=terrain.evaluate(stations,{});assert.deepEqual(partial.grid,rebuilt.grid);
 const outage=terrain.evaluate(stations,{powerOutageIds:['s1']});
 assert.equal(outage.grid[0].link.bsId,'s0');
 const empty=terrain.evaluate(stations,{powerOutageIds:['s0','s1']});
 assert.equal(empty.indices.length,0);assert.equal(empty.coveredKm2,0);
});

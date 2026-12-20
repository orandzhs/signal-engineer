import {test} from 'node:test';
import assert from 'node:assert/strict';
import {cityCoord,isPrimorye,contextRegionAt,CONTEXT_BOUNDS,REGION_CONTEXT,FORBIDDEN_BUILD_CURSOR} from '../src/region-geography.js';
import {CITY_BOUNDS,CITY_NX,CITY_STEP,CityTerrain} from '../src/city.js';
import {MapView} from '../src/mapview.js';
const neighbours=[['Китай',130.36,42.86],['КНДР',130.3,42.25],['Хабаровский край',135.07,48.48],['Сахалин',142.73,46.96]];
test('north and south of Primorye are buildable, but visible neighbours are read-only',()=>{
 for(const [lon,lat] of [[131.885,43.115],[136.609,45.05],[138.326,46.543],[134.727,46.476],[133.737,45.931]]){
  const p=cityCoord(lon,lat);assert.ok(isPrimorye(p.x,p.y));
  assert.ok(p.x>=CITY_BOUNDS.minX&&p.x<=CITY_BOUNDS.maxX&&p.y>=CITY_BOUNDS.minY&&p.y<=CITY_BOUNDS.maxY);
 }
 for(const [name,lon,lat] of neighbours){
  const p=cityCoord(lon,lat);assert.equal(isPrimorye(p.x,p.y),false,name);
  assert.equal(contextRegionAt(p.x,p.y)?.name,name);
  assert.ok(p.x>=CONTEXT_BOUNDS.minX&&p.x<=CONTEXT_BOUNDS.maxX&&p.y>=CONTEXT_BOUNDS.minY&&p.y<=CONTEXT_BOUNDS.maxY);
 }
 assert.equal(isPrimorye(NaN,0),false);
 assert.ok(FORBIDDEN_BUILD_CURSOR.includes('not-allowed'));
});
test('overview camera fits the full geographic context',()=>{
 const view=Object.create(MapView.prototype);view.viewport={w:1100,h:700};view.showCity();
 for(const x of [CONTEXT_BOUNDS.minX,CONTEXT_BOUNDS.maxX])for(const y of [CONTEXT_BOUNDS.minY,CONTEXT_BOUNDS.maxY]){
  const p=view.toScreen(x,y);assert.ok(p.x>=0&&p.x<=1100);assert.ok(p.y>=0&&p.y<=700);
 }
});
test('all four neighbours have actual polygon geometry',()=>{
 for(const r of REGION_CONTEXT)assert.ok(r.geometry.coordinates.length);
 assert.equal(REGION_CONTEXT.length,5);
});
test('native SRTM remains aligned and expanded northern coverage is finite with explicit DEM limits',()=>{
 const t=new CityTerrain(),south=cityCoord(131.91,43.13),north=cityCoord(136.609,45.05);
 assert.ok(t.hasElevation(south.x,south.y));assert.equal(t.hasElevation(north.x,north.y),true);assert.equal(t.hasDetailedElevation(north.x,north.y),false);
 assert.ok(Math.abs(t.height(south.x,south.y)-36)<2);
 assert.ok(t.height(north.x,north.y)>0);
 const k=Math.floor((north.y-CITY_BOUNDS.minY)/CITY_STEP)*CITY_NX+Math.floor((north.x-CITY_BOUNDS.minX)/CITY_STEP);
 assert.equal(t.cityCells[k],1);
 const ev=t.evaluate([{id:'north',name:'Терней',...north,formatId:'lte1800',mastH:30,azimuth:0}]);
 assert.ok(ev.indices.length>0);assert.ok(Number.isFinite(ev.coveredKm2));
});
test('actual placement handler blocks every neighbouring territory in every regional mode',async()=>{
 globalThis.document={addEventListener(){},getElementById(){return null;}};
 const {Game}=await import('../src/game.js');
 for(const extra of [{},{retro:true},{broadcast:true},{fullSandbox:true}])for(const [name,lon,lat] of neighbours){
  const p=cityCoord(lon,lat);let placements=0;
  const game={state:{city:true,...extra,stations:[],mapTool:'place'},
   mapView:{pick:()=>({type:'ground',wx:p.x,wy:p.y})},terrain:{isWater:()=>false},
   makeStation(){placements++;},recompute(){throw Error('must not recompute');}};
  Game.prototype._handleCityClick.call(game,0,0);
  assert.equal(placements,0,name);
 }
});

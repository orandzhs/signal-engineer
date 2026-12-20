import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {REGION_ROAD_TILES,STREET_TOWNS,streetQuery,normalizeStreetData,mergeStreetRecords,readStreetCache} from '../src/streets.js';
import {cityCoord,isPrimorye} from '../src/region-geography.js';

test('bounded road requests cover the whole region, including northern coast and islands',()=>{
 assert.equal(REGION_ROAD_TILES.length,38);
 for(let lon=130.35;lon<139.3;lon+=.09)for(let lat=42.2;lat<48.7;lat+=.09){
  const p=cityCoord(lon,lat);if(!isPrimorye(p.x,p.y))continue;
  assert.ok(REGION_ROAD_TILES.some(({bounds:b})=>lon>=b.west&&lon<=b.east&&lat>=b.south&&lat<=b.north),`${lon},${lat}`);
 }
 const north=REGION_ROAD_TILES.at(-1),query=streetQuery(north);
 assert.ok(query.includes('48.000000,138.000000,49.000000,139.000000'));
 assert.match(query,/\|track\|road/);assert.match(query,/out geom/);
 assert.ok(!query.includes('http')); // no external URL or private location in query
});
test('regional normalization keeps empty tiles and clips long intercity ways across tile boundaries',()=>{
 const tile=REGION_ROAD_TILES.at(-1),b=tile.bounds;
 assert.deepEqual(normalizeStreetData({elements:[]},tile),{lines:[],wayIds:[],majorLines:[]});
 const road={type:'way',id:12,tags:{highway:'primary'},geometry:[{lon:b.west-1,lat:b.south+.5},{lon:b.east+1,lat:b.south+.5}]};
 const result=normalizeStreetData({elements:[road,road]},tile);
 assert.deepEqual(result.lines,[[[b.west,b.south+.5],[b.east,b.south+.5]]]);
 assert.deepEqual(result.majorLines,result.lines);assert.deepEqual(result.wayIds,[12]);
 assert.throws(()=>normalizeStreetData({remark:'timeout',elements:[]},tile),/не завершил/);
 assert.throws(()=>normalizeStreetData({elements:[]},STREET_TOWNS[0]),/не получены/);
});
test('merging road caches deduplicates shared geometry and promotes major roads for overview rendering',()=>{
 const line=[[138.1,48.1],[138.2,48.2]],local=[[138.2,48.2],[138.3,48.3]];
 const result=mergeStreetRecords([{lines:[line,local]},{lines:[line],majorLines:[line]}]);
 assert.deepEqual(result.majorRoads,[line]);assert.deepEqual(result.streets,[local]);
 const map=readFileSync(new URL('../src/mapview.js',import.meta.url),'utf8');
 assert.ok(map.includes('...(this.extraRegionRoads||[])'));
});
function cacheMock(records){
 return {open(){const request={};queueMicrotask(()=>{request.result={close(){},transaction(){const tx={};tx.objectStore=()=>({put(value){const req={result:value.id};queueMicrotask(()=>{records.set(value.id,structuredClone(value));tx.oncomplete();});return req;},getAll(){const req={result:structuredClone([...records.values()])};queueMicrotask(()=>tx.oncomplete());return req;}});return tx;}};request.onsuccess();});return request;}};
}
test('region downloads cache each tile and resume after cancellation, including north and empty tiles',async()=>{
 const previous={fetch:globalThis.fetch,indexedDB:globalThis.indexedDB,document:globalThis.document};
 const records=new Map();let calls=0;
 globalThis.indexedDB=cacheMock(records);
 globalThis.document={addEventListener(){}};
 globalThis.fetch=async(url,options)=>{
  assert.equal(options.credentials,'omit');assert.equal(options.referrerPolicy,'no-referrer');calls++;
  const match=options.body.get('data').match(/\(([-\d.,]+)\);out/),[south,west]=match[1].split(',').map(Number);
  const elements=calls%3===0?[]:[{type:'way',id:calls,tags:{highway:'primary'},geometry:[{lon:west+.4,lat:south+.4},{lon:west+.5,lat:south+.5}]}];
  return {ok:true,text:async()=>JSON.stringify({elements})};
 };
 try{
  const {Game}=await import('../src/game.js');
  const game={streetRecords:[],streetCacheReady:Promise.resolve(),state:{city:true},renderTools(){},_refreshStreetPaths(){if(this.streetRecords.length===2)this.streetAbort.abort();}};
  await Game.prototype.downloadRegionalStreets.call(game,'region');
  assert.equal(calls,2);assert.equal(records.size,2);assert.match(game.streetStatus,/отменена/);assert.equal(game.streetAbort,null);
  game.streetRecords=await readStreetCache();game._refreshStreetPaths=()=>{};
  await Game.prototype.downloadRegionalStreets.call(game,'region');
  assert.equal(calls,38);assert.equal(records.size,38);assert.match(game.streetStatus,/всего края.*офлайн/);
  const restored=await readStreetCache();assert.equal(restored.length,38);
  assert.ok(restored.some(r=>r.id===REGION_ROAD_TILES.at(-1).id));assert.ok(restored.some(r=>r.lines.length===0));
  await Game.prototype.downloadRegionalStreets.call(game,'region');assert.equal(calls,38);
 }finally{Object.assign(globalThis,previous);}
});

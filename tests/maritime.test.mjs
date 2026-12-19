import {test} from 'node:test';
import assert from 'node:assert/strict';
import {CIVIL_PORTS,CIVIL_SHIPS,buildSeaRoute,seaSegmentClear,shipsAt} from '../src/maritime.js';
import {CityTerrain} from '../src/city.js';
import {AIRPORTS,flightsAt} from '../src/aviation.js';
test('Ussuriysk sports aerodrome uses actual Baranovskiy coordinates and civil An-2',()=>{
 const a=AIRPORTS.find(a=>a.id==='RU-0539');assert.equal(a.lat,43.751678);assert.equal(a.lon,132.007553);
 assert.ok(a.sport);assert.ok(flightsAt(100).some(p=>p.model==='an2'&&p.destination.includes('Уссурийск')));
});
test('civil ports have water-only departure routes and periodic merchant traffic',()=>{
 const terrain=new CityTerrain(),wet=(x,y)=>terrain.isWater(x,y);
 const routes=CIVIL_PORTS.map(port=>({port,path:buildSeaRoute(port,wet)}));
 assert.equal(routes.length,6);assert.ok(routes.find(r=>r.port.id==='vladivostok').path.length>2);
 assert.ok(CIVIL_SHIPS.every(s=>!s.name.includes('военн')));
 for(const {path} of routes)for(let n=1;n<path.length;n++)assert.ok(seaSegmentClear(path[n-1],path[n],wet));
 let count=0;
 for(let seconds=0;seconds<30000;seconds+=200){
 const ships=shipsAt(seconds,routes,wet);count+=ships.length;
 for(const s of ships){assert.ok(wet(s.x,s.y));assert.ok(Number.isFinite(s.heading));}
 assert.deepEqual(ships,shipsAt(seconds,routes,wet));
 }
 assert.ok(count>0);assert.deepEqual(shipsAt(0,[]),[]);
 const one=[routes[0]];assert.equal(shipsAt(0,one).length,0);assert.ok(shipsAt(1000,one).length>0);
});
test('unreachable ports never spawn land-crossing routes',()=>{
 assert.deepEqual(buildSeaRoute(CIVIL_PORTS[0],()=>false),[]);
 assert.equal(seaSegmentClear({x:0,y:0},{x:2,y:0},x=>x<.9||x>1.1),false);
});

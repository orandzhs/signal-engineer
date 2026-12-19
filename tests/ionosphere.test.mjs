import {test} from 'node:test';
import assert from 'node:assert/strict';
import {shortwavePropagation as hf,hopGeometry,ionosphereState} from '../src/ionosphere.js';
test('spherical ray geometry and day/night layers',()=>{
 assert.ok(hopGeometry(260,10).distanceKm>hopGeometry(260,70).distanceKm);
 assert.ok(hopGeometry(300,30).pathKm>hopGeometry(300,30).distanceKm);
 assert.ok(ionosphereState(false).dAbsorption>ionosphereState(true).dAbsorption);
 assert.ok(ionosphereState(false).layers.length>ionosphereState(true).layers.length);
});
test('skip zone separates local groundwave and F-layer return',()=>{
 const p=d=>hf({frequencyMHz:10,distanceKm:d});
 assert.equal(p(20).dominant,'ground');assert.ok(p(500).deadZone);
 assert.equal(p(1000).dominant,'F2');assert.ok(p(1000).levelDbm>p(500).levelDbm+30);
 assert.ok(p(1000).firstHopKm>500);
});
test('low-frequency NVIS differs from higher-frequency skip and night MUF',()=>{
 const p=(frequencyMHz,night=false)=>hf({frequencyMHz,distanceKm:200,night});
 assert.ok(p(3.5).firstHopKm<p(10).firstHopKm);
 assert.ok(p(10,true).firstHopKm>p(10,false).firstHopKm);
 assert.equal(p(30,true).firstHopKm,null);
});
test('all paths remain finite, including escaped rays and distant groundwave',()=>{
 for(const night of [true,false])for(const frequencyMHz of [3,7,10,20,30])for(const distanceKm of [0,20,200,500,2000,8000]){
 const x=hf({night,frequencyMHz,distanceKm});assert.ok(Number.isFinite(x.levelDbm));assert.ok(x.hops>=0&&x.hops<=3);
 }
 assert.throws(()=>hf({frequencyMHz:100,distanceKm:20}));
});
test('regional link budget uses skywave beyond groundwave range',async()=>{
 const {CityTerrain,cityCoord}=await import('../src/city.js');
 const terrain=new CityTerrain(),p=cityCoord(131.91,43.13);
 const station={...p,id:'hf',formatId:'bc-sw-am',freqMHz:10,powerDbm:60,mastH:60,hfElevationDeg:35};
 const link=terrain.linkAt(station,{x:p.x+500,y:p.y},{broadcastNight:false});
 assert.ok(link.ionosphere.deadZone);assert.ok(Number.isFinite(link.rsrp));
 const night=terrain.linkAt(station,{x:p.x+500,y:p.y},{broadcastNight:true});
 assert.notEqual(link.ionosphere.firstHopKm,night.ionosphere.firstHopKm);
 const fm=terrain.linkAt({...station,formatId:'bc-fm',freqMHz:100},{x:p.x+2,y:p.y},{});
 assert.equal(fm.ionosphere,null);
});

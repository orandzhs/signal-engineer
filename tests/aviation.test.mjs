import {test} from 'node:test';
import assert from 'node:assert/strict';
import {AIRPORTS,AIRCRAFT_MODELS,flightsAt,aircraftScatter} from '../src/aviation.js';
test('explicit civilian airport allowlist and era-appropriate civil aircraft',()=>{
 assert.equal(AIRPORTS.length,8);assert.ok(AIRPORTS.find(a=>a.id==='VVO').joint);
 assert.ok(!AIRPORTS.some(a=>/Углов|Центральная|Воздвиж/.test(a.name)));
 assert.ok(flightsAt(0,true).some(a=>a.model==='tu154'));assert.ok(flightsAt(0,false).some(a=>a.model==='b777'));
 assert.ok(!flightsAt(0,false).some(a=>a.model==='tu154'));
 assert.deepEqual(flightsAt(100,false),flightsAt(100,false));
 for(const t of [0,100,1000,5000])for(const a of flightsAt(t)){
 assert.ok(Number.isFinite(a.x)&&Number.isFinite(a.y)&&a.altitudeKm>0);
 assert.ok(a.altitudeKm<=AIRCRAFT_MODELS[a.model].altitudeKm);
 }
});
test('aircraft scatter respects horizon, frequency range and bounded signed fading',()=>{
 const tx={x:0,y:0},rx={x:40,y:0},a={x:20,y:0,altitudeKm:10,rcs:50,vx:.2,vy:0};
 const base={tx,rx,frequencyMHz:100,planes:[a]};
 assert.equal(aircraftScatter({...base,planes:[]}).gainDb,0);
 for(const frequencyMHz of [1,10,20,10000])assert.equal(aircraftScatter({...base,frequencyMHz}).count,0);
 assert.equal(aircraftScatter({...base,planes:[{...a,x:5000}]}).count,0);
 const values=Array.from({length:20},(_,seconds)=>aircraftScatter({...base,seconds}));
 assert.ok(values.every(v=>v.count===1&&v.gainDb>=-5&&v.gainDb<=3&&Number.isFinite(v.dopplerHz)));
 assert.ok(values.some(v=>v.gainDb<0)&&values.some(v=>v.gainDb>0));
});

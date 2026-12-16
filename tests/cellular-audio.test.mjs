import {test} from 'node:test';
import assert from 'node:assert/strict';
import {cellularActivity,synthesizeCellularMonitor} from '../src/cellular-audio.js';
test('FDD is continuous and example NR TDD separates downlink and uplink',()=>{
 for(const t of [0,.001,.0038,.0048])assert.equal(cellularActivity('umts',t),1);
 assert.ok(cellularActivity('lte',.0008)>0);
 assert.equal(cellularActivity('nr',.001),1);
 assert.ok(cellularActivity('nr',.0045)<.05);
 assert.equal(cellularActivity('nr',.006),cellularActivity('nr',.001));
});
test('AM detection exposes NR TDD power gaps at real-time cadence',()=>{
 const pcm=synthesizeCellularMonitor('nr',48000,.1);
 const mean=(start,end)=>{const a=pcm.slice(Math.floor(start*48000),Math.floor(end*48000));return a.reduce((s,x)=>s+x,0)/a.length;};
 // AC coupling makes a quiet RF interval negative, not silent audio.
 assert.ok(mean(.051,.053)-mean(.0545,.0549)>.1);
});

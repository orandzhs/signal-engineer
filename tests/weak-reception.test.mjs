import test from 'node:test';
import assert from 'node:assert/strict';
import {regionalHeatColor} from '../src/mapview.js';
import {rxProfileOf,weakSignalGain} from '../src/audio.js';
test('coverage edge fades to transparent instead of a hard coloured disk',()=>{
 const cell=rsrp=>({rsrp,sinr:5,link:{minRsrp:-108}});
 assert.equal(regionalHeatColor(cell(-114),'coverage'),null);
 assert.equal(regionalHeatColor(cell(-113),'coverage')[3],0);
 assert.ok(regionalHeatColor(cell(-112),'coverage')[3]<20);
 assert.ok(regionalHeatColor(cell(-108),'coverage')[3]>regionalHeatColor(cell(-112),'coverage')[3]);
 assert.equal(regionalHeatColor(null,'coverage'),null);
});
test('weak tuned carriers retain a fading audible signature, without overriding explicit squelch',()=>{
 assert.equal(rxProfileOf({kind:'gsm'},-118),'gsm');
 assert.equal(rxProfileOf({kind:'gsm'},-118,-99),'noise');
 assert.equal(rxProfileOf({kind:'gsm'},-130),'noise');
 assert.equal(rxProfileOf(null,-118),'noise');
 assert.ok(weakSignalGain(-118)>0&&weakSignalGain(-118)<weakSignalGain(-105));
 assert.equal(weakSignalGain(-128),0);assert.equal(weakSignalGain(-90),1);
});

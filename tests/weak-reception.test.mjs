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
test('broadcast green requires level and SINR reserve and excludes substantial diffraction',()=>{
 const cell=(formatId,rsrp,sinr,diffLoss=0)=>({rsrp,sinr,link:{broadcast:true,formatId,minRsrp:-105,diffLoss}});
 const green=c=>{const [r,g,b]=regionalHeatColor(c,'coverage');return g>r&&g>b;};
 assert.equal(green(cell('bc-secam',-90,40)),false); // insufficient level reserve
 assert.equal(green(cell('bc-secam',-70,15)),false); // strong but noisy
 assert.equal(green(cell('bc-secam',-70,35,20)),false); // coastal ridge shadow
 assert.equal(green(cell('bc-secam',-70,35)),true);
 assert.equal(green(cell('bc-fm',-70,29)),false);
 assert.equal(green(cell('bc-fm',-70,35)),true);
 assert.equal(green(cell('bc-dvbt2',-70,20)),false); // decoded, but not robust
 assert.equal(green(cell('bc-dvbt2',-70,25)),true);
 for(const mode of ['coverage','quality'])assert.deepEqual(regionalHeatColor(cell('bc-fm',-70,15),mode),regionalHeatColor(cell('bc-fm',-70,15),'coverage'));
 assert.ok(regionalHeatColor(cell('bc-fm',-60,50),'coverage')[3]<=105);
});
test('cellular green needs signal reserve and SINR and is restrained in shadow',()=>{
 const cell=(rsrp,sinr,diffLoss=0)=>({rsrp,sinr,link:{formatId:'gsm900',minRsrp:-108,diffLoss}});
 const green=c=>{const [r,g]=regionalHeatColor(c,'coverage');return g>r;};
 assert.equal(green(cell(-105,20)),false);
 assert.equal(green(cell(-85,0)),false);
 assert.equal(green(cell(-85,20,15)),false);
 assert.equal(green(cell(-85,20)),true);
 assert.ok(regionalHeatColor(cell(-85,20),'coverage')[3]<=98);
});

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {SIGNAL_AUDIO_PROFILES,synthesizeSignature,signalAudioProfile} from '../src/signal-audio.js';
import {formatById} from '../src/data.js';
test('signatures are deterministic, bounded, finite, faded across sample rates',()=>{
 for(const rate of [8000,22050,48000])for(const profile of SIGNAL_AUDIO_PROFILES){
  const a=synthesizeSignature(profile,rate,.1),b=synthesizeSignature(profile,rate,.1);
  assert.equal(a.length,rate/10);assert.deepEqual(a,b);assert.ok(a[0]===0);assert.ok(a.at(-1)===0);
  assert.ok(a.every(x=>Number.isFinite(x)&&Math.abs(x)<=.81));assert.ok(a.some(x=>Math.abs(x)>.001));
 }
});
test('broadcast routes distinguish raster, radio and digital television',()=>{
 for(const [id,profile] of [['pal','tv-pal'],['secam','tv-secam'],['ntsc','tv-ntsc'],['dvbt2','digital-tv'],['fm','fm-radio'],['dabplus','dab'],['sw-drm','drm']])assert.equal(signalAudioProfile(formatById('bc-'+id)),profile);
 assert.equal(signalAudioProfile(null),null);
});
test('invalid PCM requests rejected',()=>{
 for(const args of [['unknown'],['nmt',7999],['nmt',NaN],['nmt',48000,0],['nmt',48000,5]])assert.throws(()=>synthesizeSignature(...args));
});
test('SigIDWiki-inspired formats route by standard, not carrier frequency',()=>{
 for(const [id,profile] of [['cdmaone','cdmaone'],['cdma450','cdma'],['dect','dect'],['wimax3500','wimax'],['wibro2300','wimax'],['wifi868','wifi'],['wifi2400','wifi'],['wifi5000','wifi']])assert.equal(signalAudioProfile(formatById(id)),profile,id);
});
test('new signatures have distinct envelopes and cdmaOne stays continuous',()=>{
 const pcm=Object.fromEntries(['cdmaone','dect','wifi','wimax'].map(p=>[p,synthesizeSignature(p,48000,1)]));
 const rms=(a,start,end)=>Math.sqrt(a.slice(start,end).reduce((s,x)=>s+x*x,0)/(end-start));
 assert.ok(rms(pcm.dect,480,500)>rms(pcm.dect,600,900)*10);
 assert.ok(rms(pcm.cdmaone,600,900)>.1);
 const names=Object.keys(pcm);for(let i=0;i<names.length;i++)for(let j=i+1;j<names.length;j++)assert.notDeepEqual(pcm[names[i]],pcm[names[j]]);
});
test('3G/4G/5G routes and complex monitor signatures differ',()=>{
 for(const [id,profile] of [['umts2100','umts'],['lte800','lte'],['lte450','lte'],['nr3500','nr']])assert.equal(signalAudioProfile(formatById(id)),profile);
 const signals=['umts','lte','nr'].map(p=>synthesizeSignature(p,48000,.2));
 for(let i=0;i<signals.length;i++)for(let j=i+1;j<signals.length;j++)assert.notDeepEqual(signals[i],signals[j]);
});
test('NMT service transmission has no artificial 0.8-second burst gaps',()=>{
 const pcm=synthesizeSignature('nmt',48000,2);
 for(let offset=480;offset<pcm.length-960;offset+=480){
  const window=pcm.slice(offset,offset+480);
  const rms=Math.sqrt(window.reduce((s,x)=>s+x*x,0)/window.length);
  assert.ok(rms>.15,`continuous FFSK at sample ${offset}`);
 }
});

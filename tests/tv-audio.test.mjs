import {test} from 'node:test';
import assert from 'node:assert/strict';
import {TV_AUDIO_SYSTEMS,tvAudioSystem,tvSoundCarrier,tvTestTone} from '../src/tv-audio.js';
test('analog television mono sound offsets and modulation systems',()=>{
 const p={id:'tx',fcMHz:200,levelDbm:-70,bwMHz:8,own:true};
 for(const system of TV_AUDIO_SYSTEMS){
 const s={formatId:'bc-pal',tvAudioSystem:system.id,name:'Test'};
 const a=tvSoundCarrier(p,s);
 assert.equal(a.fcMHz,200+system.offset);assert.equal(a.demodulation,system.mode==='AM'?'AM':'NFM');
 assert.ok(!a.tag.includes('NFM'));assert.ok(!a.label.includes('NFM'));
 assert.ok(['AM','FM'].includes(system.mode));
 assert.equal(a.levelDbm,-80);assert.equal(a.audioKind,'tv-sound');
 assert.equal(p.fcMHz,200);
 }
 assert.equal(tvAudioSystem({formatId:'bc-ntsc'}).id,'m');
 assert.equal(tvAudioSystem({formatId:'bc-secam'}).id,'dk');
 assert.equal(tvAudioSystem({formatId:'bc-pal',tvAudioSystem:'invalid'}).id,'bg');
 assert.equal(tvSoundCarrier(p,{formatId:'bc-dvbt2'}),null);
 assert.equal(tvSoundCarrier(p,{formatId:'bc-fm'}),null);
});
test('test tone varies smoothly within 400–1000 Hz for each system',()=>{
 for(const s of TV_AUDIO_SYSTEMS){
 let previous=tvTestTone(0,s.id),min=previous,max=previous;
 for(let n=1;n<1000;n++){const f=tvTestTone(n*.1,s.id);assert.ok(f>=400&&f<=1000);assert.ok(Math.abs(f-previous)<14);min=Math.min(min,f);max=Math.max(max,f);previous=f;}
 assert.ok(max-min>590);
 }
});

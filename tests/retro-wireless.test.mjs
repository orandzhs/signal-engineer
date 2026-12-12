import assert from 'node:assert/strict';
import {retroFormats,formatById,SDR_BANDS,sdrBandAt} from '../src/data.js';
import {RETRO_STAGES,retroGoalDone} from '../src/retro.js';
import {CityTerrain,cityCoord,cityCostTotal} from '../src/city.js';
import {MapView} from '../src/mapview.js';
globalThis.document={addEventListener(){}};
const {Game}=await import('../src/game.js');
assert.equal(RETRO_STAGES.length,12);
for(const id of ['wifi868','wifi2400','wifi5000','wibro2300','wimax3500']) {
 const f=formatById(id),band=SDR_BANDS.find(b=>b.fmtId===id);
 assert.equal(f.id,id);assert.ok(!f.voiceOnly);
 for(let stage=0;stage<12;stage++){
  assert.equal(retroFormats(stage).includes(id),id !== 'wifi5000' && stage>=f.retroStage);
  assert.equal(Game.prototype._sdrBandAllowed.call({state:{retro:true,retroStage:stage}},band),id !== 'wifi5000' && stage>=f.retroStage);
  assert.equal(Game.prototype._sdrBandAllowed.call({state:{retro:false,city:true,regionStage:11}},band),f.omni);
 }
}
assert.equal(formatById('wifi868').freqMHz,868);
assert.equal(formatById('wifi800').id,'wifi868');
assert.equal(sdrBandAt(5200),'wifi5000');
assert.equal(sdrBandAt(2437),'wifi2400');
assert.equal(sdrBandAt(2300),'wibro2300');
assert.ok(formatById('wifi868').note.includes('802.11ah'));
assert.equal(retroGoalDone({retroStage:9,stations:[{formatId:'wifi868'}]}),false);
assert.equal(retroGoalDone({retroStage:9,stations:[{formatId:'wifi868'},{formatId:'wifi2400'}]}),true);
assert.equal(retroGoalDone({retroStage:11,stations:[{formatId:'wifi5000'}]}),false);
assert.equal(retroGoalDone({retroStage:11,stations:[{formatId:'wimax3500'}]}),true);
const t=new CityTerrain(),p=cityCoord(131.91,43.13);
for(const id of ['wifi868','wifi2400','wifi5000']){
 const s={id,...p,formatId:id,mastH:6,azimuth:0,powerDbm:46};
 const near=t.linkAt(s,{...p,y:p.y-.05}),far=t.linkAt(s,{...p,y:p.y-1});
 assert.ok(near.rsrp>far.rsrp+30);
 assert.equal(near.eirp,formatById(id).txDbm+2);
 s.azimuth=71;assert.equal(t.linkAt(s,{...p,y:p.y-.05}).rsrp,near.rsrp);
 assert.deepEqual(MapView.prototype.sectorHandles.call({},s),[]);
 assert.ok(cityCostTotal(s)<10000);
 assert.ok(Number.isFinite(t.evaluate([s]).covPct));
}
console.log('Late retro unlocks, Wi-Fi power/range/omni, SDR and stage requirements passed');

assert.equal(Game.prototype._formatLocked.call({state:{city:true,retro:false,regionStage:0}},formatById('wifi868')),false);
assert.equal(Game.prototype._formatLocked.call({state:{city:true,retro:false,regionStage:0}},formatById('wifi2400')),false);
assert.equal(Game.prototype._formatLocked.call({state:{city:true,retro:false,regionStage:0}},formatById('wifi5000')),false);
assert.equal(Game.prototype._formatLocked.call({state:{city:true,retro:false,regionStage:11}},formatById('wibro2300')),true);
assert.equal(Game.prototype._formatLocked.call({state:{city:true,retro:false,regionStage:11}},formatById('wimax3500')),true);
assert.equal(Game.prototype._formatLocked.call({state:{city:true,retro:true,retroStage:11}},formatById('wifi5000')),true);

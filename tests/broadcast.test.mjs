import assert from 'node:assert/strict';
import {BROADCAST_FORMATS,BROADCAST_IDS,broadcastReception,broadcastNight} from '../src/broadcast.js';
import {formatById,formatFor} from '../src/data.js';
import {CityTerrain,cityCoord} from '../src/city.js';
import {autoSlot} from '../src/saves.js';
assert.equal(BROADCAST_IDS.length,17);
for(const id of ['lw-am','lw-drm','mw-am','mw-drm','sw-am','sw-drm','fm','drmplus','dabplus','pal','ntsc','secam','dvbt','dvbt2','dtmb','atsc','isdbt']) {
 const f=formatById('bc-'+id);assert.ok(f.broadcast);assert.ok(f.min<=f.freqMHz&&f.freqMHz<=f.max);assert.ok(f.bwMHz>0);
}
const digital=formatById('bc-dvbt2'),analog=formatById('bc-pal');
assert.equal(broadcastReception(digital,11,-80).score,0);
assert.equal(broadcastReception(digital,12,-80).score,100);
assert.ok(broadcastReception(analog,20,-80).score>broadcastReception(analog,8,-80).score);
assert.ok(broadcastReception(analog,8,-80).score>0);
assert.equal(broadcastReception(digital,30,-120).ok,false);
assert.equal(broadcastNight(new Date(2000,0,1,23).getTime()),true);
assert.equal(broadcastNight(new Date(2000,0,1,12).getTime()),false);
assert.equal(autoSlot({city:true,broadcast:true}),'auto-broadcast');
assert.equal(formatFor({formatId:'bc-fm',freqMHz:101.5,powerDbm:65}).rxMHz,101.5);
const terrain=new CityTerrain(),p=cityCoord(131.91,43.13),s={...p,id:'b',formatId:'bc-mw-drm',freqMHz:.999,powerDbm:60,mastH:60,azimuth:0};
const rx={...p,x:p.x+1};
const a=terrain.linkAt(s,rx,{broadcastNight:false}),b=terrain.linkAt(s,rx,{broadcastNight:true});
assert.ok(Math.abs(b.rsrp-a.rsrp-8)<1e-9);
assert.equal(terrain.measureAt([s],rx,{broadcastNight:true}).broadcast.name,'СВ · DRM');
const start=terrain.evaluate([s],{broadcastNight:false});
const night=terrain.evaluate([s],{broadcastNight:true});
const idx=night.indices.find(idx=>night.grid[idx]?.link);
assert.ok(Math.abs(night.grid[idx].rsrp-start.grid[idx].rsrp-8)<1e-8);
s.powerDbm=70;const higher=terrain.linkAt(s,rx,{broadcastNight:true});assert.ok(Math.abs(higher.rsrp-b.rsrp-10)<1e-9);
console.log('Broadcast standards, analog/digital threshold, day/night, tuning, power and cache effects passed');
const {broadcastAzimuthGain}=await import('../src/broadcast.js');
assert.ok(Math.abs(broadcastAzimuthGain(0,0))<1e-9);
assert.ok(Math.abs(broadcastAzimuthGain(0,360))<1e-9);
assert.ok(broadcastAzimuthGain(180,0)<=-25);
const directional={...s,formatId:'bc-fm',freqMHz:100,mastH:120,tilt:0,antennaPattern:'directional',azimuth:0};
const north={x:directional.x,y:directional.y-.2};
const aligned=terrain.linkAt(directional,north,{});
directional.azimuth=180;
assert.ok(terrain.linkAt(directional,north,{}).rsrp<aligned.rsrp-20);
directional.antennaPattern='omni';
const omni=terrain.linkAt(directional,north,{});directional.azimuth=0;
assert.equal(omni.rsrp,terrain.linkAt(directional,north,{}).rsrp);
directional.tilt=20;assert.notEqual(terrain.linkAt(directional,north,{}).gv,omni.gv);
directional.mastH=500;assert.ok(Number.isFinite(terrain.linkAt(directional,north,{}).rsrp));
assert.equal(formatFor(directional).omni,true);
const {TV_BANDS,tvBandFor,broadcastFrequencyAllowed}=await import('../src/broadcast.js');
assert.equal(TV_BANDS.length,3);
for(const f of BROADCAST_FORMATS.filter(f=>f.service==='tv')) {
 for(const freq of [59.25,200,650])assert.equal(broadcastFrequencyAllowed(f,freq),freq!==59.25||!['bc-isdbt','bc-dvbt','bc-dvbt2'].includes(f.id));
 for(const freq of [30,100,300,800,NaN])assert.equal(broadcastFrequencyAllowed(f,freq),false);
}
assert.equal(tvBandFor(59.25).id,'vhf1');assert.equal(tvBandFor(200).id,'vhf3');
assert.equal(formatFor({formatId:'bc-secam',freqMHz:59.25}).max,66);
assert.equal(formatFor({formatId:'bc-dvbt2',freqMHz:200}).min,174);
const vhf={...directional,formatId:'bc-dvbt2',freqMHz:200,powerDbm:60};
assert.equal(terrain.linkAt(vhf,north,{}).freqMHz,200);
assert.equal(formatFor(vhf).rxMHz,200);
// A weak-signal halo exists beyond the original MW calculation circle.
const {CITY_BOUNDS,CITY_NX,CITY_STEP}=await import('../src/city.js');
assert.ok(terrain.fields.get(s).cells.some(c=>{
 const x=CITY_BOUNDS.minX+(c.idx%CITY_NX+.5)*CITY_STEP;
 const y=CITY_BOUNDS.minY+(Math.floor(c.idx/CITY_NX)+.5)*CITY_STEP;
 return Math.hypot(x-s.x,y-s.y)>35*1.6;
}));
const {regionalHeatColor}=await import('../src/mapview.js');
const weakCell={rsrp:-125,sinr:-10,link:{broadcast:true,minRsrp:-105,formatId:'bc-dvbt2'},broadcast:{digital:true}};
assert.ok(regionalHeatColor(weakCell,'coverage'));
assert.ok(regionalHeatColor(weakCell,'quality'));
assert.equal(regionalHeatColor({...weakCell,rsrp:-140},'coverage'),null);

assert.ok(terrain.fields.get(s).cells.some(c=>{
 const x=CITY_BOUNDS.minX+(c.idx%CITY_NX+.5)*CITY_STEP;
 const y=CITY_BOUNDS.minY+(Math.floor(c.idx/CITY_NX)+.5)*CITY_STEP;
 return Math.abs(x-s.x)>35*1.6*1.8 || Math.abs(y-s.y)>35*1.6*1.8;
}), 'No artificial rectangular broadcasting-window boundary');

const {tvBandsFor,selectedTvBand}=await import('../src/broadcast.js');
for(const id of ['bc-isdbt','bc-dvbt','bc-dvbt2']){
 const f=formatById(id);
 assert.ok(!tvBandsFor(f).some(b=>b.id==='vhf1'));
 assert.equal(selectedTvBand(f,'vhf1').id,'uhf');
 for(const freq of [48.5,59.25,66])assert.equal(broadcastFrequencyAllowed(f,freq),false);
 assert.equal(selectedTvBand(f,'vhf3').id,'vhf3');
}
for(const id of ['bc-atsc','bc-dtmb','bc-pal','bc-ntsc','bc-secam']){
 const f=formatById(id);assert.equal(tvBandsFor(f).length,3);
 assert.equal(selectedTvBand(f,'vhf1').id,'vhf1');
 assert.equal(broadcastFrequencyAllowed(f,59.25),true);
}

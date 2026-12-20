import test from 'node:test';
import assert from 'node:assert/strict';
import {earthBulge,radioHorizonKm,seaDiffraction,curvedEarthProfile,seabedProfile} from '../src/earth-propagation.js';
import {CityTerrain,cityCoord} from '../src/city.js';
import {multipath} from '../src/radio-effects.js';
const flatSea=()=>Object.assign(Object.create(CityTerrain.prototype),{height:()=>0,isWater:()=>true});
const origin=cityCoord(137,45);
test('standard-refraction marine horizon and long-path spherical diffraction use metres and kilometres consistently',()=>{
 assert.ok(Math.abs(radioHorizonKm(122,2)-51.356)<.01);
 assert.ok(Math.abs(earthBulge(466.21/2,466.21)-3198.5)<5);
 assert.equal(seaDiffraction(10,900,122,2,1).lossDb,0);
 const a=seaDiffraction(82.21,900,122,2,1),b=seaDiffraction(466.21,900,122,2,1);
 assert.ok(a.lossDb>50&&a.lossDb<55);assert.ok(b.lossDb>380);
 assert.equal(seaDiffraction(82.21,900,122,2,.49).lossDb,0); // do not apply a smooth sea to mixed terrain
 assert.equal(seaDiffraction(82.21,10,122,2,1).lossDb,0); // not an HF sea-wave model
});
test('open-sea profiles and RF links agree, do not saturate at 40 dB, and carry no urban clutter',()=>{
 const terrain=flatSea(),bs={id:'sea',...origin,mastH:122,formatId:'gsm900',freqMHz:900,powerDbm:46,azimuth:90,tilt:0};
 const links=[];
 for(const distance of [82.21,466.21]){
  const target={x:origin.x+distance,y:origin.y},profile=terrain.profile(bs,target.x,target.y),link=terrain.linkAt(bs,target,{});
  assert.equal(profile.tr.diffLoss,link.diffLoss);assert.equal(link.diffractionModel,'smooth-earth-sea');
  assert.equal(link.clutterLoss,0);assert.ok(Math.abs(link.waterKm-distance)<1e-8);
  assert.equal(link.multipath.gainDb,0);assert.equal(link.multipath.delayUs,0);
  links.push(link);
 }
 assert.ok(links[1].diffLoss>links[0].diffLoss+300);assert.ok(links[1].rsrp<links[0].rsrp);
});
test('curved-Earth display preserves Fresnel clearance but straightens the geometric line',()=>{
 const terrain=flatSea(),bs={...origin,mastH:122,formatId:'gsm900'},p=terrain.profile(bs,origin.x+82.21,origin.y),display=curvedEarthProfile(p);
 assert.notEqual(display,p);assert.equal(display.pts.length,p.pts.length);
 for(let i=0;i<p.pts.length;i++){
  const a=p.pts[i],b=display.pts[i],line=p.ha+(p.hb-p.ha)*a.d/p.dKm;
  assert.ok(Math.abs(b.ray-line)<1e-9);
  assert.ok(Math.abs((b.h-b.ray)-(a.h-a.ray))<1e-9);
  assert.ok(Math.abs((b.fTop-b.ray)-(a.fTop-a.ray))<1e-9);
 }
 assert.equal(p.pts[0].ray,p.ha);assert.ok(Math.min(...p.pts.map(p=>p.ray))<0);
 assert.ok(display.pts.every(p=>p.sea>=0));
});
test('visible sea reflection uses geometric excess delay and wavelength, not an arbitrary 15 us tail',()=>{
 const path={dKm:5,waterKm:5,txHeightM:30,rxHeightM:2,freqMHz:900,los:true,radioHorizonKm:30};
 const a=multipath(path),b=multipath({...path,freqMHz:1800});
 const expected=4*30*2/(Math.hypot(5000,32)+Math.hypot(5000,28))/299.792458;
 assert.ok(Math.abs(a.delayUs-expected)<1e-12);assert.ok(a.delayUs<.001);
 assert.equal(a.delayUs,b.delayUs);assert.notEqual(a.gainDb,b.gainDb);
 assert.equal(multipath({...path,seaDiffractionDb:52,los:false}).gainDb,0);
});

test('mixed land/sea display keeps land heights and adds only a schematic seabed',()=>{
 const points=[{d:0,h:120,sea:0,water:false},{d:1,h:10,sea:10,water:true},{d:4,h:20,sea:20,water:true},{d:5,h:110,sea:10,water:false}];
 const before=JSON.stringify(points),display=seabedProfile(points);
 assert.equal(JSON.stringify(points),before);
 assert.equal(display[0].ground,120);assert.equal(display[3].ground,110);
 assert.equal(display[1].ground,-30);assert.equal(display[2].ground,-20);
 for(let i=0;i<points.length;i++)assert.equal(display[i].h,points[i].h);
 const sea=seabedProfile([{d:0,h:0,sea:0,water:true},{d:10,h:0,sea:0,water:true}]);
 assert.ok(sea.every(p=>p.ground===-80));
});

test('VHF television and FM sea paths lose strength beyond the horizon, including coast-to-sea paths',()=>{
 const terrain=flatSea();
 for(const [formatId,freqMHz] of [['bc-pal',59.25],['bc-fm',100],['bc-dvbt2',200]]){
  const bs={...origin,id:formatId,formatId,freqMHz,powerDbm:60,mastH:60,azimuth:0,tilt:0};
  const near=terrain.linkAt(bs,{x:origin.x+20,y:origin.y},{});
  const far=terrain.linkAt(bs,{x:origin.x+200,y:origin.y},{});
  const distant=terrain.linkAt(bs,{x:origin.x+400,y:origin.y},{});
  assert.equal(near.seaDiffractionDb,0);
  assert.ok(far.seaDiffractionDb>40,formatId);
  assert.ok(distant.diffLoss>far.diffLoss+40,formatId);
  assert.ok(far.rsrp<near.rsrp-60,formatId);
  assert.ok(distant.rsrp<far.rsrp,formatId);
  assert.ok(seaDiffraction(200,freqMHz,60,1.6,.9).lossDb>40);
 }
 // Do not replace the HF/ground-wave model with a VHF approximation.
 assert.equal(seaDiffraction(400,10,60,1.6,1).lossDb,0);
});

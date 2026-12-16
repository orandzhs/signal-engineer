import {test} from 'node:test';
import assert from 'node:assert/strict';
import {addAirActivity} from '../src/air-activity.js';
const signal=p=>({id:p,kind:'lte',audioKind:p,fcMHz:100,bwMHz:1,levelDbm:-80,own:true,tag:p});
test('every supported standard gets labelled neighbours without mutating own carriers',()=>{
 for(const profile of ['nmt','damps','gsm','cdmaone','cdma','umts','lte','nr']){
 const own=signal(profile),snapshot={...own},a=addAirActivity([own],1);
 assert.ok(a.length>1,profile);assert.deepEqual(own,snapshot);assert.deepEqual(a[0],own);
 assert.ok(a.slice(1).every(s=>!s.own&&s.label.includes('Учебный')&&s.audioKind===profile));
 assert.deepEqual(a,addAirActivity([own],1));
 assert.ok(Array.from({length:12},(_,t)=>JSON.stringify(addAirActivity([own],t))).some(x=>x!==JSON.stringify(a)));
 }
});
test('neighbours respect band limits, channel occupancy and population cap',()=>{
 const s=signal('lte');assert.equal(addAirActivity([s],0,{allowed:()=>false}).length,1);
 const a=addAirActivity([s],0,{centerMHz:100,spanMHz:2});assert.ok(a.every(s=>Math.abs(s.fcMHz-100)<=1.5));
 const list=Array.from({length:10},(_,n)=>({...s,id:String(n),audioKind:String(n)}));
 assert.ok(addAirActivity(list).length<=32);assert.deepEqual(addAirActivity([],2),[]);
});

test('no artificial neighbours for TV, radio, DECT or wireless access',()=>{
 for(const profile of ['am-radio','fm-radio','drm','dab','tv-pal','tv-secam','tv-ntsc','fm-video','digital-tv','wifi','wimax','dect']){
 const s=signal(profile);assert.deepEqual(addAirActivity([s],3),[s]);
 }
});

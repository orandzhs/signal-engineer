import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {FREE_PLAY_FORMATS,FREE_PLAY_STATION_LIMIT} from '../src/free-play.js';
import {BS_FORMATS,formatById} from '../src/data.js';
import {BROADCAST_IDS} from '../src/broadcast.js';
import {initInfrastructure,placeTerminalRow} from '../src/infrastructure.js';
import {autoSlot,makeSnapshot,restoreState,validSnapshot} from '../src/saves.js';
test('full-map free play includes all modern, historical and broadcast standards',()=>{
 assert.equal(new Set(FREE_PLAY_FORMATS).size,FREE_PLAY_FORMATS.length);
 for(const id of [...BS_FORMATS.map(f=>f.id),...BROADCAST_IDS])assert.ok(FREE_PLAY_FORMATS.includes(id));
 for(const id of FREE_PLAY_FORMATS)assert.equal(formatById(id).id,id);
 assert.ok(FREE_PLAY_FORMATS.includes('nmt450'));
 assert.ok(FREE_PLAY_FORMATS.includes('lte450'));
 assert.ok(FREE_PLAY_STATION_LIMIT<=512);
});
test('transport enforcement is optional only in full-map free play',()=>{
 const st={city:true,fullSandbox:true};
 assert.equal(initInfrastructure(st).enforce,false);
 st.infrastructure.enforce=true;assert.equal(initInfrastructure(st).enforce,true);
 st.infrastructure.enforce=false;assert.equal(initInfrastructure(st).enforce,false);
 assert.equal(initInfrastructure({city:true}).enforce,true);
});
test('free play can place historical terminals without switching simulation modes',()=>{
 const st={city:true,fullSandbox:true,retro:false,retroStage:11,stations:[],telephoneRoutes:[],env:{}};
 const terrain={isWater:()=>false};
 assert.equal(placeTerminalRow(st,{x:1,y:1},'ist002','ip',1,terrain).length,1);
});
test('mixed network and free-play identity survive snapshots with a separate autosave',()=>{
 const state={missionId:'sandbox',city:true,fullSandbox:true,retro:false,broadcast:false,
  env:{},build:{placed:new Set()},caseState:{},retroStage:11,
  stations:['lte1800','nmt450','bc-fm'].map((formatId,i)=>({id:`bs${i}`,x:i,y:1,formatId})),
  infrastructure:{terminals:[],houses:[],links:[],enforce:false}};
 const snapshot=makeSnapshot({state,mapView:{center:{x:1,y:1},zoom:.1},spectrum:{},bsCounter:3});
 assert.ok(validSnapshot(snapshot));
 const restored=restoreState(snapshot);
 assert.equal(autoSlot(restored),'auto-freeplay');
 assert.notEqual(autoSlot(restored),autoSlot({...restored,fullSandbox:false}));
 assert.deepEqual(restored.stations,state.stations);
 assert.equal(restored.infrastructure.enforce,false);
 assert.ok(restored.build.placed instanceof Set);
});
test('main New Game exposes regional free play and restoration bypasses training only for it',()=>{
 const html=readFileSync(new URL('../template.html',import.meta.url),'utf8');
 const game=readFileSync(new URL('../src/game.js',import.meta.url),'utf8');
 assert.match(html,/id="start-full-sandbox"/);
 assert.ok(game.includes('if ((city || retro) && !fullSandbox && !this._requireTraining()) return;'));
 assert.ok(game.includes('if(restored.city && !restored.fullSandbox && !this._trainingComplete())'));
 assert.ok(game.includes('if (!this.state?.city || this.state.fullSandbox) return;'));
 assert.ok(game.includes('if(st.city && !st.fullSandbox && migrateRetro450(st))'));
});
test('sandbox exposes television and radio cards without first selecting a broadcast station',async()=>{
 globalThis.document={addEventListener(){}};
 const {Game}=await import('../src/game.js');
 const elements=[];
 const oldCreate=globalThis.document.createElement;
 globalThis.document.createElement=()=>{
  const node={innerHTML:'',querySelector:()=>({}),querySelectorAll:()=>[]};elements.push(node);return node;
 };
 try{
  const state={fullSandbox:true,nextFormatId:'lte1800',stations:[]};
  const game={state,_freePlayBroadcast:()=>false,_renderCityTools(){}};
  Game.prototype._renderFullSandboxTools.call(game,{}, {prepend(){}});
  const cards=elements.find(e=>e.className==='free-broadcast-picker');
  assert.ok(cards);assert.ok(cards.innerHTML.includes('Телевидение'));assert.ok(cards.innerHTML.includes('Радио'));
  for(const id of BROADCAST_IDS)assert.ok(cards.innerHTML.includes(`data-broadcast-format="${id}"`),id);
 }finally{globalThis.document.createElement=oldCreate;}
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {MastView,mastRidgeY,drawRemoteCellTower} from '../src/mastview.js';
import {floatingBoxPosition} from '../src/utils.js';
import {BUILD_STEPS,CABLE_STEPS} from '../src/data.js';
function context(){
 const calls=[],ctx=new Proxy({calls,measureText:t=>({width:String(t).length*6}),createLinearGradient:()=>({addColorStop(){}})}, {get(t,k){return k in t?t[k]:(...args)=>calls.push([k,...args]);}});return ctx;
}
function state(workshop=false){return {workshop,workshopEquipment:{mastH:30},build:{placed:new Set(BUILD_STEPS.map(s=>s.id)),cables:new Set(CABLE_STEPS.map(s=>s.id)),nextCableIndex:4,powerOn:false},env:{}};}
test('remote node support ends at the visible ridge at different viewport sizes',()=>{
 for(const [w,h] of [[1200,700],[700,500],[400,600]]){
  const ctx=context();new MastView().draw(ctx,w,h,state(),0);
  const x=.89*w,foot=mastRidgeY(w,h,x)+2;
  const half=Math.max(7,Math.min(16,(foot-(34+.47*(h-48)))*.075));
  assert.ok(ctx.calls.some(c=>c[0]==='moveTo'&&Math.abs(c[1]-(x-half))<1e-8&&Math.abs(c[2]-foot)<1e-8));
  assert.ok(foot>34+.47*(h-48));
 }
});
test('workshop shares training hardware graphics but excludes remote terrain and crane',()=>{
 const ctx=context();new MastView().draw(ctx,900,560,state(true),0);
 const labels=ctx.calls.filter(c=>c[0]==='fillText').map(c=>String(c[1]));
 assert.ok(labels.some(t=>t.includes('BBU')));
 assert.ok(labels.some(t=>t.includes('Радиорелейная')));
 assert.ok(!labels.some(t=>t.includes('соседняя сопка')||t.includes('Автовышка')));
});
test('already mounted mast no longer intercepts clicks intended for overlapping antenna slots',()=>{
 const v=new MastView(),w=900,h=560,p=v.toPx(w,h,.49,.20);
 assert.equal(v.pick(p.x,p.y,w,h,new Set(['mast'])),'panels');
 const battery=v.toPx(w,h,.66,.78);
 assert.equal(v.pick(battery.x,battery.y,w,h,new Set(['mast','bbu'])),'battery');
});
test('measured map readouts stay inside all four corners and narrow viewports',()=>{
 for(const [w,h,bw,bh] of [[900,600,290,100],[320,240,290,110],[220,200,204,150]])for(const [x,y] of [[1,1],[w-1,1],[w-1,h-1],[1,h-1]]){
  const p=floatingBoxPosition(x,y,w,h,bw,bh);
  assert.ok(p.left>=8&&p.top>=8);assert.ok(p.left+bw<=w-8);assert.ok(p.top+bh<=h-8);
 }
});
test('second lesson can finish at 93 percent after the separate manual fiber exercise',async()=>{
 const oldDocument=globalThis.document;globalThis.document={addEventListener(){}};
 try{
  const {Game}=await import('../src/game.js');
  const {beginTrainingFiber,appendFiberPoint,finishFiberDraft,trainingFiberDone}=await import('../src/fiber-editor.js');
  const ev={covPct:93,qualPct:93,capOk:true,stations:[],clusters:[{id:'school',ok:true},{id:'fap',ok:true}]};
  const st={missionId:'m2',stations:[{id:'bs1',x:1.5,y:1.42}],evalRes:ev,mission:{budget:100},env:{}};
  assert.equal(trainingFiberDone(st),false);
  beginTrainingFiber(st,'bs1');appendFiberPoint(st,{x:1,y:2});finishFiberDraft(st);
  assert.equal(trainingFiberDone(st),true);
  let result=null;
  Game.prototype.submitM2.call({state:st,spent:()=>74,terrain:{evaluate:()=>ev},finishM2:value=>{result=value;}});
  assert.ok(result);assert.equal(result.wetPass,true);
 }finally{globalThis.document=oldDocument;}
});
test('workshop equipment selections change physical drawing geometry and preserve picking',()=>{
 const draw=equipment=>{const st=state(true);st.workshopEquipment={mastH:30,powerDbm:46,tilt:2,cooling:'passive',...equipment};const ctx=context();new MastView().draw(ctx,900,560,st,0);return ctx.calls;};
 const base=draw({});
 for(const equipment of [{mastH:40},{powerDbm:43},{powerDbm:49},{tilt:5},{tilt:8},{cooling:'shade'},{cooling:'active'}]){
  const geometry=calls=>calls.filter(c=>c[0]!=='fillText');
  assert.notDeepEqual(geometry(draw(equipment)),geometry(base));
 }
 const rotations=draw({tilt:8}).filter(c=>c[0]==='rotate');
 assert.equal(rotations.length,3);assert.ok(rotations.every(c=>Math.abs(Math.abs(c[1])-8*Math.PI/180)<1e-12));
 const v=new MastView();
 for(const mastH of [30,40]){
  const p=v.toPx(900,560,.49,.84-(.84-.2)*mastH/40);
  assert.equal(v.pick(p.x,p.y,900,560,new Set(['mast']),{mastH}),'panels');
 }
 const lines=draw({powerDbm:49}).filter(c=>c[0]==='lineTo');
 assert.ok(lines.length>draw({powerDbm:43}).filter(c=>c[0]==='lineTo').length);
});

test('remote cellular tower has lattice braces, three panels and the original dish anchor',()=>{
 const ctx=context();drawRemoteCellTower(ctx,{x:800,y:240},{x:800,y:440},'#fe8019');
 const panels=ctx.calls.filter(c=>c[0]==='roundRect');assert.equal(panels.length,3);
 assert.ok(panels[0][1]<panels[1][1]&&panels[1][1]<panels[2][1]);
 assert.ok(ctx.calls.filter(c=>c[0]==='lineTo').length>=25);
 const dish=ctx.calls.find(c=>c[0]==='ellipse');assert.equal(dish[1],800);assert.equal(dish[2],240);
});

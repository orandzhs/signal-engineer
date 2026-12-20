import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {TEMPLATE_PARTS,TEMPLATE_CABLES,templateDraft,templateComplete,stationTemplateReady,needsStationTemplate,addTemplatePart,addTemplateCable,wireTemplateAssembly,approveStationTemplate,applyStationTemplate} from '../src/station-template.js';
import {makeSnapshot,restoreState} from '../src/saves.js';
function assembled(){const d=templateDraft();for(const p of TEMPLATE_PARTS)addTemplatePart(d,p.id);for(const c of TEMPLATE_CABLES)addTemplateCable(d,c.id);return d;}
test('template requires all six parts, ordered internal connections and explicit approval',()=>{
 const d=templateDraft();assert.equal(stationTemplateReady(d),false);
 assert.throws(()=>approveStationTemplate(d),/все узлы/);
 assert.throws(()=>addTemplateCable(d,'rf'),/все узлы/);
 for(const p of TEMPLATE_PARTS){addTemplatePart(d,p.id);addTemplatePart(d,p.id);}
 assert.equal(d.parts.length,6);assert.equal(templateComplete(d),false);
 assert.throws(()=>addTemplateCable(d,'pwr'),/по порядку/);
 for(const c of TEMPLATE_CABLES)addTemplateCable(d,c.id);
 assert.equal(templateComplete(d),true);assert.equal(stationTemplateReady(d),false);
 assert.equal(stationTemplateReady(approveStationTemplate(d)),true);
});
test('one approved template is reusable for new cellular sites, without gating broadcast or the first lesson',()=>{
 const state={missionId:'sandbox',city:true};
 for(const format of ['gsm900','lte1800','nmt450','nr3500'])assert.equal(needsStationTemplate(state,format),true);
 for(const format of ['bc-fm','bc-tv-pal','wifi2400'])assert.equal(needsStationTemplate(state,format),false);
 assert.equal(needsStationTemplate({missionId:'m1'},'lte1800'),false);
 state.stationTemplate=approveStationTemplate(assembled());
 for(const format of ['gsm900','lte1800','nmt450','nr3500'])assert.equal(needsStationTemplate(state,format),false);
});
test('chosen equipment is copied to new stations but never creates an external link or bypasses power',()=>{
 const d=assembled();d.equipment={mastH:40,powerDbm:43,tilt:8,cooling:'active'};
 const approved=approveStationTemplate(d),bs={formatId:'lte1800',mastH:30,prewired:false,online:false};
 applyStationTemplate(bs,approved);
 assert.equal(bs.mastH,40);assert.equal(bs.powerDbm,43);assert.equal(bs.tilt,8);assert.equal(bs.cooling,'active');
 assert.equal(bs.prewired,false);assert.equal(bs.online,false);assert.equal(bs.forceType,undefined);
 const guest={formatId:'gsm900',mastH:30};applyStationTemplate(guest,approved,{sharedMast:true});assert.equal(guest.mastH,30);
 const broadcast={formatId:'bc-fm',mastH:60,powerDbm:50};applyStationTemplate(broadcast,approved);assert.deepEqual(broadcast,{formatId:'bc-fm',mastH:60,powerDbm:50});
 d.equipment.powerDbm=49;assert.equal(approved.equipment.powerDbm,43); // no mutable shared settings
});
test('invalid equipment cannot be approved, and editing never mutates an active template',()=>{
 const d=assembled();d.equipment.mastH=NaN;assert.throws(()=>approveStationTemplate(d),/Установите/);
 const approved=approveStationTemplate(assembled()),draft=templateDraft(approved);draft.equipment.mastH=40;
 assert.equal(approved.equipment.mastH,30);assert.equal(draft.approved,false);
 assert.equal(stationTemplateReady({...approved,equipment:{...approved.equipment,powerDbm:1000}}),false);
});
test('approved templates and unfinished drafts survive session saves without coordinates',()=>{
 const template=approveStationTemplate(assembled()),draft=templateDraft();addTemplatePart(draft,'mast');
 const game={state:{missionId:'sandbox',stations:[],build:{},env:{},caseState:{},stationTemplate:template,stationTemplateDraft:draft},mapView:{center:{x:0,y:0},zoom:1},spectrum:{}};
 const restored=restoreState(makeSnapshot(game));assert.deepEqual(restored.stationTemplate,template);assert.deepEqual(restored.stationTemplateDraft,draft);
 assert.equal('x' in template,false);assert.equal('y' in template,false);
 const ui=readFileSync(new URL('../src/station-workshop.js',import.meta.url),'utf8');
 assert.ok(ui.includes('station-template-diagram'));assert.ok(ui.includes('MastView'));assert.ok(ui.includes('workshop:true'));assert.ok(!ui.includes('terrain.js'));
});
test('training missions never demand the regional station template',()=>{
 for(const missionId of ['m1','m2','m3','sandbox']){
  for(const format of ['gsm900','lte1800','nr3500'])assert.equal(needsStationTemplate({missionId,city:false},format),false);
 }
 const ui=readFileSync(new URL('../src/station-workshop.js',import.meta.url),'utf8');
 assert.ok(!ui.includes('template-connections'));
 assert.ok(!ui.includes('data-template-cable'));
 assert.ok(ui.includes("wireTemplateAssembly(draft)"));
});
test('training begins with hands-on station assembly before propagation theory',async()=>{
 const {TRAINING_MENU}=await import('../src/training.js');
 const lessons=TRAINING_MENU.sections.flatMap(s=>s.lessons);
 assert.equal(lessons[0].id,'bs');assert.equal(lessons[0].practice.mission,'m1');
 assert.equal(lessons[1].id,'wave');assert.equal(new Set(lessons.map(l=>l.id)).size,8);
});

test('workshop automatically wires all six installed nodes and allows approval',()=>{
 const draft=templateDraft();
 for(const part of TEMPLATE_PARTS.slice(0,-1))addTemplatePart(draft,part.id);
 assert.equal(wireTemplateAssembly(draft),false);assert.deepEqual(draft.cables,[]);
 addTemplatePart(draft,TEMPLATE_PARTS.at(-1).id);
 assert.equal(wireTemplateAssembly(draft),true);
 assert.equal(templateComplete(draft),true);assert.equal(approveStationTemplate(draft).approved,true);
 assert.equal(wireTemplateAssembly(draft),true);assert.equal(draft.cables.length,4);
 const restored=templateDraft({...draft,cables:['rf']});
 wireTemplateAssembly(restored);assert.equal(templateComplete(restored),true);
});

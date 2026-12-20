import {test} from 'node:test';
import assert from 'node:assert/strict';
import {initInfrastructure} from '../src/infrastructure.js';
import {readFileSync} from 'node:fs';
test('regional backhaul cannot be disabled, including legacy saves',()=>{
 for(const extra of [{},{retro:true},{broadcast:true}]){
  const st={city:true,...extra,infrastructure:{enforce:false}};
  assert.equal(initInfrastructure(st).enforce,true);
  st.infrastructure.enforce=false;assert.equal(initInfrastructure(st).enforce,true);
 }
 for(const missionId of ['m1','m2','m3','sandbox'])assert.equal(initInfrastructure({missionId}).enforce,false);
});
test('transport dialog has no switch; technical video note is broadcast only and secondary sections are collapsed',()=>{
 const ui=readFileSync(new URL('../src/infrastructure-ui.js',import.meta.url),'utf8');
 assert.ok(!ui.includes('data-transport-enforce'));
 assert.ok(ui.includes('${st.broadcast?`<p class="dim">ЧМ-видео'));
 assert.ok(ui.includes('section.open=!/Погода|Температура/.test(heading.textContent)'));
});

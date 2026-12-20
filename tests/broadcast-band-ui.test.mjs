import test from 'node:test';
import assert from 'node:assert/strict';
globalThis.document={addEventListener(){}};
const {renderBroadcastTools}=await import('../src/broadcast-ui.js');
import {broadcastFormat} from '../src/broadcast.js';
function render(id,existing){
 const s={id:'tx',formatId:id,freqMHz:59.25,name:'TX',powerDbm:60,mastH:60};
 const state={nextFormatId:id,broadcastTvBand:'vhf1',stations:existing?[s]:[],selectedBsId:existing?'tx':null,maxStations:24};
 const body={classList:{add(){}},innerHTML:'',querySelectorAll:()=>[],querySelector:()=>({})};
 renderBroadcastTools({state},{},body);return {html:body.innerHTML,state};
}
test('restricted TV standards omit low VHF entirely, including legacy selections',()=>{
 for(const id of ['bc-isdbt','bc-dvbt','bc-dvbt2'])for(const existing of [false,true]){
  const {html,state}=render(id,existing);
  assert.ok(!html.includes('value="vhf1"'));assert.ok(!html.includes('МВ-I ·'));
  assert.ok(!html.includes('48,5'));assert.ok(!html.includes('48.5'));assert.ok(!html.includes('59.25'));
  assert.ok(html.includes('МВ-III'));assert.ok(html.includes('ДМВ'));
  assert.equal(state.broadcastTvBand,'uhf');assert.equal(broadcastFormat(id).min,174);
 }
});
test('ATSC and DTMB continue to offer low VHF',()=>{
 for(const id of ['bc-atsc','bc-dtmb']){
  const {html,state}=render(id,true);assert.ok(html.includes('value="vhf1"'));assert.ok(html.includes('МВ-I ·'));
  assert.equal(state.stations[0].freqMHz,59.25);
 }
});

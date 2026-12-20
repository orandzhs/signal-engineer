// SPDX-License-Identifier: AGPL-3.0-or-later
export const SAVE_KEY='efir_sessions_v1';
export const autoSlot=st=>'auto-'+(st.fullSandbox?'freeplay':st.city?(st.broadcast?'broadcast':st.retro?'retro':'city'):st.missionId);
const excluded=new Set(['mission','evalRes','cityMeasurement','mapEval','infrastructureStatus']);
export function makeSnapshot(game,now=new Date()) {
  const state=JSON.parse(JSON.stringify(game.state,(key,value)=>excluded.has(key)?undefined:value instanceof Set?{$set:[...value]}:value));
  return {version:1,progress:game.progress||{},savedAt:now.toISOString(),state,bsCounter:game.bsCounter,
    camera:{center:game.mapView.center,zoom:game.mapView.zoom},
    spectrum:{center:game.spectrum.centerMHz,span:game.spectrum.spanMHz,vfo:game.spectrum.vfoMHz}};
}
export function validSnapshot(s) {
  return s?.version===1&&typeof s.savedAt==='string'&&['m1','m2','m3','sandbox'].includes(s.state?.missionId)&&
    Array.isArray(s.state.stations)&&s.state.stations.length<=512&&s.state.stations.every(b=>Number.isFinite(b.x)&&Number.isFinite(b.y))&&
    !!s.state.build&&!!s.state.env&&!!s.state.caseState;
}
export function restoreState(snapshot) {
  if(!validSnapshot(snapshot))throw new Error('Неподдерживаемое или повреждённое сохранение');
  return JSON.parse(JSON.stringify(snapshot.state),(key,value)=>value&&Array.isArray(value.$set)?new Set(value.$set):value);
}
export function readSaves(store=localStorage) {
  try {const data=JSON.parse(store.getItem(SAVE_KEY)||'{}');return data&&typeof data==='object'&&!Array.isArray(data)?data:{};}catch{return {};}
}
export function writeSave(slot,snapshot,store=localStorage) {
  if(!validSnapshot(snapshot))throw new Error('Некорректные данные сохранения');
  const saves=readSaves(store);saves[slot]=snapshot;
  // One atomic localStorage write: quota/permission errors leave previous slots intact.
  store.setItem(SAVE_KEY,JSON.stringify(saves));
}

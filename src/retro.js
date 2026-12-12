// SPDX-License-Identifier: AGPL-3.0-or-later
import { routeStats } from './telephone.js';
export const RETRO_STAGES = [
  ...[['damps','D-AMPS'],['nmt450','NMT-450'],['gsm900','GSM-900'],['gsm1800','GSM-1800'],['cdmaone','cdmaOne'],['cdma450','CDMA-450'],['dect','DECT']].map(([id,name])=>({goal:`Постройте узел ${name}`,formats:[id]})),
  {goal:'Проложите телефонную линию длиной от 50 м',type:'cable'},
  {goal:'Проверьте приём от выбранного узла в точке',type:'measure'},
  {goal:'Постройте точки Wi-Fi 868 МГц и 2,4 ГГц',formats:['wifi868','wifi2400']},
  {goal:'Постройте узел WiBro',formats:['wibro2300']},
  {goal:'Постройте узел WiMAX',formats:['wimax3500']},
];
export function retroGoalDone(state) {
  const task=RETRO_STAGES[state.retroStage || 0];
  if(!task)return false;
  if(task.type==='cable')return (state.telephoneRoutes || []).some(r=>routeStats(r.points).km>=.05);
  if(task.type==='measure')return !!state.measurePoint && !!state.cityMeasurement?.link && state.cityMeasurement.link.rsrp >= state.cityMeasurement.link.minRsrp;
  return task.formats.every(id=>state.stations.some(s=>s.formatId===id && s.online!==false));
}

// Stage is zero based: migration happens on entry to the sixth stage.
export function migrateRetro450(state) {
  if(!state.retro || (state.retroStage||0)<5)return 0;
  let changed=0;
  for(const s of state.stations)if(s.formatId==='nmt450') {
    s.formatId='cdma450';s.freqMHz=450;s.modulation='auto';changed++;
  }
  if(state.nextFormatId==='nmt450')state.nextFormatId='cdma450';
  return changed;
}

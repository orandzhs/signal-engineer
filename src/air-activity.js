// SPDX-License-Identifier: AGPL-3.0-or-later
// Synthetic SDR-only neighbours. Never fed into coverage, budget or saves.
const hash=text=>{let h=2166136261;for(const c of text)h=Math.imul(h^c.charCodeAt(0),16777619);return h>>>0;};
export function addAirActivity(signals,time=0,{centerMHz,spanMHz,allowed=()=>true}={}) {
 const result=signals.map(s=>({...s})),seen=new Set();
 for(const source of signals) {
  if(source.id==='rogue'||source.kind==='ssb'||source.kind==='tone'||source.audioKind==='beacon')continue;
  const profile=source.audioKind||source.kind;
  if(!['nmt','damps','gsm','cdmaone','cdma','umts','lte','nr'].includes(profile))continue;
  if(seen.has(profile))continue;seen.add(profile);
  const seed=hash(profile),bw=Math.max(.009,source.bwMHz||.2);
  const broadcast=['am-radio','fm-radio','drm','dab','digital-tv','tv-pal','tv-ntsc','tv-secam'].includes(profile);
  const continuous=broadcast||['umts','cdma','cdmaone','lte','nr','nmt'].includes(profile);
  for(let k=1;k<=3&&result.length<32;k++) {
   const fc=source.fcMHz+(k%2?1:-1)*Math.ceil(k/2)*bw*(broadcast?1.25:1.4);
   if(!allowed(source,fc)||Number.isFinite(centerMHz)&&Math.abs(fc-centerMHz)>(spanMHz||20)/2+bw/2)continue;
   // Never invent a second transmitter at an already occupied channel.
   if(result.some(s=>Math.abs(s.fcMHz-fc)<Math.min(s.bwMHz||bw,bw)*.7))continue;
   const phase=(seed%1000)/100+k*1.73;
   const cycle=(time+phase)%(3+k*1.7),active=continuous||cycle<1.1+k*.35;
   const load=continuous?2.2*Math.sin(time*(.3+k*.13)+phase):active?0:-27;
   result.push({...source,id:`air-${profile}-${k}`,own:false,tag:`ЭФИР · ${source.tag||profile}`,
    fcMHz:fc,levelDbm:Math.max(-125,Math.min(-78,source.levelDbm-10-k*3))+load,
    bursts:profile==='gsm',pulsing:false,
    label:`Учебный соседний канал · ${source.tag||profile} · ${continuous?'вещание / нагрузка':active?'сеанс передачи':'ожидание'}`});
  }
 }
 return result;
}

// SPDX-License-Identifier: AGPL-3.0-or-later
// Deliberately simplified static two-path and adaptive-modulation teaching model.
export function modulationOptions(id='') {
  if(id==='umts2100')return ['auto','QPSK','16QAM','64QAM'];
  if(id.startsWith('lte'))return ['auto','QPSK','16QAM','64QAM'];
  if(id==='nr3500')return ['auto','QPSK','16QAM','64QAM','256QAM'];
  return [];
}
export function multipath(path) {
  // No invented specular sea-reflection gain when the direct path is beyond the horizon.
  if(path.seaDiffractionDb>0)return {gainDb:0,delayUs:0,penaltyDb:0,strength:0};
  const water=Math.min(1,(path.waterKm||0)/Math.max(.05,path.dKm));
  if(water>=.98&&Number.isFinite(path.txHeightM)&&Number.isFinite(path.rxHeightM)&&path.freqMHz>=30){
    // Idealized calm-sea, direct + inverted specular ray. Excess path length,
    // phase and delay follow the antenna heights and wavelength, not distance noise.
    if(path.los===false||path.dKm>(path.radioHorizonKm||Infinity)*.5)return {gainDb:0,delayUs:0,penaltyDb:0,strength:0};
    const d=path.dKm*1000,ht=Math.max(0,path.txHeightM),hr=Math.max(0,path.rxHeightM);
    const extra=4*ht*hr/(Math.hypot(d,ht+hr)+Math.hypot(d,ht-hr));
    const phase=2*Math.PI*extra*path.freqMHz/299.792458+Math.PI,strength=.43;
    const gainDb=10*Math.log10(Math.max(.1,1+strength*strength+2*strength*Math.cos(phase)));
    return {gainDb:Math.max(-7,Math.min(6,gainDb)),delayUs:extra/299.792458,penaltyDb:0,strength};
  }
  const shadow=Math.min(1,(path.diffLoss||0)/40);
  const strength=Math.min(.65,.08+water*.35+shadow*.22);
  // Stable spatial phase: no flicker or new random outcomes after loading.
  const phase=path.dKm*3.7+(path.bearing||0)*.08;
  const ripple=10*Math.log10(Math.max(.1,1+strength*strength+2*strength*Math.cos(phase)));
  const bypass=Math.min(5,(path.diffLoss||0)*water*.18);
  const gainDb=Math.max(-7,Math.min(6,ripple+bypass));
  const delayUs=.1+Math.min(15,path.dKm*(.06+shadow*.5+water*.2));
  const ofdm=/^(lte|nr|wi)/.test(path.formatId||'') || /^bc-(.*drm|dabplus|dvbt|dvbt2|dtmb|isdbt)$/.test(path.formatId||'');
  const tolerance=ofdm?4.7:path.formatId==='umts2100'?2:1;
  const penaltyDb=strength*2+Math.max(0,delayUs-tolerance)*strength*1.5;
  return {gainDb,delayUs,penaltyDb,strength};
}
export function digitalReception(id,requested,sinr,bwMHz=5) {
  if(!modulationOptions(id).length)return null;
  const rows=[['QPSK',-3,1],['16QAM',7,2],['64QAM',14,3],['256QAM',22,4]];
  const allowed=rows.filter(r=>modulationOptions(id).includes(r[0]));
  const adaptive=!requested||requested==='auto'||!modulationOptions(id).includes(requested);
  const row=adaptive?([...allowed].reverse().find(r=>sinr>=r[1])||allowed[0]):allowed.find(r=>r[0]===requested);
  const ok=sinr>=row[1];
  return {name:row[0],adaptive,requiredSinr:row[1],ok,rateMbps:ok?Math.round(bwMHz*row[2]*.75*10)/10:0,
    waveform:id==='umts2100'?'WCDMA / HSPA':'OFDM'};
}

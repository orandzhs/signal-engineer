// SPDX-License-Identifier: AGPL-3.0-or-later
// Analog TV mono sound systems. MHz offsets from picture carrier.
export const TV_AUDIO_SYSTEMS=[
 {id:'dk',label:'D/K',offset:6.5,mode:'FM'},
 {id:'bg',label:'B/G',offset:5.5,mode:'FM'},
 {id:'i',label:'I',offset:6,mode:'FM'},
 {id:'l',label:'L',offset:6.5,mode:'AM'},
 {id:'lp',label:'L′',offset:-6.5,mode:'AM'},
 {id:'m',label:'M',offset:4.5,mode:'FM'},
 {id:'n',label:'N',offset:4.5,mode:'FM'}
];
export function tvAudioSystem(station) {
 const fallback=station?.formatId==='bc-ntsc'?'m':station?.formatId==='bc-secam'?'dk':'bg';
 return TV_AUDIO_SYSTEMS.find(s=>s.id===(station?.tvAudioSystem||fallback))||TV_AUDIO_SYSTEMS.find(s=>s.id===fallback);
}
export function tvTestTone(time,systemId='bg') {
 const index=Math.max(0,TV_AUDIO_SYSTEMS.findIndex(s=>s.id===systemId));
 return 700+300*Math.sin(time*.45+index*.7);
}
export function tvSoundCarrier(picture,station) {
 if(!['bc-pal','bc-secam','bc-ntsc'].includes(station?.formatId))return null;
 const system=tvAudioSystem(station);
 return {...picture,id:`${picture.id}-sound`,kind:'nmt',audioKind:'tv-sound',
  fcMHz:picture.fcMHz+system.offset,bwMHz:system.mode==='AM'?.012:.15,levelDbm:picture.levelDbm-10,
  tvAudioSystem:system.id,demodulation:system.mode==='AM'?'AM':'NFM',
  tag:`ТВ звук ${system.label} · ${system.mode}`,
  label:`${station.name||'ТВ'} · звук ${system.label} · ${system.mode} · тест 400–1000 Гц (не стереопилот)`};
}

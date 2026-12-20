// SPDX-License-Identifier: AGPL-3.0-or-later
// Teaching profiles, not a frequency assignment or a full ITU propagation model.
const radio=[
 ['lw-am','ДВ · AM',.225,.1485,.2835,.009,false,0,40],
 ['lw-drm','ДВ · DRM',.225,.1485,.2835,.009,true,8,40],
 ['mw-am','СВ · AM',.999,.531,1.602,.009,false,0,35],
 ['mw-drm','СВ · DRM',.999,.531,1.602,.009,true,8,35],
 ['sw-am','КВ · AM',9.65,3,26.1,.01,false,0,30],
 ['sw-drm','КВ · DRM',9.65,3,26.1,.01,true,10,30],
 ['fm','FM · аналог',100,87.5,108,.2,false,4,18],
 ['drmplus','FM-диапазон · DRM+',100,87.5,108,.1,true,10,18],
 ['dabplus','DAB+ · Band III',220.352,174,240,1.536,true,12,18],
];
const tv=[['pal','PAL',false,0,8],['ntsc','NTSC',false,0,6],['secam','SECAM',false,0,8],['dvbt','DVB-T',true,14,8],['dvbt2','DVB-T2',true,12,8],['dtmb','DTMB',true,13,8],['atsc','ATSC 1.0 · 8-VSB',true,15,6],['isdbt','ISDB-T',true,13,6]];
export const BROADCAST_FORMATS=[
 ...radio.map(([id,label,freq,min,max,bw,digital,threshold,radius])=>({id:'bc-'+id,label,freqMHz:freq,min,max,bwMHz:bw,digital,threshold,coverageRadius:radius,service:'radio',longwave:freq<30})),
 ...tv.map(([id,label,digital,threshold,bw])=>({id:'bc-'+id,label,freqMHz:650,min:['isdbt','dvbt','dvbt2'].includes(id)?174:48.5,max:694,bwMHz:bw,digital,threshold,coverageRadius:18,service:'tv',longwave:false})),
].map(f=>({...f,broadcast:true,group:'broadcast',short:f.label,gen:f.digital?'Цифровое вещание':'Аналоговое вещание',band:String(f.freqMHz),rxMHz:f.freqMHz,spanMHz:Math.max(.05,f.bwMHz*4),
 role:f.service==='tv'?'Телевизионный передатчик':'Радиовещательный передатчик',minRsrp:f.longwave?-100:-105,voiceOnly:!f.digital,omni:true,antennaGain:2,referenceOffset:0,txDbm:60,defaultMast:60,capMbps:0,interf:'bc-'+f.freqMHz,note:'Условная круговая антенна. Частотный план и лицензии не моделируются.'}));
export const BROADCAST_IDS=BROADCAST_FORMATS.map(f=>f.id);
export const broadcastFormat=id=>BROADCAST_FORMATS.find(f=>f.id===id);
export const broadcastNight=time=>{const h=new Date(time).getHours();return h<6||h>=18;};
export function broadcastReception(fmt,sinr,rsrp) {
 const ok=rsrp>=fmt.minRsrp&&sinr>=fmt.threshold;
 const score=fmt.digital?(ok?100:0):Math.round(Math.max(0,Math.min(100,(sinr+3)*3)));
 return {ok,score,name:fmt.label,description:fmt.digital?(ok?'Цифровое декодирование':'Цифровой обрыв'):(score>70?'Чистый аналоговый приём':score>30?'Шум / эхо':'Сильный шум'),digital:fmt.digital};
}

export function broadcastAzimuthGain(bearing,azimuth=0) {
 const delta=((bearing-azimuth+540)%360)-180;
 return -Math.min(30,12*(delta/65)**2);
}

export const TV_BANDS=[
 {id:'vhf1',label:'МВ-I · 48,5–66 МГц',min:48.5,max:66,frequency:59.25},
 {id:'vhf3',label:'МВ-III · 174–230 МГц',min:174,max:230,frequency:200},
 {id:'uhf',label:'ДМВ · 470–694 МГц',min:470,max:694,frequency:650},
];
export const tvBandFor=frequency=>TV_BANDS.find(b=>frequency>=b.min&&frequency<=b.max);
export function tvBandsFor(fmt){
 return TV_BANDS.filter(b=>b.id!=='vhf1'||!['bc-isdbt','bc-dvbt','bc-dvbt2'].includes(fmt.id));
}
export function selectedTvBand(fmt,id){return tvBandsFor(fmt).find(b=>b.id===id)||TV_BANDS[2];}
export function broadcastFrequencyAllowed(fmt,frequency) {
 return Number.isFinite(frequency) && (fmt.service==='tv'?tvBandsFor(fmt).some(b=>frequency>=b.min&&frequency<=b.max):frequency>=fmt.min&&frequency<=fmt.max);
}

export function broadcastPowerLimitKw(state,fmt,frequency=fmt.freqMHz){
 return !state.fullSandbox&&state.broadcast&&frequency>=30&&(fmt.service==='tv'||fmt.id==='bc-fm')?5:100;
}
export function enforceBroadcastPowerLimits(state){
 for(const station of state.stations){
  const fmt=broadcastFormat(station.formatId);if(!fmt)continue;
  const limitDbm=60+10*Math.log10(broadcastPowerLimitKw(state,fmt,station.freqMHz??fmt.freqMHz));
  if(station.powerDbm>limitDbm)station.powerDbm=limitDbm;
 }
}

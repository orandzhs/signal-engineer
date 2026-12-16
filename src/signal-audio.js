import {CELLULAR_MONITORS,synthesizeCellularMonitor} from './cellular-audio.js';
// SPDX-License-Identifier: AGPL-3.0-or-later
// Independent audible proxies, NOT upstream code, RF IQ or protocol encoders.
// Reference parameters / pinned upstream sources are documented in NOTICE.
export const SIGNAL_AUDIO_PROFILES=['nmt','gsm','damps','umts','cdma','lte','nr','am-radio','fm-radio','drm','dab','tv-pal','tv-secam','tv-ntsc','fm-video','digital-tv','cdmaone','dect','wimax','wifi'];
export const SIGNAL_AUDIO_TEXT={cdmaone:'cdmaOne / IS-95 · непрерывный DSSS-шум, учебный RAW-прокси',dect:'DECT · TDMA 10 мс / 24 слота, AM-прокси · без замедления',wimax:'WiMAX · условная кадровая OFDM-огибающая, не декодер',wifi:'Wi-Fi · пакетные всплески и маяки, условная огибающая','digital-tv':'Цифровое ТВ · условный шумовой профиль, не декодер',nmt:'NMT · FFSK 1200 бод / 1200–1800 Гц, служебный тон',gsm:'GSM · учебное TDMA-подражание ~217 Гц',damps:'D-AMPS · учебная 50 Гц временная структура',umts:CELLULAR_MONITORS.umts.label,cdma:'CDMA · широкополосная шумовая имитация',lte:CELLULAR_MONITORS.lte.label,nr:CELLULAR_MONITORS.nr.label,'am-radio':'AM · контрольный тон и шум','fm-radio':'FM · контрольные тоны, не радиопрограмма',drm:'DRM · шумовая имитация цифрового канала',dab:'DAB+ · шумовая имитация цифрового канала','tv-pal':'PAL · 625/50, строчная 15625 Гц','tv-secam':'SECAM · 625/50, строчная 15625 Гц','tv-ntsc':'NTSC · 525/59,94, строчная ~15734 Гц','fm-video':'ЧМ-видео · условный демодулированный растр 625/50'};
export function signalAudioProfile(format) {
 const id=format?.id||'';
 if(id.startsWith('umts'))return 'umts';
 if(id.startsWith('lte'))return 'lte';
 if(id.startsWith('nr'))return 'nr';
 if(id==='cdmaone')return 'cdmaone';
 if(id==='cdma450')return 'cdma';
 if(id==='dect')return 'dect';
 if(id.startsWith('wifi'))return 'wifi';
 if(id.startsWith('wimax')||id.startsWith('wibro'))return 'wimax';
 if(format?.service==='tv')return format.id==='bc-ntsc'?'tv-ntsc':format.id==='bc-secam'?'tv-secam':format.digital?'digital-tv':'tv-pal';
 if(format?.broadcast)return format.id==='bc-dabplus'?'dab':format.digital?'drm':format.id==='bc-fm'?'fm-radio':'am-radio';
 return null;
}
export function synthesizeSignature(profile,sampleRate=48000,seconds=2) {
 if(!SIGNAL_AUDIO_PROFILES.includes(profile))throw Error('Unknown signal audio profile');
 if(!Number.isFinite(sampleRate)||sampleRate<8000||sampleRate>192000||!Number.isFinite(seconds)||seconds<=0||seconds>4)throw Error('Invalid audio buffer size');
 if(CELLULAR_MONITORS[profile])return synthesizeCellularMonitor(profile,sampleRate,seconds);
 const out=new Float32Array(Math.floor(sampleRate*seconds));
 let seed=0x51a7cafe,phase=0,filtered=0,mean=0;
 const sine=(f,t)=>Math.sin(2*Math.PI*f*t);
 for(let n=0;n<out.length;n++) {
   const t=n/sampleRate;seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5;
   const noise=(seed>>>0)/2147483648-1;filtered=.7*filtered+.3*noise;
   let v=0;
   if(profile==='nmt') {
     const burst=t%.8<.24,bit=(Math.imul(Math.floor(t*1200)+7,1103515245)>>>13)&1;
     phase+=2*Math.PI*(bit?1200:1800)/sampleRate;
     v=burst?.36*Math.sin(phase):.035*sine(4015,t)+.09*filtered;
   } else if(profile==='cdmaone') {
     // Continuous spread-spectrum noise proxy; no invented TDMA gating.
     v=.36*noise+.12*filtered;
   } else if(profile==='dect') {
     // One occupied slot per 10 ms frame, smoothed slot edges (AM envelope).
     // SigIDWiki's recording is 100x slower; this proxy uses real-time framing.
     const slot=(t%.01)/(.01/24),edge=Math.min(1,slot/.12,(1-slot)/.12);
     v=(.32*noise+.14*sine(1100,t))*Math.max(0,edge);
   } else if(profile==='wimax') {
     // Illustrative 5 ms TDD frame, NOT a timing claim for every 802.16 PHY.
     const frame=(t*200)%1;
     const env=frame<.58?.8:frame<.65?.04:frame<.93?.48:.04;
     v=(.42*filtered+.12*noise)*env;
   } else if(profile==='wifi') {
     // Deterministic illustrative traffic; beacon interval 100 TU = 102.4 ms.
     // Packet lengths/load are teaching choices, not extracted recordings.
     const beacon=t%.1024<.0016,cell=Math.floor(t/.004);
     const traffic=((Math.imul(cell+19,1664525)>>>16)&15)<6;
     const packet=traffic&&t%.004<.0022;
     const env=beacon?1:packet?.72:.015;
     v=(.34*noise+.18*filtered)*env;
   } else if(profile==='gsm'||profile==='damps') {
     const hz=profile==='gsm'?650/3:50,duty=profile==='gsm'?1/8:1/3;
     const gate=(t*hz)%1<duty?1:.05;
     v=(.6*filtered+.16*sine(hz,t))*gate;
   } else if(profile.startsWith('tv-')||profile==='fm-video') {
     const ntsc=profile==='tv-ntsc',field=ntsc?60000/1001:50,line=ntsc?15750000/1001:15625;
     // Raster rhythm + faint line whistle; suppress above safe Nyquist margin.
     const raster=.13*sine(field,t)+.05*sine(field*2,t);
     const whistle=line<sampleRate*.45?.018*sine(line,t):0;
     const sync=(t*field)%1<.07?.04*filtered:.16*filtered;
     v=raster+whistle+sync+(profile==='fm-video'?.05*sine(1000+250*sine(2,t),t):0);
   } else if(profile==='am-radio'||profile==='fm-radio') {
     v=.13*sine(440,t)+.07*sine(1000,t)+.1*filtered;
     if(profile==='am-radio')v*=.7+.3*sine(3,t);
   } else {
     const hz=({umts:100,cdma:50,lte:100,nr:200,drm:10,dab:125/3})[profile]||100;
     v=filtered*(.5+.08*sine(hz,t))+.025*sine(hz,t);
   }
   const fade=Math.min(1,n/(sampleRate*.008),(out.length-1-n)/(sampleRate*.008));
   out[n]=Math.max(-.8,Math.min(.8,v))*Math.max(0,fade);mean+=out[n];
 }
 // Remove DC without compromising the quiet loop endpoints.
 mean/=out.length;
 for(let n=0;n<out.length;n++)out[n]-=mean*Math.min(1,n/128,(out.length-1-n)/128);
 return out;
}

// SPDX-License-Identifier: AGPL-3.0-or-later
// Reduced-bandwidth complex-baseband teaching receiver, not a 3GPP encoder.
// Audio is AC-coupled AM envelope detection, not decoded speech or RF recording.
export const CELLULAR_MONITORS = {
 umts:{label:'3G WCDMA · AM-огибающая · синтез I/Q, не запись',rate:240000},
 lte:{label:'4G LTE FDD · AM-огибающая · синтез OFDM, не запись',rate:240000},
 nr:{label:'5G NR n78 TDD · AM-огибающая · синтез CP-OFDM, не запись',rate:480000}
};
// Explicit example scheduling, not universal downlink timing for all networks.
export function cellularActivity(profile,t) {
 if(profile==='umts')return 1; // Continuous FDD downlink, never GSM-like gating.
 if(profile==='lte')return t%.005<.0007?1:t%.001<.00021?.85:.38; // illustrative control/data power
 const slot=Math.floor((t%.005)/.0005);
 return slot<7?1:slot===7?.4:.025; // example DD...S UU, 5 ms TDD period
}
export function synthesizeCellularMonitor(profile,sampleRate,seconds,demodulation='AM') {
 if(!['AM','NFM'].includes(demodulation))throw Error('Invalid detector');
 const config=CELLULAR_MONITORS[profile];
 if(!config||!Number.isFinite(sampleRate)||sampleRate<8000||sampleRate>192000||!Number.isFinite(seconds)||seconds<=0||seconds>4)throw Error('Invalid cellular monitor request');
 const out=new Float32Array(Math.floor(sampleRate*seconds));
 const rate=config.rate,step=rate/sampleRate;
 let seed=0x937ac721,lp=0,dc=0,lastI=0,lastQ=0,next=0;
 const random=()=>{seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5;return (seed>>>0)/2147483648-1;};
 const re=new Float64Array(16),im=new Float64Array(16);
 const blockI=new Float64Array(17),blockQ=new Float64Array(17);
 const cos=Float64Array.from({length:256},(_,n)=>Math.cos(2*Math.PI*Math.floor(n/16)*(n%16)/16));
 const sin=Float64Array.from({length:256},(_,n)=>Math.sin(2*Math.PI*Math.floor(n/16)*(n%16)/16));
 const dcAlpha=1-Math.exp(-2*Math.PI*25/rate);
 let pos=17,previousI=0,previousQ=0;
 // Audio low-pass BEFORE decimation; four cascaded poles, then DC removal.
 const cutoff=Math.min(3200,sampleRate*.3),a=1-Math.exp(-2*Math.PI*cutoff/rate);
 let f1=0,f2=0,f3=0;
 for(let n=0;n<Math.ceil(out.length*step);n++) {
  const t=n/rate;let i,q;
  if(profile==='umts') {
   // Aggregate many scrambled channels as complex noise, not chip-rate emulation.
   i=(random()+random()+random())*.34;q=(random()+random()+random())*.34;
   i=.3*lastI+.7*i;q=.3*lastQ+.7*q;lastI=i;lastQ=q;
   // Small illustrative slot-power change, 15 slots / 10 ms; continuous carrier.
   const gain=1+.035*(Math.floor(t*1500)%3-1);i*=gain;q*=gain;
  } else {
   if(pos>=17) {
    re.fill(0);im.fill(0);
    for(let k=1;k<16;k++) { // DC carrier left empty; independent QPSK data
     re[k]=random()>0?1:-1;im[k]=random()>0?1:-1;
    }
    // Small direct IFFT: 16 carriers, 15/30 kHz spacing, one-sample CP.
    // Only a narrow slice, not full LTE/NR channel bandwidth or resource mapping.
    for(let j=0;j<16;j++) {
     let x=0,y=0;
     for(let k=1;k<16;k++) {const c=cos[j*16+k],s=sin[j*16+k];x+=re[k]*c-im[k]*s;y+=re[k]*s+im[k]*c;}
     blockI[j+1]=x/Math.sqrt(30);blockQ[j+1]=y/Math.sqrt(30);
    }
    blockI[0]=blockI[16];blockQ[0]=blockQ[16];pos=0;
   }
   const gain=cellularActivity(profile,t);
   i=blockI[pos]*gain;q=blockQ[pos++]*gain;
  }
  // Quadrature discriminator: phase difference of consecutive complex samples.
  const envelope=demodulation==='NFM'
    ?Math.atan2(q*previousI-i*previousQ,i*previousI+q*previousQ)/Math.PI
    :Math.hypot(i,q);
  previousI=i;previousQ=q;
  f1+=a*(envelope-f1);f2+=a*(f1-f2);f3+=a*(f2-f3);lp+=a*(f3-lp);
  dc+=dcAlpha*(lp-dc);
  if(n>=next*step&&next<out.length)out[next++]=Math.tanh((lp-dc)*2)*.55;
 }
 for(let n=0;n<out.length;n++)out[n]*=Math.max(0,Math.min(1,n/(sampleRate*.008),(out.length-1-n)/(sampleRate*.008)));
 return out;
}

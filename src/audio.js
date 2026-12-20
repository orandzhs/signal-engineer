import {tvTestTone} from './tv-audio.js';
import { SIGNAL_AUDIO_PROFILES, synthesizeSignature } from './signal-audio.js';
// SPDX-License-Identifier: AGPL-3.0-or-later
// SPDX-FileCopyrightText: Copyright (C) 2026 orandzhs
// Signal Engineer: free software under GNU AGPL v3.0 or later; see LICENSE.

// Calm SDR-style WebAudio: UI blips on one bus, VFO receiver monitor on a separately muted bus.
// Everything is synthesized locally (no audio files); receiver audio ALWAYS starts muted.
import { clamp } from './utils.js';

export function rxProfileOf(sig, powerDbm = -110, squelch = -128) {
  if (!sig || powerDbm <= squelch) return 'noise';
  if (sig.kind === 'rogue') return 'rogue';
  if (sig.audioKind) return sig.audioKind;
  if (sig.kind === 'gsm') return 'gsm';
  if (sig.kind === 'damps') return 'damps';
  if (sig.kind === 'tone' || sig.kind === 'ssb') return 'beacon';
  const f = sig.fcMHz || 1800;
  if (f >= 3200) return 'nr';
  if (f >= 1950 && f < 2400) return 'umts';
  if (f >= 910 && f < 1200) return 'gsm';
  if (f < 900) return 'damps';
  return 'lte';
}

// Audible monitor AGC, not a claim that the digital payload can be decoded.
export function weakSignalGain(powerDbm){return clamp((powerDbm+128)/18,0,1);}

export class RadioAudio {
  constructor() {
    this.ctx = null;
    this.enabled = false;   // master console sound (UI blips + master gate)
    this.demodulation='NFM';
    this.rxMuted = true;    // VFO monitor is muted by default on every launch
    this.rxLevel = 0.82;
    this.master = null;
    this.uiBus = null;
    this.rxBus = null;
    this.comp = null;
    this.noiseGain = null;
    this.noiseFilter = null;
    this.modGain = null;
    this.toneOsc = null;
    this.toneGain = null;
    this.dataOsc = null;
    this.dataGain = null;
    this.dataFilter = null;
    this.lfoOsc = null;
    this.lfoLp = null;
    this.lfoDepth = null;
    this.wobOsc = null;
    this.wobDepth = null;
    this.signatureCache=new Map();this.signatureSource=null;this.signatureGain=null;this.signatureProfile=null;
    this.lastProfile = 'noise';
    this.lastRxTarget = 0;
    this.lastPaused = null;
    this.lastLfoHz = 0;
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', () => this._applyRxGate(this.lastPaused));
    }
  }

  ensure() {
    if (this.ctx) return true;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      const ctx = new AC();
      this.ctx = ctx;
      this.master = ctx.createGain();
      this.master.gain.value = 0;
      this.master.connect(ctx.destination);

      this.uiBus = ctx.createGain();
      this.uiBus.gain.value = 1;
      this.uiBus.connect(this.master);

      this.rxBus = ctx.createGain();
      this.rxBus.gain.value = 0; // hard-muted until explicit unmute
      this.comp = ctx.createDynamicsCompressor();
      this.comp.threshold.value = -18;
      this.comp.knee.value = 16;
      this.comp.ratio.value = 4;
      this.comp.attack.value = 0.008;
      this.comp.release.value = 0.18;
      this.rxHighpass=ctx.createBiquadFilter();this.rxHighpass.type='highpass';this.rxHighpass.frequency.value=180;
      this.rxLowpass=ctx.createBiquadFilter();this.rxLowpass.type='lowpass';this.rxLowpass.frequency.value=3000;this.rxLowpass.Q.value=.707;
      this.rxLowpass2=ctx.createBiquadFilter();this.rxLowpass2.type='lowpass';this.rxLowpass2.frequency.value=3000;this.rxLowpass2.Q.value=.707;
      this.rxBus.connect(this.rxHighpass).connect(this.rxLowpass).connect(this.rxLowpass2).connect(this.comp).connect(this.master);

      this.modGain = ctx.createGain();
      this.modGain.gain.value = 1;
      this.modGain.connect(this.rxBus);

      this.signatureGain=ctx.createGain();this.signatureGain.gain.value=0;
      this.signatureFilter=ctx.createBiquadFilter();this.signatureFilter.type='lowpass';this.signatureFilter.frequency.value=12000;
      this.signatureGain.connect(this.signatureFilter);this.signatureFilter.connect(this.rxBus);
      // Looping pinkish noise buffer (2 s).
      const len = ctx.sampleRate * 2;
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const d = buf.getChannelData(0);
      let last = 0;
      for (let i = 0; i < len; i++) {
        const w = Math.random() * 2 - 1;
        last = 0.82 * last + 0.18 * w;
        d[i] = last * 1.8;
      }
      const src = ctx.createBufferSource();
      src.buffer = buf; src.loop = true;
      this.noiseFilter = ctx.createBiquadFilter();
      this.noiseFilter.type = 'bandpass';
      this.noiseFilter.frequency.value = 1100;
      this.noiseFilter.Q.value = 0.8;
      this.noiseGain = ctx.createGain();
      this.noiseGain.gain.value = 0;
      src.connect(this.noiseFilter).connect(this.noiseGain).connect(this.modGain);
      src.start();

      // Heterodyne / narrow carrier / repeater self-oscillation ring.
      this.toneOsc = ctx.createOscillator();
      this.toneOsc.type = 'sine';
      this.toneOsc.frequency.value = 700;
      this.toneGain = ctx.createGain();
      this.toneGain.gain.value = 0;
      this.toneOsc.connect(this.toneGain).connect(this.modGain);
      this.toneOsc.start();

      // Low digital texture (frame hum / TDMA / coded voice), gently low-passed.
      this.dataOsc = ctx.createOscillator();
      this.dataOsc.type = 'triangle';
      this.dataOsc.frequency.value = 130;
      this.dataFilter = ctx.createBiquadFilter();
      this.dataFilter.type = 'lowpass';
      this.dataFilter.frequency.value = 800;
      this.dataGain = ctx.createGain();
      this.dataGain.gain.value = 0;
      this.dataOsc.connect(this.dataFilter).connect(this.dataGain).connect(this.modGain);
      this.dataOsc.start();

      // Smoothed AM for TDMA bursts (GSM 216.7 Hz, D-AMPS 50 Hz) without harsh clicks.
      this.lfoOsc = ctx.createOscillator();
      this.lfoOsc.type = 'square';
      this.lfoOsc.frequency.value = 100;
      this.lfoLp = ctx.createBiquadFilter();
      this.lfoLp.type = 'lowpass';
      this.lfoLp.frequency.value = 650;
      this.lfoDepth = ctx.createGain();
      this.lfoDepth.gain.value = 0;
      this.lfoOsc.connect(this.lfoLp).connect(this.lfoDepth).connect(this.modGain.gain);
      this.lfoOsc.start();

      // Slow pitch wobble for an unstable illegal repeater / drifting beacon.
      this.wobOsc = ctx.createOscillator();
      this.wobOsc.type = 'sine';
      this.wobOsc.frequency.value = 1.9;
      this.wobDepth = ctx.createGain();
      this.wobDepth.gain.value = 0;
      this.wobOsc.connect(this.wobDepth).connect(this.toneOsc.frequency);
      this.wobOsc.start();
      return true;
    } catch {
      return false;
    }
  }

  isRxAudible() {
    return !!(this.enabled && !this.rxMuted && this.ctx && this.ctx.state !== 'closed');
  }

  async setEnabled(on) {
    const want = !!on;
    if (want) {
      if (!this.ensure()) { this.enabled = false; return false; }
      try { await this.ctx.resume(); } catch { /* ignore */ }
      this.enabled = true;
    } else {
      this.enabled = false;
      // Turning console sound off also returns the receiver monitor to its safe muted default.
      this.rxMuted = true;
      this._applyRxGate(true);
    }
    if (this.ctx && this.master) {
      const t = this.ctx.currentTime;
      this.master.gain.cancelScheduledValues(t);
      this.master.gain.setTargetAtTime(this.enabled ? 0.35 : 0, t, 0.08);
    }
    if (this.enabled) this._applyRxGate(this.lastPaused);
    return this.enabled;
  }

  async setRxMuted(muted) {
    const next = !!muted;
    if (!next) {
      const ok = await this.setEnabled(true);
      if (!ok) { this.rxMuted = true; return false; }
    }
    this.rxMuted = next;
    this._applyRxGate(this.lastPaused);
    return this.isRxAudible();
  }

  _applyRxGate(paused) {
    if (!this.ctx || !this.rxBus) { this.lastRxTarget = 0; return; }
    if (paused != null) this.lastPaused = !!paused;
    const hidden = typeof document !== 'undefined' && !!document.hidden;
    const audible = this.isRxAudible() && !this.lastPaused && !hidden;
    const target = audible ? this.rxLevel : 0;
    const t = this.ctx.currentTime;
    if (target !== this.lastRxTarget) {
      this.rxBus.gain.cancelScheduledValues(t);
      this.rxBus.gain.setTargetAtTime(target, t, target > 0 ? 0.10 : 0.045);
      this.lastRxTarget = target;
    }
  }

  _signature(profile,level) {
    if(!this.ctx||!this.signatureGain)return;
    if(!SIGNAL_AUDIO_PROFILES.includes(profile))level=0;
    const key=profile+':'+this.demodulation;
    if(level>0 && key!==this.signatureProfile) {
      const ctx=this.ctx,t=ctx.currentTime;
      if(this.signatureSource){try{this.signatureSource.stop(t+.025);}catch{}}
      let buffer=this.signatureCache.get(key);
      if(!buffer){const pcm=synthesizeSignature(profile,ctx.sampleRate,2,this.demodulation);buffer=ctx.createBuffer(1,pcm.length,ctx.sampleRate);buffer.copyToChannel(pcm,0);if(this.signatureCache.size>=12)this.signatureCache.delete(this.signatureCache.keys().next().value);this.signatureCache.set(key,buffer);}
      const source=ctx.createBufferSource();source.buffer=buffer;source.loop=true;
      source.onended=()=>source.disconnect();source.connect(this.signatureGain);source.start(t+.025);this.signatureSource=source;this.signatureProfile=key;
      this.signatureGain.gain.cancelScheduledValues(t);this.signatureGain.gain.setValueAtTime(0,t);this.signatureGain.gain.setTargetAtTime(level,t+.025,.04);
    } else this.signatureGain.gain.setTargetAtTime(level,this.ctx.currentTime,.05);
  }

  update({ powerDbm = -110, snrDb = 0, squelch = -128, offTuneHz = 0, jammed = false, paused = false, signal = null, noiseDbm = -105, receiverBandwidthHz = 20e6 } = {}) {
    const prof = rxProfileOf(signal, powerDbm, squelch);
    this.lastProfile = prof;
    if (!this.ctx) return;
    this._applyRxGate(!!paused);
    if (!this.isRxAudible()) return;

    const t = this.ctx.currentTime;
    const audioCutoff=Math.min(this.demodulation==='AM'?4500:3000,Math.max(100,receiverBandwidthHz/2));
    this.rxHighpass?.frequency.setTargetAtTime(this.demodulation==='AM'?60:180,t,.06);
    this.rxLowpass?.frequency.setTargetAtTime(audioCutoff,t,.06);
    this.rxLowpass2?.frequency.setTargetAtTime(audioCutoff,t,.06);
    if(this.signatureFilter)this.signatureFilter.frequency.setTargetAtTime(clamp(receiverBandwidthHz/2,100,Math.min(16000,this.ctx.sampleRate*.45)),t,.06);
    const strong = clamp((powerDbm + 110) / 38, 0, 1);
    const snrN = clamp(snrDb / 28, 0, 1);
    const open = !paused && prof !== 'noise';
    const off = open ? Math.abs(offTuneHz || 0) : 9e6;
    const bwHz = Math.max(30e3, (signal && signal.bwMHz ? signal.bwMHz : 4) * 1e6);
    const narrow = prof === 'gsm' || prof === 'damps' || prof === 'beacon';
    const coreHz = narrow ? Math.min(220e3, Math.max(60e3, bwHz * 0.6)) : bwHz * 0.42;
    const skirtHz = narrow ? 750e3 : Math.max(2.5e6, bwHz * 0.35);
    const tune = open ? (off <= coreHz ? 1 : clamp(1 - (off - coreHz) / skirtHz, 0.12, 1)) : 0;
    const het = open && off > coreHz * 0.7 && off < coreHz + skirtHz ? clamp(1 - Math.abs(off - coreHz) / skirtHz, 0, 1) * strong : 0;
    const lvl = tune * (0.35 + 0.65 * strong)*weakSignalGain(powerDbm);
    const hasSignature=SIGNAL_AUDIO_PROFILES.includes(prof);
    this._signature(prof,hasSignature&&open?.24*lvl*(.4+.6*snrN):0);

    let nf = 1000, nq = 0.8, ng = 0.014 + (noiseDbm + 106) * 0.001;
    let tg = 0, tf = 520 + clamp(off / 6e6, 0, 1) * 900;
    let dg = 0, df = 120, dlp = 700;
    let lfoHz = 100, lfoLp = 650, am = 0, wob = 0;

    if (prof === 'noise') {
      // Between carriers: quiet band hiss, slightly brighter near the noise floor rise.
      nf = 820 + strong * 500; nq = 0.7;
      ng = clamp(0.012 + (jammed ? 0.008 : 0) + (1 - strong) * 0.006, 0.01, 0.026);
    } else if(prof==='tv-sound'){
      nf=1600;nq=.7;ng=.004*(1-snrN);tg=.035*lvl;tf=tvTestTone(t,signal.tvAudioSystem);dg=0;am=0;wob=0;
    } else if (prof === 'lte' || prof === 'nr') {
      const isNr = prof === 'nr';
      nf = isNr ? 1650 : 1250; nq = isNr ? 0.45 : 0.62;
      ng = (isNr ? 0.052 : 0.046) * lvl + (1 - snrN) * 0.012 * lvl;
      lfoHz = isNr ? 200 : 100; am = isNr ? 0.05 : 0.035; lfoLp = 400;
      df = isNr ? 160 : 100; dg = 0.0045 * lvl; dlp = 320;
      tg = het * 0.012;
    } else if (prof === 'umts' || prof === 'cdma') {
      nf = 960; nq = 0.85;
      ng = 0.042 * lvl + (1 - snrN) * 0.01 * lvl;
      lfoHz = 100; am = 0.08; lfoLp = 350;
      df = 130; dg = 0.005 * lvl; dlp = 380;
      tg = het * 0.012;
    } else if (prof === 'gsm') {
      // GSM: narrow 200 kHz channel; traffic bursts give the familiar ~217 Hz TDMA buzz (softened).
      const bursts = !!(signal && signal.bursts);
      nf = 820; nq = 1.35;
      ng = (bursts ? 0.034 : 0.028) * lvl;
      lfoHz = 216.7; am = bursts ? 0.40 : 0.20; lfoLp = 780;
      df = 216.7; dg = (bursts ? 0.010 : 0.005) * lvl; dlp = 620;
      tf = off <= coreHz ? 433.4 : 360 + clamp(off / 1.4e6, 0, 1) * 820;
      tg = (off <= coreHz ? 0.0035 * lvl : het * 0.018);
    } else if (prof === 'damps') {
      // D-AMPS / IS-54-136: 30 kHz TDMA carrier, 40 ms frame -> gentle 50 Hz slot cadence + coded-voice texture.
      nf = 640; nq = 1.8;
      ng = 0.024 * lvl;
      lfoHz = 50; am = signal && signal.pulsing ? 0.34 : 0.22; lfoLp = 380;
      df = 175 + Math.sin(t * 2.7) * 32; dg = 0.012 * lvl; dlp = 540;
      tf = off <= coreHz ? 350 : 320 + clamp(off / 1.2e6, 0, 1) * 760;
      tg = off <= coreHz ? 0.005 * lvl : het * 0.018;
    } else if (prof === 'nmt') {
      // An illustrative narrow FM carrier, not a recorded conversation.
      nf = 650; nq = 1.6; ng = 0.025 * lvl; lfoHz = 4; am = 0.08; lfoLp = 280;
      tf = 520; tg = 0.004 * lvl;
    } else if (prof === 'beacon') {
      const pulsing = !!(signal && (signal.pulsing || signal.kind === 'ssb'));
      const gate = pulsing ? (Math.sin(t * (signal && signal.kind === 'ssb' ? 12 : 3.4)) > 0.2 ? 1 : 0.15) : 1;
      nf = 900; nq = 1.0; ng = 0.012 + (1 - tune) * 0.008;
      tf = 460 + clamp(off / 2e6, 0, 1) * 680;
      tg = (off <= coreHz ? 0.018 * strong : het * 0.020) * gate;
      wob = signal && signal.kind === 'ssb' ? 0 : 3;
    } else if (prof === 'rogue') {
      // Illegal repeater: amplified rough noise + quiet unstable self-oscillation "ring" at passband edge.
      nf = 1150; nq = 0.78;
      ng = (0.048 + (1 - snrN) * 0.014) * Math.max(0.35, lvl);
      lfoHz = 3.8; am = 0.12; lfoLp = 120;
      df = 108; dg = 0.006 * Math.max(0.3, lvl); dlp = 300;
      tf = 730 + Math.sin(t * 3.8) * 14 + clamp(off / 4e6, 0, 1) * 150;
      tg = (0.016 + 0.005 * Math.sin(t * 2.6)) * Math.max(0.3, strong) * Math.max(0.4, tune);
      wob = 22;
    }

    if(['umts','lte','nr','nmt','damps','tv-pal','tv-secam','tv-ntsc','fm-video'].includes(prof)){ng=.008*(1-snrN)*lvl;tg=0;dg=0;am=0;wob=0;}
    else if(hasSignature){ng*=.45;tg*=.3;dg*=.3;}
    this.noiseFilter.frequency.setTargetAtTime(nf, t, 0.08);
    this.noiseFilter.Q.setTargetAtTime(nq, t, 0.08);
    this.noiseGain.gain.setTargetAtTime(clamp(ng, 0, 0.09), t, 0.07);

    this.toneOsc.frequency.setTargetAtTime(clamp(tf, 90, 2200), t, 0.05);
    this.toneGain.gain.setTargetAtTime(clamp(tg, 0, 0.03), t, 0.05);
    this.wobDepth.gain.setTargetAtTime(wob, t, 0.08);

    this.dataOsc.frequency.setTargetAtTime(clamp(df, 35, 600), t, 0.05);
    this.dataFilter.frequency.setTargetAtTime(dlp, t, 0.06);
    this.dataGain.gain.setTargetAtTime(clamp(dg, 0, 0.02), t, 0.06);

    if (Math.abs(lfoHz - this.lastLfoHz) > 0.5) {
      this.lfoOsc.frequency.setTargetAtTime(lfoHz, t, 0.05);
      this.lastLfoHz = lfoHz;
    }
    this.lfoLp.frequency.setTargetAtTime(lfoLp, t, 0.06);
    this.lfoDepth.gain.setTargetAtTime(am, t, 0.07);
    this.modGain.gain.setTargetAtTime(1 - am, t, 0.07);
  }

  blip(kind = 'click') {
    if (!this.ctx || !this.enabled) return;
    try {
      const t = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      const cfg = {
        click: [1350, 0.025, 0.025, 'triangle'],
        ok: [880, 0.06, 0.12, 'sine'],
        place: [520, 0.06, 0.09, 'triangle'],
        warn: [330, 0.07, 0.16, 'sawtooth'],
        alarm: [620, 0.08, 0.22, 'square'],
      }[kind] || [1000, 0.04, 0.05, 'sine'];
      osc.type = cfg[3];
      osc.frequency.setValueAtTime(cfg[0], t);
      if (kind === 'ok') osc.frequency.exponentialRampToValueAtTime(1320, t + cfg[2]);
      if (kind === 'alarm') osc.frequency.setValueAtTime(460, t + 0.1);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(cfg[1], t + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, t + cfg[2]);
      osc.connect(g).connect(this.uiBus || this.master);
      osc.start(t); osc.stop(t + cfg[2] + 0.02);
    } catch { /* ignore */ }
  }
}

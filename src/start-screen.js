import {ACCENTS,accentById} from './theme.js';
import {autoSlot} from './saves.js';
// SPDX-License-Identifier: AGPL-3.0-or-later
// SPDX-FileCopyrightText: Copyright (C) 2026 orandzhs
// Signal Engineer: free software under GNU AGPL v3.0 or later; see LICENSE.

// Title / network-monitor screen in neutral monochrome graphite.
// The waterfall backdrop is procedural (canvas, ~0 KB) instead of embedding a multi-MB GIF.
import { MISSIONS, formatById, shiftsCompleted, isDampsUnlocked } from './data.js';
import { clamp, lerp, escapeHtml, storage, mulberry32 } from './utils.js';
import { openModal, closeModal, isModalOpen, toast, showHelp, showCareer, showPitch, showFact } from './ui.js';
import { showTraining } from './academy.js';

const TICKS = [[700, 0], [900, 0.10], [1800, 0.38], [2100, 0.50], [2600, 0.66], [3500, 0.90], [3800, 1]];

function fToX(f) {
  for (let i = 0; i < TICKS.length - 1; i++) {
    const [f0, x0] = TICKS[i], [f1, x1] = TICKS[i + 1];
    if (f <= f1) return lerp(x0, x1, clamp((f - f0) / (f1 - f0), 0, 1));
  }
  return 1;
}

const LOCK_SVG = '<svg viewBox="0 0 12 14" width="10" height="12" fill="none" aria-hidden="true"><rect x="1.5" y="6" width="9" height="6.5" rx="1.2" stroke="currentColor" stroke-width="1.2"/><path d="M3.5 6V4a2.5 2.5 0 0 1 5 0v2" stroke="currentColor" stroke-width="1.2"/></svg>';

// Monitor chips mirror the attached concept: GSM 900, DCS/LTE 1800, UMTS/LTE 2100, LTE, NR n78 and archive D-AMPS.
const MONITOR_CHIPS = [
  { fmt: 'gsm900', tag: 'GSM · 2G', big: '900', unit: 'МГц', x: 942 },
  { fmt: 'lte1800', tag: 'DCS / LTE B3', big: '1800', unit: 'МГц', x: 1842 },
  { fmt: 'umts2100', tag: 'UMTS / LTE B1', big: '2100', unit: 'МГц', x: 2135 },
  { fmt: 'lte2600', tag: '4G · LTE B7', big: '2600', unit: 'МГц', x: 2640 },
  { fmt: 'nr3500', tag: '5G · NR n78', big: '3500', unit: 'МГц', x: 3520 },
];

export class StartScreen {
  constructor(game) {
    this.game = game;
    this.el = document.getElementById('start-screen');
    this.isOpen = false;
    this.hasEntered = false;
    this.selectedId = 'lte1800';
    this.crt = storage.get('efir_crt', false) === true;
    this.denoise = storage.get('efir_start_denoise', true) !== false;
    this.liveBg = storage.get('efir_start_live', false) === true;
    this.bgDirty = true;
    this.reduceMotion = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    this.acc = 0;
    this.clockAcc = 0;
    this.rng = mulberry32(80416);

    this.wfCanvas = document.getElementById('start-waterfall');
    this.monCanvas = document.getElementById('start-spectrum');
    // Render enough samples for desktop backdrops instead of stretching 192×120.
    this.bw = 768; this.bh = 240;
    this.buf = document.createElement('canvas');
    this.buf.width = this.bw; this.buf.height = this.bh;
    this.bctx = this.buf.getContext('2d');
    this.img = this.bctx.createImageData(this.bw, this.bh);
    this.carriers = [
      { r: 0.075, w: 1.15, a: 0.86, sp: 0.21, mod: 0.9, ph: 0.4 },
      { r: 0.215, w: 0.95, a: 0.66, sp: 0.17, mod: 0.6, ph: 2.1 },
      { r: 0.355, w: 1.45, a: 0.95, sp: 0.13, mod: 0.8, ph: 1.2 },
      { r: 0.490, w: 0.85, a: 0.58, sp: 0.25, mod: 1.1, ph: 3.7 },
      { r: 0.640, w: 1.25, a: 0.88, sp: 0.15, mod: 0.7, ph: 4.4 },
      { r: 0.790, w: 0.90, a: 0.62, sp: 0.19, mod: 0.5, ph: 5.2 },
      { r: 0.910, w: 1.35, a: 0.92, sp: 0.12, mod: 0.85, ph: 2.8 },
    ];
    this.rowIndex = 0;
    this.prevRow = new Float32Array(this.bw).fill(0.14);
    // Seed history backwards from the same clock used by incoming rows.
    // Using page time here made a visible seam between the seed and live data.
    this.waterfallTime = 0;
    for (let r = 0; r < this.bh; r++) this._writeRow(r, -r / 12, true);
    window.addEventListener('resize', () => { this.bgDirty = true; });
    this._bind();
    this._applyPrefs();
  }

  _bind() {
    const on = (id, fn) => { const b = document.getElementById(id); if (b) b.addEventListener('click', fn); };
    on('start-main-play', () => this.togglePlayMenu());
    on('start-play-back', () => this.togglePlayMenu(false));
    on('start-exit', () => this.confirmExit());
    on('start-primary', () => this.startPath());
    on('start-continue', () => {if(this.game.state&&!this.game.state.finished)this.close();});
    on('start-new-game', () => this.showNewGame());
    on('start-new-back', () => this.backMenu());
    on('start-load-game', () => this.game.openSaves({loadOnly:true}));
    on('start-close-link', () => this.close());
    on('start-levels', () => this.game.openMissions({ canClose: true }));
    on('start-full-sandbox', () => this.game.openFullSandbox());
    on('start-retro', () => this.game.openRetro());
    on('start-broadcast', () => this.game.openBroadcast());
    on('start-city', () => this.game.openCity());
    on('start-training', () => showTraining(this.game));
    on('start-help', () => showHelp());
    on('start-career', () => showCareer());
    on('start-pitch', () => showPitch());
    on('start-settings-btn', () => this.openSettings());
    on('start-crt', () => { this.crt = !this.crt; storage.set('efir_crt', this.crt); this._applyPrefs(); this.game.audio.blip('click'); });
    on('start-sound', async () => { await this.game.toggleAudio(); this.syncChrome(); });
    on('start-try-format', () => {
      const fmt = formatById(this.selectedId);
      this.game.tryFormatFromMonitor(fmt.id);
    });
  }

  _applyPrefs() {
    this.bgDirty = true;
    document.body.classList.toggle('crt-enabled',this.crt);
    if (!this.el) return;
    this.el.classList.toggle('no-crt', !this.crt);
    const b = document.getElementById('start-crt');
    if (b) { b.textContent = `ЛИНИИ ЭЛТ: ${this.crt ? 'ВКЛ' : 'ВЫКЛ'}`; b.setAttribute('aria-pressed', String(this.crt)); }
  }

  syncChrome() {
    const snd = document.getElementById('start-sound');
    if (snd) {
      const en = !!(this.game.audio && this.game.audio.enabled);
      snd.textContent = en ? 'Звук: вкл' : 'Звук: выкл';
      snd.classList.toggle('active', en);
    }
  }

  open({ initial = false } = {}) {
    if (!this.el) return;
    closeModal();
    this.isOpen = true;
    document.getElementById('start-main-menu')?.classList.remove('hidden');
    document.getElementById('start-new-options')?.classList.add('hidden');
    document.getElementById('start-play-options')?.classList.add('hidden');
    document.getElementById('start-main-play')?.setAttribute('aria-expanded','false');
    this.el.classList.remove('hidden');
    this.el.dataset.initial = initial && !this.hasEntered ? '1' : '0';
    this.bgDirty = true;
    this.syncChrome();
    this.render();
    this._updateClock();
  }

  close({ silent = false } = {}) {
    closeModal();
    if (!this.el) return;
    this.isOpen = false;
    this.hasEntered = true;
    this.el.classList.add('hidden');
    if (!silent) this.game.audio.blip('ok');
  }

  togglePlayMenu(open) {
    if(open===false){closeModal();document.getElementById('start-main-play')?.focus();return;}
    this.render();
    openModal({title:'Играть',narrow:true,panelClass:'play-menu-dialog',html:'<div data-play-mount></div>',onMount:back=>{
      const panel=document.getElementById('start-play-options');
      panel.classList.remove('hidden');back.querySelector('[data-play-mount]').appendChild(panel);
      document.getElementById(this.game.state&&!this.game.state.finished?'start-continue':'start-new-game')?.focus();
    }});
  }

  showNewGame(){
    closeModal();
    document.getElementById('start-play-options').classList.add('hidden');
    document.getElementById('start-main-menu').classList.add('hidden');
    document.getElementById('start-new-options').classList.remove('hidden');
    this.render();document.getElementById('start-primary')?.focus();
  }

  backMenu(){
    if(!document.getElementById('start-new-options').classList.contains('hidden')){document.getElementById('start-new-options').classList.add('hidden');document.getElementById('start-main-menu').classList.remove('hidden');this.togglePlayMenu(true);return;}
    if(!document.getElementById('start-play-options').classList.contains('hidden')){this.togglePlayMenu(false);return;}
    this.close();
  }

  confirmExit() {
    openModal({title:'Выйти из игры?',narrow:true,html:'<p>Сохраним текущую игру перед выходом. Если браузер не разрешит закрыть вкладку автоматически, её можно закрыть вручную.</p>',actions:[
      {label:'Отмена',onClick:()=>closeModal()},
      {label:'Сохранить и выйти',kind:'btn-accent',onClick:()=>{
        if(this.game.state&&!this.game.saveSession(autoSlot(this.game.state)))return;
        this.game._saveGameClock();
        window.close();
        // Most browsers prohibit scripts from closing tabs opened by the user.
        closeModal();
        toast('Теперь вкладку можно закрыть вручную','info',this.game.state?'Текущая игра сохранена.':'');
      }}
    ]});
  }

  nextMissionId() {
    return ['m1', 'm2', 'm3'].find(id => !(this.game.progress[id] && this.game.progress[id].stars > 0)) || 'city';
  }

  startPath() {
    const st = this.game.state;
    const next = this.nextMissionId();
    if (next === 'city') { this.game.openCity(); return; }
    // Fresh untouched shift already matches the next step -> just walk into the console.
    if (st && st.missionId === next && !st.finished && st.elapsed < 4 && !st.stations.length && st.build.placed.size === 0) {
      this.close();
      this.game.renderAll();
      return;
    }
    this.game.startMission(next);
  }

  render() {
    if (!this.el) return;
    const g = this.game;
    const prog = g.progress || {};
    const done = shiftsCompleted(prog);
    const unlocked = isDampsUnlocked(prog);
    const next = this.nextMissionId();
    const primary = document.getElementById('start-primary');
    if (primary) {
      primary.innerHTML = done === 0 ? '▶ Начать обучение · Уровень 1'
        : (done < 3 ? `▶ Продолжить обучение · Уровень ${next.slice(1)}` : '▶ Играть · Приморский край');
      primary.dataset.next = next;
    }
    const st = g.state;
    const cont = document.getElementById('start-continue');
    if(cont){cont.textContent='Продолжить';cont.disabled=!st||!!st.finished;cont.title=cont.disabled?'Нет незавершённой игры':`Вернуться: ${st.mission.title}`;}
    for (const id of ['start-city', 'start-retro','start-broadcast']) { const b = document.getElementById(id); if (b) { b.classList.toggle('locked', !unlocked); b.setAttribute('aria-disabled', String(!unlocked)); b.title = unlocked ? 'Обучение завершено' : `Завершите обучение: ${done}/3 уровней`; const label = id==='start-broadcast'?'📻 Радиовещание и ТВ':id === 'start-city' ? '🗺 Приморский край' : '☎ Ретро-режим'; b.textContent = unlocked ? label : `${label} · после обучения ${done}/3`; } }
    const closeLink = document.getElementById('start-close-link');
    if (closeLink) closeLink.classList.toggle('hidden', !this.hasEntered);
    const escHint = document.getElementById('start-esc-hint');
    if (escHint) escHint.textContent = this.hasEntered ? 'ВЕРНУТЬСЯ В СМЕНУ' : 'ЗАКРЫТЬ ОКНО';

    const progBox = document.getElementById('start-progress');
    if (progBox) {
      progBox.innerHTML = ['m1', 'm2', 'm3'].map((id, i) => {
        const m = MISSIONS.find(x => x.id === id);
        const r = prog[id];
        const stars = r && r.stars ? '★'.repeat(r.stars) + '☆'.repeat(3 - r.stars) : '☆☆☆';
        return `<button type="button" class="st-shift ${r && r.stars ? 'done' : ''} ${id === next ? 'next' : ''}" data-start-mission="${id}">
          <span class="mono">0${i + 1} · ${stars}</span><b>${escapeHtml(m.title)}</b><small>${r && r.points ? `лучший результат: ${r.points} б.` : m.time}</small>
        </button>`;
      }).join('');
      progBox.querySelectorAll('[data-start-mission]').forEach(b => b.addEventListener('click', () => this.game.startMission(b.dataset.startMission)));
    }
    this.renderBands();
  }

  renderBands() {
    const box = document.getElementById('start-bands');
    if (!box) return;
    box.innerHTML = MONITOR_CHIPS.map(ch => {
      const active = ch.fmt === this.selectedId;
      return `<button type="button" class="st-band ${active ? 'active' : ''}" data-mon-fmt="${ch.fmt}" aria-pressed="${active}">
        <span class="st-band-tag mono">${ch.tag}</span>
        <strong class="mono">${ch.big} <small>${ch.unit}</small></strong>
      </button>`;
    }).join('');
    box.querySelectorAll('[data-mon-fmt]').forEach(b => b.addEventListener('click', () => {
      this.selectFormat(b.dataset.monFmt);
      this.game.audio.blip('click');
    }));
    this._updateReadout();
  }

  selectFormat(id) {
    this.selectedId = formatById(id).id;
    const box = document.getElementById('start-bands');
    if (box) box.querySelectorAll('[data-mon-fmt]').forEach(b => {
      const on = b.dataset.monFmt === this.selectedId;
      b.classList.toggle('active', on);
      b.setAttribute('aria-pressed', String(on));
    });
    this._updateReadout();
  }

  _updateReadout() {
    const fmt = formatById(this.selectedId);
    const freq = document.getElementById('start-freq');
    if (freq) freq.innerHTML = `${fmt.freqMHz} <small>МГц</small>`;
    const status = document.getElementById('start-status');
    if (status) status.textContent = `${fmt.gen} · ${fmt.band}`;
    const detail = document.getElementById('start-detail');
    if (detail) detail.textContent = fmt.rxNote;
    const peak = document.getElementById('start-peak-label');
    if (peak) peak.textContent = `МАРКЕР · ${fmt.freqMHz} МГц`;
    const role = document.getElementById('start-role');
    if (role) role.innerHTML = `<b>${escapeHtml(fmt.role)}</b> · ${escapeHtml(fmt.sub)}<br>${escapeHtml(fmt.note)}`;
    const button = document.getElementById('start-try-format');
    if (button) button.innerHTML = `◮ Испытать «${escapeHtml(fmt.label)}» на учебной карте →`;
  }

  openSettings() {
    const g = this.game;
    const render = () => {
      openModal({
        title: 'Настройки', sub: 'Игровой пульт и стартовый экран', narrow: true,
        html: `
          <div class="subhead">Управление пультом</div><div data-game-settings-mount></div>
          <div class="st-set-row"><div><b>Линии сканирования ЭЛТ</b><small>Статичные строки поверх меню и игрового пульта</small></div><button type="button" class="seg-btn ${this.crt ? 'active' : ''}" data-set="crt" style="min-width:92px">${this.crt ? 'Вкл' : 'Выкл'}</button></div>
          <div class="st-set-row"><div><b>Движение фона</b><small>По умолчанию фон статичный — меньше зрительного шума</small></div><button type="button" class="seg-btn ${this.liveBg ? 'active' : ''}" data-set="liveBg" style="min-width:92px">${this.liveBg ? 'Живой' : 'Статика'}</button></div>
          <div class="st-set-row"><div><b>Сглаживание текстуры фона</b><small>Мягче вертикальные несущие на фоне</small></div><button type="button" class="seg-btn ${this.denoise ? 'active' : ''}" data-set="denoise" style="min-width:92px">${this.denoise ? 'Вкл' : 'Выкл'}</button></div>
          <div class="st-set-row"><div><b>Звуки пульта</b><small>Клики и сигналы WebAudio · прослушка VFO включается отдельной кнопкой у SDR (при запуске на мьюте)</small></div><button type="button" class="seg-btn ${g.audio.enabled ? 'active' : ''}" data-set="sound" style="min-width:92px">${g.audio.enabled ? 'Вкл' : 'Выкл'}</button></div>
          <div class="st-set-row"><div><b>Показывать покрытие на воде</b><small>Только заливка карты. Расчёт сигнала и замеры над морем сохраняются.</small></div><button type="button" class="seg-btn ${g.mapView.showWaterCoverage!==false?'active':''}" data-set="waterCoverage" aria-pressed="${g.mapView.showWaterCoverage!==false}" style="min-width:92px">${g.mapView.showWaterCoverage!==false?'Вкл':'Выкл'}</button></div>
          <div class="subhead">Акцентный цвет · Gruvbox</div>
          <div class="accent-options" role="group" aria-label="Акцентный цвет">${ACCENTS.map(a=>`<button type="button" class="seg-btn ${g.accentMode===a.id?'active':''}" data-set-accent="${a.id}" aria-pressed="${g.accentMode===a.id}" style="--swatch:${a.color}"><span class="accent-swatch" aria-hidden="true"></span>${a.name}</button>`).join('')}</div>
          <div class="subhead">Масштаб интерфейса</div>
          <div class="seg-row three">${['100', '115', '130'].map(v => `<button type="button" class="seg-btn ${g.uiScale === v ? 'active' : ''}" data-set-scale="${v}">${v}%</button>`).join('')}</div>
          <div class="info-box" style="margin:10px 0 0">Подавление шума здесь меняет только визуальное сглаживание фона. Честность показаний SNR/SINR в задачах не меняется.</div>`,
        actions: [{ label: 'Готово', kind: 'btn-accent', onClick: () => closeModal() }],
        onMount: back => {
          const controls=document.getElementById('game-settings-controls');
          if(controls)back.querySelector('[data-game-settings-mount]').appendChild(controls);
          back.querySelectorAll('[data-set]').forEach(b => b.addEventListener('click', async () => {
            const k = b.dataset.set;
            if (k === 'crt') { this.crt = !this.crt; storage.set('efir_crt', this.crt); }
            else if (k === 'denoise') { this.denoise = !this.denoise; storage.set('efir_start_denoise', this.denoise); }
            else if (k === 'liveBg') { this.liveBg = !this.liveBg; storage.set('efir_start_live', this.liveBg); }
            else if(k==='waterCoverage'){g.mapView.showWaterCoverage=g.mapView.showWaterCoverage===false;storage.set('efir_show_water_coverage',g.mapView.showWaterCoverage);}
            else if (k === 'sound') await g.toggleAudio();
            this._applyPrefs(); this.syncChrome(); render();
          }));
          back.querySelectorAll('[data-set-accent]').forEach(b=>b.addEventListener('click',()=>{
            g.accentMode=b.dataset.setAccent; storage.set('efir_accent',g.accentMode); g._applyAccent(); render();
          }));
          back.querySelectorAll('[data-set-scale]').forEach(b => b.addEventListener('click', () => { g.setUiScale(b.dataset.setScale); render(); }));
        },
      });
    };
    render();
  }

  _updateClock() {
    const el = document.getElementById('start-clock');
    if (el) el.textContent = `${new Date().toISOString().slice(11, 19)} UTC`;
  }

  _writeRow(row, tSec, fill = false) {
    const w = this.bw;
    const sampleScale = w / 192;
    const d = this.img.data;
    if (!fill) d.copyWithin(w * 4, 0, (this.bh - 1) * w * 4);
    const off = fill ? row * w * 4 : 0;
    this.rowIndex++;
    const pulse = 0.015 * Math.sin(tSec * 0.65);
    const arcX = w * (0.5 + 0.35 * Math.sin(tSec * 0.23));
    const arcAmp = 0.10 * Math.max(0, Math.sin(tSec * 0.7));
    const white = true;
    const amber = this.selectedId === 'damps' && isDampsUnlocked(this.game.progress);
    const next = fill ? new Float32Array(w) : this.prevRow;
    const tmp = fill ? next : new Float32Array(w);
    for (let x = 0; x < w; x++) {
      let v = 0.10 + 0.045 * Math.sin(x / sampleScale * 0.11 + tSec * 0.8) + 0.035 * Math.sin(x / sampleScale * 0.037 - tSec * 0.5) + (this.rng() - 0.5) * 0.09 + pulse;
      for (const c of this.carriers) {
        const cx = (c.r + 0.006 * Math.sin(tSec * c.sp + c.ph)) * w;
        const amp = c.a * (0.72 + 0.28 * Math.sin(tSec * c.mod + c.ph));
        const dx = (x - cx) / (c.w * sampleScale);
        if (Math.abs(dx) < 3.2) v += amp * Math.exp(-dx * dx) * (0.88 + this.rng() * 0.2);
      }
      const da = (x - arcX) / (7 * sampleScale);
      v += arcAmp * Math.exp(-da * da);
      v = clamp(v, 0, 1.12);
      if (!fill && this.denoise) v = lerp(this.prevRow[x], v, 0.55);
      tmp[x] = v;
      const q = clamp(v, 0, 1);
      let r, g, b;
      // Dark noise floor and bright carriers: keep the waterfall legible over the sky.
      if (q < 0.25) { const k = q / 0.25; r = lerp(7, 19, k); g = lerp(12, 30, k); b = lerp(19, 44, k); }
      else if (q < 0.65) { const k = (q - 0.25) / 0.40; r = lerp(19, 94, k); g = lerp(30, 142, k); b = lerp(44, 181, k); }
      else {
        const k = (q - 0.65) / 0.35;
        r = lerp(94, amber ? 255 : 205, k);
        g = lerp(142, amber ? 202 : 233, k);
        b = lerp(181, amber ? 112 : 255, k);
      }
      const p = off + x * 4;
      d[p] = r; d[p + 1] = g; d[p + 2] = b; d[p + 3] = 255;
    }
    if (!fill) this.prevRow.set(tmp);
  }

  update(dt, tSec) {
    if (!this.isOpen) return;
    this.clockAcc += dt;
    if (this.clockAcc >= 1) { this.clockAcc = 0; this._updateClock(); }
    if (this.liveBg && !this.reduceMotion) {
      this.acc += dt;
      const step = 1 / 12;
      let stepped = false;
      while (this.acc >= step) {
        this.acc -= step;
        this.waterfallTime += step;
        this._writeRow(0, this.waterfallTime, false);
        stepped = true;
      }
      if (stepped) { this.bctx.putImageData(this.img, 0, 0); this.bgDirty = true; }
    }
    if (this.bgDirty) { this.bctx.putImageData(this.img, 0, 0); this._drawBackdrop(); this.bgDirty = false; }
    if (this.reduceMotion) tSec = 0;
    this._drawMonitor(tSec);
  }

  _drawBackdrop() {
    const c = this.wfCanvas;
    if (!c) return;
    const w = window.innerWidth, h = window.innerHeight;
    const dpr = Math.min(1.5, window.devicePixelRatio || 1);
    if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) { c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); }
    const ctx = c.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.fillStyle = '#0b0e12'; ctx.fillRect(0, 0, w, h);
    ctx.drawImage(this.buf, 0, 0, w, h);
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, 'rgba(11,14,18,.06)');
    g.addColorStop(0.5, 'rgba(12,15,20,.30)');
    g.addColorStop(1, 'rgba(10,12,16,.90)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    const rg = ctx.createRadialGradient(w * 0.30, h * 0.48, 40, w * 0.30, h * 0.48, Math.max(w, h) * 0.55);
    rg.addColorStop(0, 'rgba(11,14,18,.28)'); rg.addColorStop(1, 'rgba(11,14,18,0)');
    ctx.fillStyle = rg; ctx.fillRect(0, 0, w, h);
  }

  _drawMonitor(tSec) {
    const c = this.monCanvas;
    if (!c) return;
    const rect = c.getBoundingClientRect();
    const w = Math.max(200, rect.width), h = Math.max(120, rect.height);
    if (w < 10 || rect.width < 10) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) { c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); }
    const ctx = c.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    const accent = accentById(this.game.accentMode).color;
    const fmt = formatById(this.selectedId);

    ctx.lineWidth = 1;
    for (let x = 0; x < w; x += 28) {
      ctx.strokeStyle = x % 112 === 0 ? 'rgba(255,255,255,.09)' : 'rgba(255,255,255,.04)';
      ctx.beginPath(); ctx.moveTo(x + 0.5, 0); ctx.lineTo(x + 0.5, h); ctx.stroke();
    }
    for (let y = 18; y < h; y += 28) {
      ctx.strokeStyle = 'rgba(255,255,255,.05)';
      ctx.beginPath(); ctx.moveTo(0, y + 0.5); ctx.lineTo(w, y + 0.5); ctx.stroke();
    }
    const peaks = [
      { f: 942, wd: 0.010, lv: 0.24 },
      { f: 1842, wd: 0.025, lv: 0.34 },
      { f: 2135, wd: 0.018, lv: 0.24 },
      { f: 2640, wd: 0.024, lv: 0.20 },
      { f: 3520, wd: 0.032, lv: 0.30 },
    ];
    const base = h * 0.76;
    const traceY = px => {
      const xr = px / w;
      let pk = 0;
      for (const p of peaks) {
        const dx = (xr - fToX(p.f)) / p.wd;
        pk += Math.exp(-dx * dx) * h * p.lv * (0.95 + 0.05 * Math.sin(tSec * 1.7 + p.f));
      }
      const noise = Math.sin(px * 0.19 + tSec * 1.2) * 1.3 + Math.sin(px * 0.053 - tSec * 0.8) * 1.8 + Math.sin(px * 0.41 + tSec * 0.5) * 0.7;
      return Math.max(26, base - pk + noise);
    };
    ctx.beginPath(); ctx.moveTo(0, base);
    for (let x = 0; x <= w; x += 2) ctx.lineTo(x, traceY(x));
    ctx.lineTo(w, h); ctx.lineTo(0, h); ctx.closePath();
    const fill = ctx.createLinearGradient(0, h * 0.25, 0, h);
    fill.addColorStop(0, accent+'2e'); fill.addColorStop(0.6, 'rgba(150,165,180,.06)'); fill.addColorStop(1, 'rgba(20,25,32,0)');
    ctx.fillStyle = fill; ctx.fill();
    ctx.beginPath();
    for (let x = 0; x <= w; x += 2) { const y = traceY(x); if (x === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y); }
    ctx.strokeStyle = accent;
    ctx.lineWidth = 1.4;
    ctx.stroke();

    const chip = MONITOR_CHIPS.find(ch => ch.fmt === fmt.id) || MONITOR_CHIPS[1];
    const mx = fToX(chip.x) * w;
    ctx.strokeStyle = accent;
    ctx.setLineDash([3, 5]); ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.moveTo(mx, 24); ctx.lineTo(mx, h - 10); ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = accent;
    ctx.beginPath(); ctx.moveTo(mx - 4, 24); ctx.lineTo(mx + 4, 24); ctx.lineTo(mx, 30); ctx.closePath(); ctx.fill();
  }
}

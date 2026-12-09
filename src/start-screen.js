// SPDX-License-Identifier: AGPL-3.0-or-later
// SPDX-FileCopyrightText: Copyright (C) 2026 orandzhs
// Signal Engineer: free software under GNU AGPL v3.0 or later; see LICENSE.

// Title / network-monitor screen inspired by the «СЕВЕР // T2» concept, rebuilt in calm monochrome Tele2 graphite.
// The waterfall backdrop is procedural (canvas, ~0 KB) instead of embedding a multi-MB GIF.
import { BS_FORMATS, MISSIONS, KNOWLEDGE, formatById, shiftsCompleted, isDampsUnlocked } from './data.js';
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
  { fmt: 'damps', tag: 'АРХИВ · ПРИМОРЬЕ', big: 'D-AMPS', unit: '800/1900', x: 880 },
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
    this.bw = 192; this.bh = 120;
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
    for (let r = 0; r < this.bh; r++) this._writeRow(r, r / 24, true);
    window.addEventListener('resize', () => { this.bgDirty = true; });
    this._bind();
    this._applyPrefs();
  }

  _bind() {
    const on = (id, fn) => { const b = document.getElementById(id); if (b) b.addEventListener('click', fn); };
    on('start-primary', () => this.startPath());
    on('start-continue', () => this.close());
    on('start-close-link', () => this.close());
    on('start-levels', () => this.game.openMissions({ canClose: true }));
    on('start-sandbox', () => this.game.openSandbox());
    on('start-training', () => showTraining(this.game));
    on('start-help', () => showHelp());
    on('start-career', () => showCareer());
    on('start-pitch', () => showPitch());
    on('start-archive', () => this.openArchive());
    on('start-damps-pill', () => this.openArchive());
    on('start-settings-btn', () => this.openSettings());
    on('start-crt', () => { this.crt = !this.crt; storage.set('efir_crt', this.crt); this._applyPrefs(); this.game.audio.blip('click'); });
    on('start-sound', async () => { await this.game.toggleAudio(); this.syncChrome(); });
    on('start-try-format', () => {
      const fmt = formatById(this.selectedId);
      if (fmt.archive && !isDampsUnlocked(this.game.progress)) { this.openArchive(); return; }
      this.game.tryFormatFromMonitor(fmt.id);
    });
  }

  _applyPrefs() {
    this.bgDirty = true;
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
    this.el.classList.remove('hidden');
    this.el.dataset.initial = initial && !this.hasEntered ? '1' : '0';
    this.bgDirty = true;
    this.syncChrome();
    this.render();
    this._updateClock();
  }

  close({ silent = false } = {}) {
    if (!this.el) return;
    this.isOpen = false;
    this.hasEntered = true;
    this.el.classList.add('hidden');
    if (!silent) this.game.audio.blip('ok');
  }

  nextMissionId() {
    return ['m1', 'm2', 'm3'].find(id => !(this.game.progress[id] && this.game.progress[id].stars > 0)) || 'sandbox';
  }

  startPath() {
    const st = this.game.state;
    const next = this.nextMissionId();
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
    if (this.selectedId === 'damps' && !unlocked) { /* keep visible as locked preview */ }
    const next = this.nextMissionId();
    const primary = document.getElementById('start-primary');
    if (primary) {
      primary.innerHTML = done === 0 ? '▶ Начать · Уровень 1'
        : (done < 3 ? `▶ Дальше · Уровень ${done + 1}` : '▶ В песочницу · D-AMPS открыт');
      primary.dataset.next = next;
    }
    const st = g.state;
    const cont = document.getElementById('start-continue');
    if (cont && st) {
      const rec = prog[st.missionId];
      cont.innerHTML = st.finished
        ? `↺ Повторить: ${escapeHtml(st.mission.title)}`
        : `▣ В пульт: ${escapeHtml(st.mission.title)}${rec && rec.stars ? ` · ${'★'.repeat(rec.stars)}` : ''}`;
    }
    const sbBtn = document.getElementById('start-sandbox');
    if (sbBtn) sbBtn.classList.toggle('active', !!(st && st.missionId === 'sandbox'));
    const closeLink = document.getElementById('start-close-link');
    if (closeLink) closeLink.classList.toggle('hidden', !this.hasEntered);
    const escHint = document.getElementById('start-esc-hint');
    if (escHint) escHint.textContent = this.hasEntered ? 'ВЕРНУТЬСЯ В СМЕНУ' : 'ЗАКРЫТЬ ОКНО';

    const pill = document.getElementById('start-damps-pill');
    if (pill) {
      pill.classList.toggle('unlocked', unlocked);
      pill.innerHTML = unlocked ? 'D-AMPS · 3/3 · ОТКРЫТ' : `${LOCK_SVG} D-AMPS · ${done}/3 СМЕН`;
    }

    const progBox = document.getElementById('start-progress');
    if (progBox) {
      progBox.innerHTML = ['m1', 'm2', 'm3'].map((id, i) => {
        const m = MISSIONS.find(x => x.id === id);
        const r = prog[id];
        const stars = r && r.stars ? '★'.repeat(r.stars) + '☆'.repeat(3 - r.stars) : '☆☆☆';
        return `<button type="button" class="st-shift ${r && r.stars ? 'done' : ''} ${id === next ? 'next' : ''}" data-start-mission="${id}">
          <span class="mono">0${i + 1} · ${stars}</span><b>${escapeHtml(m.title)}</b><small>${r && r.points ? `лучший результат: ${r.points} б.` : m.time}</small>
        </button>`;
      }).join('') + `<button type="button" class="st-shift archive ${unlocked ? 'done' : 'locked'}" data-start-archive="1">
        <span class="mono">${unlocked ? 'АРХИВ · ОТКРЫТ' : `${done}/3 СМЕН`}</span><b>D-AMPS 800/1900</b><small>${unlocked ? 'ретро-формат на карте' : 'пройди все 3 смены'}</small>
      </button>`;
      progBox.querySelectorAll('[data-start-mission]').forEach(b => b.addEventListener('click', () => g.startMission(b.dataset.startMission)));
      const ar = progBox.querySelector('[data-start-archive]');
      if (ar) ar.addEventListener('click', () => unlocked ? this.selectFormat('damps') : this.openArchive());
    }
    this.renderBands();
  }

  renderBands() {
    const box = document.getElementById('start-bands');
    if (!box) return;
    const unlocked = isDampsUnlocked(this.game.progress);
    const done = shiftsCompleted(this.game.progress);
    box.innerHTML = MONITOR_CHIPS.map(ch => {
      const locked = ch.fmt === 'damps' && !unlocked;
      const active = ch.fmt === this.selectedId;
      return `<button type="button" class="st-band ${ch.fmt === 'damps' ? 'archive' : ''} ${locked ? 'locked' : ''} ${active ? 'active' : ''}" data-mon-fmt="${ch.fmt}" aria-pressed="${active}">
        <span class="st-band-tag mono">${locked ? LOCK_SVG + ' ' : ''}${ch.tag}</span>
        <strong class="mono">${ch.big} <small>${ch.unit}</small></strong>
        ${ch.fmt === 'damps' ? `<small class="st-band-sub">${locked ? `после 3 смен · ${done}/3` : 'сигнал из прошлого'}</small>` : ''}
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
    const unlocked = isDampsUnlocked(this.game.progress);
    const locked = !!fmt.archive && !unlocked;
    const freq = document.getElementById('start-freq');
    if (freq) freq.innerHTML = fmt.archive ? `800<small> / 1900 МГц</small>` : `${fmt.freqMHz} <small>МГц</small>`;
    const stEl = document.getElementById('start-status');
    if (stEl) {
      stEl.textContent = `${fmt.gen} · ${fmt.band}`;
      stEl.classList.toggle('st-amber', !!fmt.archive);
    }
    const det = document.getElementById('start-detail');
    if (det) det.textContent = locked ? 'ЗАКРЫТО · ПРОЙДИ ВСЕ 3 СМЕНЫ' : fmt.rxNote;
    const peak = document.getElementById('start-peak-label');
    if (peak) {
      peak.textContent = fmt.archive ? (locked ? 'АРХИВ · ПОСЛЕ 3 СМЕН' : 'МАРКЕР · D-AMPS') : `МАРКЕР · ${fmt.freqMHz} МГц`;
      peak.classList.toggle('st-amber', !!fmt.archive);
    }
    const role = document.getElementById('start-role');
    if (role) role.innerHTML = `<b>${escapeHtml(fmt.role)}</b> · ${escapeHtml(fmt.sub)}<br>${escapeHtml(fmt.note)}`;
    const tryBtn = document.getElementById('start-try-format');
    if (tryBtn) {
      tryBtn.classList.toggle('btn-amber', !!fmt.archive && !locked);
      tryBtn.innerHTML = locked
        ? `${LOCK_SVG} Открыть D-AMPS: пройдено ${shiftsCompleted(this.game.progress)}/3 смен`
        : (fmt.archive ? '◮ Поставить архивную D-AMPS на полигоне →' : `◮ Испытать «${escapeHtml(fmt.label)}» на карте →`);
    }
  }

  openArchive() {
    const done = shiftsCompleted(this.game.progress);
    const unlocked = isDampsUnlocked(this.game.progress);
    const rows = BS_FORMATS.map(f => `<tr><td><b>${escapeHtml(f.label)}</b></td><td>${escapeHtml(f.role)}</td><td class="mono">${f.costDelta > 0 ? '+' + f.costDelta : f.costDelta} б.</td><td class="mono">${f.voiceOnly ? 'голос/SMS' : `~${f.capMbps} Мбит/с`}</td></tr>`).join('');
    openModal({
      title: 'Архив частот · Приморье',
      sub: unlocked ? 'D-AMPS открыт: все три смены пройдены' : `До архивного режима D-AMPS: пройдено ${done} из 3 смен`,
      wide: true,
      html: `
        <div class="info-box ${unlocked ? 'ok' : 'warn'}" style="margin-top:0">
          <b style="color:#c8a76a">D-AMPS · 800 / 1900 МГц</b> — ${unlocked
            ? 'архивный формат разблокирован: выбирай его чипом на стартовом мониторе или в категории «3 · Диапазон» на карте.'
            : 'откроется автоматически после полного прохождения смен 01, 02 и 03 (хотя бы по одной звезде в каждой).'}
        </div>
        <p style="color:#dee2e7;line-height:1.55;font-size:13px">${escapeHtml(KNOWLEDGE.damps.text)}</p>
        <div class="subhead">Форматы базовых станций в игре</div>
        <table class="simple-table"><tr><th>Формат</th><th>Роль</th><th>Смета</th><th>Данные</th></tr>${rows}</table>`,
      actions: [
        { label: 'Закрыть', kind: 'btn-ghost', onClick: () => closeModal() },
        ...(unlocked ? [{ label: '◮ Поставить D-AMPS на полигоне', kind: 'btn-accent', onClick: () => { closeModal(); this.game.tryFormatFromMonitor('damps'); } }]
          : [{ label: '▦ К сменам', kind: 'btn-accent', onClick: () => { closeModal(); this.game.openMissions({ canClose: true }); } }]),
      ],
    });
  }

  openSettings() {
    const g = this.game;
    const render = () => {
      openModal({
        title: 'Настройки приёмника', sub: 'Стартовый монитор и читаемость интерфейса', narrow: true,
        html: `
          <div class="st-set-row"><div><b>Линии сканирования ЭЛТ</b><small>Тонкие строки поверх стартового монитора</small></div><button type="button" class="seg-btn ${this.crt ? 'active' : ''}" data-set="crt" style="min-width:92px">${this.crt ? 'Вкл' : 'Выкл'}</button></div>
          <div class="st-set-row"><div><b>Движение фона</b><small>По умолчанию фон статичный — меньше зрительного шума</small></div><button type="button" class="seg-btn ${this.liveBg ? 'active' : ''}" data-set="liveBg" style="min-width:92px">${this.liveBg ? 'Живой' : 'Статика'}</button></div>
          <div class="st-set-row"><div><b>Сглаживание текстуры фона</b><small>Мягче вертикальные несущие на фоне</small></div><button type="button" class="seg-btn ${this.denoise ? 'active' : ''}" data-set="denoise" style="min-width:92px">${this.denoise ? 'Вкл' : 'Выкл'}</button></div>
          <div class="st-set-row"><div><b>Звуки пульта</b><small>Клики и сигналы WebAudio · прослушка VFO включается отдельной кнопкой у SDR (при запуске на мьюте)</small></div><button type="button" class="seg-btn ${g.audio.enabled ? 'active' : ''}" data-set="sound" style="min-width:92px">${g.audio.enabled ? 'Вкл' : 'Выкл'}</button></div>
          <div class="subhead">Масштаб интерфейса</div>
          <div class="seg-row three">${['100', '115', '130'].map(v => `<button type="button" class="seg-btn ${g.uiScale === v ? 'active' : ''}" data-set-scale="${v}">${v}%</button>`).join('')}</div>
          <div class="info-box" style="margin:10px 0 0">Подавление шума здесь меняет только визуальное сглаживание фона. Честность показаний SNR/SINR в задачах не меняется.</div>`,
        actions: [{ label: 'Готово', kind: 'btn-accent', onClick: () => closeModal() }],
        onMount: back => {
          back.querySelectorAll('[data-set]').forEach(b => b.addEventListener('click', async () => {
            const k = b.dataset.set;
            if (k === 'crt') { this.crt = !this.crt; storage.set('efir_crt', this.crt); }
            else if (k === 'denoise') { this.denoise = !this.denoise; storage.set('efir_start_denoise', this.denoise); }
            else if (k === 'liveBg') { this.liveBg = !this.liveBg; storage.set('efir_start_live', this.liveBg); }
            else if (k === 'sound') await g.toggleAudio();
            this._applyPrefs(); this.syncChrome(); render();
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
    const d = this.img.data;
    if (!fill) d.copyWithin(w * 4, 0, (this.bh - 1) * w * 4);
    const off = fill ? row * w * 4 : 0;
    const pulse = (this.rowIndex++ % 30 === 0) ? 0.07 : 0;
    const arcX = w * (0.5 + 0.35 * Math.sin(tSec * 0.23 + (fill ? row * 0.05 : 0)));
    const arcAmp = 0.10 * Math.max(0, Math.sin(tSec * 0.7 + (fill ? row * 0.08 : this.rowIndex * 0.08)));
    const white = true;
    const amber = this.selectedId === 'damps' && isDampsUnlocked(this.game.progress);
    const next = fill ? new Float32Array(w) : this.prevRow;
    const tmp = fill ? next : new Float32Array(w);
    for (let x = 0; x < w; x++) {
      let v = 0.10 + 0.045 * Math.sin(x * 0.11 + tSec * 0.8) + 0.035 * Math.sin(x * 0.037 - tSec * 0.5) + (this.rng() - 0.5) * 0.09 + pulse;
      for (const c of this.carriers) {
        const cx = (c.r + 0.006 * Math.sin(tSec * c.sp + c.ph)) * w;
        const amp = c.a * (0.72 + 0.28 * Math.sin(tSec * c.mod + c.ph));
        const dx = (x - cx) / c.w;
        if (Math.abs(dx) < 3.2) v += amp * Math.exp(-dx * dx) * (0.88 + this.rng() * 0.2);
      }
      const da = (x - arcX) / 7;
      v += arcAmp * Math.exp(-da * da);
      v = clamp(v, 0, 1.12);
      if (!fill && this.denoise) v = lerp(this.prevRow[x], v, 0.55);
      tmp[x] = v;
      const q = clamp(v, 0, 1);
      let r, g, b;
      if (q < 0.38) { const k = q / 0.38; r = lerp(10, 16, k); g = lerp(13, 21, k); b = lerp(17, 27, k); }
      else if (q < 0.75) { const k = (q - 0.38) / 0.37; r = lerp(16, 34, k); g = lerp(21, 43, k); b = lerp(27, 53, k); }
      else {
        const k = (q - 0.75) / 0.25;
        r = lerp(34, amber ? 78 : 68, k);
        g = lerp(43, amber ? 70 : 82, k);
        b = lerp(53, amber ? 50 : 96, k);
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
        this._writeRow(0, tSec, false);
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
    ctx.fillStyle = '#0b0e12'; ctx.fillRect(0, 0, w, h);
    ctx.drawImage(this.buf, 0, 0, w, h);
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, 'rgba(11,14,18,.72)');
    g.addColorStop(0.5, 'rgba(12,15,20,.60)');
    g.addColorStop(1, 'rgba(10,12,16,.90)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    const rg = ctx.createRadialGradient(w * 0.30, h * 0.48, 40, w * 0.30, h * 0.48, Math.max(w, h) * 0.55);
    rg.addColorStop(0, 'rgba(11,14,18,.68)'); rg.addColorStop(1, 'rgba(11,14,18,0)');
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
    const white = true;
    const unlocked = isDampsUnlocked(this.game.progress);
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
    if (unlocked) peaks.push({ f: 880, wd: 0.005, lv: 0.19 }, { f: 1940, wd: 0.005, lv: 0.13 });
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
    fill.addColorStop(0, 'rgba(230,236,242,.18)'); fill.addColorStop(0.6, 'rgba(150,165,180,.06)'); fill.addColorStop(1, 'rgba(20,25,32,0)');
    ctx.fillStyle = fill; ctx.fill();
    ctx.beginPath();
    for (let x = 0; x <= w; x += 2) { const y = traceY(x); if (x === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y); }
    ctx.strokeStyle = '#e6ecf2';
    ctx.lineWidth = 1.4;
    ctx.stroke();

    if (unlocked) {
      for (const f of [880, 1940]) {
        const x = fToX(f) * w;
        ctx.fillStyle = 'rgba(200,167,106,.7)';
        ctx.fillRect(x - 1, traceY(x) - 4, 2, h - traceY(x) - 12);
      }
    }
    const chip = MONITOR_CHIPS.find(ch => ch.fmt === fmt.id) || MONITOR_CHIPS[1];
    const mx = fToX(chip.x) * w;
    ctx.strokeStyle = fmt.archive ? 'rgba(200,167,106,.85)' : 'rgba(232,237,242,.8)';
    ctx.setLineDash([3, 5]); ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.moveTo(mx, 24); ctx.lineTo(mx, h - 10); ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = fmt.archive ? '#c8a76a' : '#e8edf2';
    ctx.beginPath(); ctx.moveTo(mx - 4, 24); ctx.lineTo(mx + 4, 24); ctx.lineTo(mx, 30); ctx.closePath(); ctx.fill();
  }
}

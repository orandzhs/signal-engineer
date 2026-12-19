// SPDX-License-Identifier: AGPL-3.0-or-later
// SPDX-FileCopyrightText: Copyright (C) 2026 orandzhs
// Signal Engineer: free software under GNU AGPL v3.0 or later; see LICENSE.

// Modals, toasts, plain-language explainers and shareable scorecard.
import { MISSIONS, KNOWLEDGE, CAREER_CARDS, HELP_STEPS, PITCH, formatFor, BS_FORMATS, isDampsUnlocked } from './data.js';
import { escapeHtml, downloadBlob, clamp } from './utils.js';

const root = () => document.getElementById('modal-root');

export function toast(msg, kind = 'info', sub = '') {
  const box = document.getElementById('toast-root');
  if (!box) return;
  const el = document.createElement('div');
  el.className = `toast ${kind}`;
  el.innerHTML = `<div>${msg}</div>${sub ? `<small>${sub}</small>` : ''}`;
  box.appendChild(el);
  while (box.children.length > 2) box.firstChild.remove();
  setTimeout(() => { el.style.opacity = '0'; el.style.transition = 'opacity .2s'; setTimeout(() => el.remove(), 220); }, kind === 'err' ? 4600 : 3400);
}

export function isModalOpen() { return !!root().firstElementChild; }
export function doesModalPauseGame() { return !!root().querySelector('.modal-backdrop:not([data-live-panel="true"])'); }
export function closeModal() {
  const play=document.getElementById('start-play-options'),playHome=document.getElementById('start-play-home');
  if(play&&playHome){play.classList.add('hidden');playHome.appendChild(play);}
  const controls=document.getElementById('game-settings-controls');
  const home=document.getElementById('game-settings-home');
  if(controls&&home)home.appendChild(controls);
  root().innerHTML = '';
}

export function openModal({ title = '', sub = '', html = '', banner = '', wide = false, narrow = false, actions = [], dismissible = true, pausesGame = true, panelClass = '', onMount = null }) {
  const r = root();
  closeModal();
  const back = document.createElement('div');
  back.className = 'modal-backdrop';
  if(!pausesGame)back.dataset.livePanel='true';
  const head = title ? `<div class="modal-head"><div><div class="modal-title">${title}</div>${sub ? `<div class="modal-sub">${sub}</div>` : ''}</div>${dismissible ? '<button class="modal-close" data-close="1" aria-label="Закрыть">✕</button>' : ''}</div>` : '';
  const foot = actions.length ? `<div class="modal-foot"><div class="spacer"></div>${actions.map((a, i) => `<button class="btn ${a.kind || ''}" data-act="${i}" ${a.disabled ? 'disabled' : ''}>${a.label}</button>`).join('')}</div>` : '';
  back.innerHTML = `<div class="modal ${wide ? 'wide' : ''} ${narrow ? 'narrow' : ''} ${panelClass}" role="dialog" aria-modal="true">${banner}${head}<div class="modal-body">${html}</div>${foot}</div>`;
  r.appendChild(back);
  if (dismissible) {
    back.addEventListener('pointerdown', e => { if (e.target === back) closeModal(); });
    back.querySelectorAll('[data-close]').forEach(b => b.addEventListener('click', () => closeModal()));
  }
  actions.forEach((a, i) => {
    const btn = back.querySelector(`[data-act="${i}"]`);
    if (btn && a.onClick) btn.addEventListener('click', () => a.onClick(back));
  });
  if (onMount) onMount(back);
  return closeModal;
}

document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && isModalOpen()) {
    const back = root().querySelector('.modal-backdrop');
    if (back && back.dataset.locked !== '1') {
      e.preventDefault();
      e.stopImmediatePropagation(); // one Esc closes only the top layer, never the start screen underneath
      closeModal();
    }
  }
});

export function showMissions(progress, { onStart, onSandbox, onHelp, onTraining, onCareer, onPitch, onReset, onHome, canClose = false, initialId = null }) {
  const doneIds = Object.keys(progress || {}).filter(k => progress[k] && progress[k].stars > 0);
  let selected = initialId || MISSIONS.find(m => !doneIds.includes(m.id) && m.id !== 'sandbox')?.id || 'm1';
  const starsTxt = id => {
    if (id === 'sandbox') return 'открыта';
    const st = progress && progress[id] && progress[id].stars;
    return st ? '★'.repeat(st) + '☆'.repeat(3 - st) : 'новая';
  };
  const banner = `
    <div class="hero-banner">
      <div class="hero-kicker">SIGNAL ENGINEER · УЧЕБНЫЙ ТЕЛЕКОМ-СИМУЛЯТОР</div>
      <h1 class="hero-title">Signal <span>Engineer</span></h1>
      <p class="hero-lead">Собери вышку, верни интернет посёлку между сопками и поймай причину, почему у людей «полные палочки», а ничего не грузит. Без длинных правил — первая подсказка уже ждёт.</p>
      <div class="hero-how"><span>◉ Только мышь или палец</span><span>✦ Ошибиться можно — объясним</span><span>▤ Каждая смена = роль из телекома</span></div>
    </div>`;
  const html = `<div class="mission-grid">${MISSIONS.map(m => `
    <button class="mission-card ${m.id === selected ? 'selected' : ''}" data-mid="${m.id}">
      <div class="mission-top"><span>${m.code}</span><span class="mission-stars" data-stars="${m.id}">${starsTxt(m.id)}</span></div>
      <div class="mission-name">${m.title}</div>
      <div class="mission-desc">${m.desc}</div>
      <div class="mission-meta"><span>⏱ ${m.time}</span>${m.tags.map(t => `<span>${t}</span>`).join('')}</div>
    </button>`).join('')}</div>
    <div style="display:flex;flex-wrap:wrap;gap:6px;margin-top:12px">
      ${onSandbox ? '<button class="btn btn-ghost btn-small" data-sub="sandbox">◮ Учебный полигон</button>' : ''}
      <button class="btn btn-accent btn-small" data-sub="training">▶ Обучение · 9–11 классы</button>
      <button class="btn btn-ghost btn-small" data-sub="help">? Как играть за 20 секунд</button>
      <button class="btn btn-ghost btn-small" data-sub="career">▤ Кем работать и где учиться</button>
      <button class="btn btn-ghost btn-small" data-sub="pitch">▤ Концепция и распространение (для жюри)</button>
      ${isDampsUnlocked(progress) ? '<span class="pill-inline mono" style="align-self:center;color:#c8a76a">Регион и ретро · открыты</span>' : ''}
      ${onHome ? '<button class="btn btn-ghost btn-small" data-sub="home" style="margin-left:auto">⌂ На старт</button>' : ''}
      ${Object.keys(progress || {}).length ? '<button class="btn btn-ghost btn-small" data-reset-progress="1">Сбросить звёзды</button>' : ''}
    </div>`;

  openModal({
    banner, html, wide: true, dismissible: canClose,
    actions: [
      ...(canClose ? [{ label: 'Вернуться в игру', kind: 'btn-ghost', onClick: () => closeModal() }] : []),
      { label: '▶ Играть', kind: 'btn-accent btn-big', onClick: () => { closeModal(); onStart(selected); } },
    ],
    onMount: back => {
      if (!canClose) back.dataset.locked = '1';
      const startBtn = back.querySelector('[data-act]');
      const mainStart = back.querySelectorAll('[data-act]')[canClose ? 1 : 0];
      back.querySelectorAll('.mission-card').forEach(card => {
        card.addEventListener('click', () => {
          selected = card.dataset.mid;
          back.querySelectorAll('.mission-card').forEach(c => c.classList.toggle('selected', c === card));
          if (mainStart) mainStart.textContent = `▶ Играть: ${MISSIONS.find(m => m.id === selected).title}`;
        });
        card.addEventListener('dblclick', () => { closeModal(); onStart(selected); });
      });
      back.querySelector('[data-sub="help"]').addEventListener('click', () => showHelp(() => showMissions(progress, { onStart, onSandbox, onHelp, onTraining, onCareer, onPitch, canClose, initialId: selected })));
      const sandboxBtn = back.querySelector('[data-sub="sandbox"]');
      if (sandboxBtn) sandboxBtn.addEventListener('click', () => { closeModal(); onSandbox(); });
      const trBtn = back.querySelector('[data-sub="training"]');
      if (trBtn) trBtn.addEventListener('click', () => { if (onTraining) onTraining(); });
      back.querySelector('[data-sub="career"]').addEventListener('click', () => showCareer());
      back.querySelector('[data-sub="pitch"]').addEventListener('click', () => showPitch());
      const homeBtn = back.querySelector('[data-sub="home"]');
      if (homeBtn && onHome) homeBtn.addEventListener('click', () => { closeModal(); onHome(); });
      const rp = back.querySelector('[data-reset-progress]');
      if (rp) rp.addEventListener('click', () => {
        try { localStorage.removeItem('efir_progress_v1'); } catch { /* ignore */ }
        if (onReset) onReset();
        closeModal();
        showMissions({}, { onStart, onSandbox, onHelp, onTraining, onCareer, onPitch, onReset, onHome, canClose, initialId: selected });
        toast('Прогресс сброшен: пройдите три уровня обучения заново', 'ok');
      });
    },
  });
}

export function showHelp(onBack = null) {
  const html = `
    <p style="margin:0 0 10px;color:#e4e8ed;font-size:12.5px">Правило одно: <b>смотри на цель сверху и выбирай карточки справа</b>. Всё остальное подсветится.</p>
    <div class="how-steps">${HELP_STEPS.map(s => `<div class="fact-card"><h4>${s.icon} ${s.title}</h4><p>${s.text}</p></div>`).join('')}</div>
    <div class="info-box" style="margin-top:10px"><b>Горячие клавиши (необязательно):</b> <span class="mono">←</span> <span class="mono">→</span> — частота приёмника · <span class="mono">1 / 2 / 3</span> — вкладки сцены · <span class="mono">H</span> — подсказка · <span class="mono">M</span> — звук · <span class="mono">Esc</span> — закрыть окно.</div>`;
  openModal({
    title: 'Как играть', sub: 'Понятно с первого клика — тонкости открываются по желанию', html,
    actions: [
      ...(onBack ? [{ label: '‹ К выбору смены', kind: 'btn-ghost', onClick: () => onBack() }] : []),
      { label: 'Понятно, в эфир!', kind: 'btn-primary', onClick: () => closeModal() },
    ],
  });
}

export function showCareer() {
  const html = `
    <p style="margin:0 0 10px;color:#e0e4e9;font-size:12px">4G расширяется, сети 5G растут, а операторам не хватает техников, монтажников и инженеров. В профессию заходят <b>через колледж (СПО)</b> — с реальной практикой на оборудовании, а дальше растут до инженерных ролей.</p>
    <div class="fact-grid">${CAREER_CARDS.map(c => `
      <div class="fact-card">
        <span class="tag">${c.base}</span>
        <h4>${c.icon} ${c.role}</h4>
        <p>${c.does}</p>
        <p style="margin-top:6px"><b class="blue-text" style="color:#c9d3dd">Где учиться:</b> ${c.study}</p>
        <p style="margin-top:5px;color:#c9d3dd"><b>Рост:</b> ${c.grow}</p>
      </div>`).join('')}</div>
    <div class="info-box" style="margin-top:10px"><b>Как выбрать колледж в Приморье:</b> ищи в приёмной кампании специальности укрупнённой группы <b>11.02.00 «Электроника, радиотехника и системы связи»</b> (например, <b>11.02.15 «Инфокоммуникационные сети и системы связи»</b>) и смежные ИКТ/монтажные профили, включая программы «Профессионалитета». Точный перечень колледжей, бюджетных мест и дат дней открытых дверей проверяй в текущей приёмной кампании региона.</div>`;
  openModal({ title: '▤ От школьной скамьи до инженера связи', sub: 'Какая специальность стоит за каждым игровым действием', html, wide: true, actions: [{ label: 'Закрыть', kind: 'btn-primary', onClick: () => closeModal() }] });
}

export function showFact(factOrId) {
  const f = typeof factOrId === 'string' ? KNOWLEDGE[factOrId] : factOrId;
  if (!f) return;
  openModal({
    title: f.title, sub: f.tag || 'Инженерная заметка', narrow: true,
    html: `<p style="margin:0;font-size:13px;line-height:1.6;color:#e8ecf1">${f.text}</p>${f.role ? `<div class="info-box" style="margin-top:12px"><b>Кто делает это в жизни:</b> ${f.role}</div>` : ''}`,
    actions: [{ label: 'Запомнил(а) ✓', kind: 'btn-accent', onClick: () => closeModal() }],
  });
}

export function showWhy({ mission, evalRes, selectedBs, pointInfo, city = false }) {
  const s = selectedBs;
  const l = pointInfo && pointInfo.link;
  const budgetRows = l ? `
    <tr><td>Мощность сектора + усиление антенны − джампер</td><td>+${l.eirp.toFixed(1)} дБм</td></tr>
    <tr><td>Попадание в луч сектора (азимут / наклон)</td><td>${(l.gh + l.gv).toFixed(1)} дБ</td></tr>
    <tr><td>Расстояние ${l.dKm.toFixed(2)} км на ${s ? s.freqMHz : 1800} МГц${city ? ' · свободное пространство' : ' + земля/застройка'}</td><td>−${(l.fspl + l.excess).toFixed(1)} дБ</td></tr>
    <tr><td>Рельеф (дифракция)${city ? '' : ' / здания на пути'}</td><td>−${(l.diffLoss + l.buildLoss).toFixed(1)} дБ</td></tr>
    <tr><td>${city ? 'Условные потери у земли и погода' : 'Лес · погода · улица · проникание внутрь'}</td><td>−${(l.forestLoss + l.weatherLoss + l.clutterLoss + l.indoorLoss).toFixed(1)} дБ</td></tr>
    <tr><td>Переход к опорному сигналу ресурсного элемента</td><td>−30,0 дБ${city ? '' : ' (для 4G/5G)'}</td></tr>
    <tr style="font-weight:700;color:#fff"><td>Итого у абонента (RSRP / экв.)</td><td>${l.rsrp.toFixed(1)} дБм</td></tr>` : '';
  const loadRows = !city && evalRes && evalRes.stations.length ? evalRes.stations.map(st => {
    const f = formatFor(st);
    return `<tr><td>${escapeHtml(st.name || st.id)} · ${f.gen} ${f.band}</td><td>${f.voiceOnly ? `голос/SMS · условный экв. ${st.loadMbps || 0} / ${st.capMbps} Мбит/с` : `${st.loadMbps || 0} / ${st.capMbps || '—'} Мбит/с ${st.overloaded ? '⚠ перегруз' : '✓'}`}</td></tr>`;
  }).join('') : '';
  const selFmt = s ? formatFor(s) : null;
  const html = `
    <div class="fact-grid">
      <div class="fact-card"><span class="tag">ПОКРЫТИЕ · RSRP / RSSI</span><h4>Насколько громко слышно вышку</h4><p>Для 4G/5G: ≥ −95 дБм — отлично · до −108 дБм — рабочий уровень. Узкополосный 2G (−115 дБм) чувствительнее за счёт узкой полосы: голос слышно дальше, но мобильный интернет это не даёт.${selFmt ? ` Выбрана <b>${selFmt.label}</b>: порог ${selFmt.minRsrp} дБм.` : ''}</p></div>
      <div class="fact-card"><span class="tag">ЧИСТОТА · SINR</span><h4>Насколько полезный сигнал громче шума</h4><p>Соседние соты <b>того же диапазона</b> и чужой усилитель складываются по мощности: <span class="mono">SINR = RSRP − 10·lg(Σ помехи + шум)</span>. Соты на 900, 1800, 2100, 2600 и 3500 МГц друг другу в прямую помеху не создают. ≥ 12 дБ — отлично · &lt; −3 дБ — сбои даже при «полных палочках».</p></div>
      ${city ? `
      <div class="fact-card"><span class="tag">РЕЛЬЕФ · NASA SRTM</span><h4>Что перекрывает луч</h4><p>Высоты усреднены по сетке 125 м. Между антенной и приёмником на высоте 1,6 м модель проверяет просвет над рельефом с учётом кривизны Земли. Гребень в зоне Френеля ослабляет сигнал даже при прямой видимости. Потери оценены по одному препятствию, без отдельных зданий и деревьев.</p></div>
      <div class="fact-card"><span class="tag">СЕКТОРЫ · 360°</span><h4>Как изменить покрытие</h4><p>Потяните за A, B или C на карте. Угол между направлениями — 120°. Веер показывает направление, а не дальность. Цвет — запас сигнала над порогом либо SINR. Доля суши считается в центрах ячеек 250 м. Выберите БС и точку «Замер» для разбора потерь.</p></div>` : `
      <div class="fact-card"><span class="tag">ЁМКОСТЬ И СТОИМОСТЬ</span><h4>Частота против полосы</h4><p>${BS_FORMATS.map(f => `<b>${f.short}</b> ${f.voiceOnly ? `голос/SMS (экв. ${f.capMbps} Мбит/с)` : `≈${f.capMbps} Мбит/с`} · ${f.costDelta > 0 ? '+' + f.costDelta : f.costDelta} б.`).join('<br>')}<br>Широкополосные абоненты выбирают лучшую слышимую широкополосную соту; если её нет, телефон падает в 2G только для голоса.</p></div>
      <div class="fact-card"><span class="tag">СРЕДА</span><h4>Что забирает децибелы</h4><p>Сопка проверяется лучом каждые ~35 м (с запасом до зоны Френеля для радиомоста); лес добавляет ~9 дБ/км на 1,8 ГГц и ~15 дБ/км на 3,5 ГГц (мокрый — в 1,3–1,5 раза больше); стекло-металл ЖК — повышенные потери проникания.</p></div>`}

    </div>
    ${budgetRows ? `<div class="subhead" style="margin-top:12px">Бюджет выбранного луча <span class="dim">упрощённая учебная модель</span></div><table class="simple-table">${budgetRows}</table>` : ''}
    ${loadRows ? `<div class="subhead" style="margin-top:12px">Вечерняя нагрузка станций</div><table class="simple-table">${loadRows}</table>` : ''}`;
  openModal({ title: 'Почему так? Расчёт без магии', sub: mission ? mission.title : 'Как устроена модель', html, wide: true, actions: [{ label: 'Понятно', kind: 'btn-primary', onClick: () => closeModal() }] });
}

export function showPitch() {
  const tabs = [
    { id: 'concept', label: 'Концепция', html: `
      <p style="font-size:13px;color:#e7ebf0;margin-top:0">${PITCH.concept}</p>
      <div class="info-box">${PITCH.hook}</div>
      <div class="subhead">Игровой цикл</div>
      <ol style="margin:4px 0 0;padding-left:20px;color:#dee2e7;font-size:12px;line-height:1.55">${PITCH.loop.map(x => `<li style="margin-bottom:5px">${x}</li>`).join('')}</ol>` },
    { id: 'scenario', label: 'Сценарий игрока', html: `
      <table class="simple-table"><tr><th style="width:95px">Время</th><th>Что делает школьник и что понимает</th></tr>${PITCH.scenario.map(r => `<tr><td class="mono" style="color:#c9d3dd">${r[0]}</td><td>${r[1]}</td></tr>`).join('')}</table>
      <div class="info-box" style="margin-top:10px"><b>Принцип доступности:</b> ни один уровень не блокирует прохождение жёстким Game Over. Неверное действие даёт короткую обратную связь («стало хуже, потому что…») и оставляет игрока в сценарии. Тонкие числа спрятаны под «Почему так?».</div>` },
    { id: 'realism', label: 'Реализм кейса', html: `
      <table class="simple-table"><tr><th style="width:150px">Требование / факт</th><th>Как воплощено в прототипе</th></tr>${PITCH.realism.map(r => `<tr><td><b>${r[0]}</b></td><td>${r[1]}</td></tr>`).join('')}</table>` },
    { id: 'spread', label: 'Распространение', html: `
      <div class="fact-grid">${PITCH.distribution.map((d, i) => `<div class="fact-card"><span class="tag">КАНАЛ ${i + 1}</span><p style="color:#e0e4e9">${d}</p></div>`).join('')}</div>
      <div class="subhead" style="margin-top:12px">Метрики пилота в 3–5 школах / на дне открытых дверей</div>
      <ul style="margin:4px 0 0;padding-left:18px;color:#dee2e7;font-size:12px;line-height:1.5">${PITCH.metrics.map(m => `<li>${m}</li>`).join('')}</ul>` },
  ];
  const renderTab = id => tabs.find(t => t.id === id)?.html || tabs[0].html;
  openModal({
    title: PITCH.title, sub: PITCH.subtitle, wide: true,
    html: `<div class="pitch-tabs">${tabs.map((t, i) => `<button data-pt="${t.id}" class="${i === 0 ? 'active' : ''}">${t.label}</button>`).join('')}</div><div id="pitch-pane">${tabs[0].html}</div>`,
    actions: [{ label: 'Закрыть', kind: 'btn-primary', onClick: () => closeModal() }],
    onMount: back => {
      back.querySelectorAll('[data-pt]').forEach(b => b.addEventListener('click', () => {
        back.querySelectorAll('[data-pt]').forEach(o => o.classList.toggle('active', o === b));
        back.querySelector('#pitch-pane').innerHTML = renderTab(b.dataset.pt);
      }));
    },
  });
}

export function copyText(text) {
  if (navigator.clipboard && navigator.clipboard.writeText) {
    return navigator.clipboard.writeText(text).then(() => true).catch(() => fallbackCopy(text));
  }
  return Promise.resolve(fallbackCopy(text));
}

function fallbackCopy(text) {
  try {
    const ta = document.createElement('textarea');
    ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    if (ok) return true;
  } catch { /* ignore */ }
  openModal({ title: 'Текст вызова другу', sub: 'Скопируй вручную (Ctrl/Cmd + C)', narrow: true, html: `<textarea style="width:100%;height:150px;background:#101112;color:#eaeef3;border:1px solid #4d525b;border-radius:4px;padding:8px;font:12px/1.5 var(--mono);user-select:text">${escapeHtml(text)}</textarea>`, actions: [{ label: 'Готово', kind: 'btn-primary', onClick: () => closeModal() }] });
  return false;
}

export function makeScorecardPng(data) {
  const c = document.createElement('canvas');
  c.width = 960; c.height = 540;
  const ctx = c.getContext('2d');
  const accent = '#e8edf2';
  const g = ctx.createLinearGradient(0, 0, 960, 540);
  g.addColorStop(0, '#0b0e12'); g.addColorStop(0.65, '#11161d'); g.addColorStop(1, '#1b222b');
  ctx.fillStyle = g; ctx.fillRect(0, 0, 960, 540);
  // Waterfall-inspired bars along bottom
  let seed = data.points || 120;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  for (let x = 0; x < 960; x += 4) {
    const peak = Math.exp(-(((x - 650) / 75) ** 2)) * 66 + Math.exp(-(((x - 280) / 110) ** 2)) * 38;
    const h = 10 + rnd() * 12 + peak;
    const a = clamp(h / 110, 0.1, 0.85);
    ctx.fillStyle = x > 580 && x < 720 ? `rgba(232,237,242,${(a * 0.72).toFixed(3)})` : `rgba(150,166,182,${(a * 0.45).toFixed(3)})`;
    ctx.fillRect(x, 540 - h, 3, h);
  }
  ctx.strokeStyle = '#4d525b'; ctx.lineWidth = 2; ctx.strokeRect(18, 18, 924, 504);
  ctx.fillStyle = accent; ctx.fillRect(18, 18, 6, 504);

  ctx.font = '600 15px "JetBrains Mono", Consolas, monospace'; ctx.fillStyle = '#c9d3dd';
  ctx.fillText('SIGNAL ENGINEER · ИНЖЕНЕР СВЯЗИ', 46, 54);
  ctx.fillStyle = '#b4bbc4'; ctx.textAlign = 'right'; ctx.fillText(data.unlockedModes ? 'ВЛАДИВОСТОК · ОБУЧЕНИЕ ПРОЙДЕНО' : 'ВЛАДИВОСТОК · 08.12.2026', 914, 54); ctx.textAlign = 'left';

  const headline = data.headline || 'Смена закрыта: связь работает!';
  let hSize = 34;
  do { ctx.font = `800 ${hSize}px Inter, "Segoe UI", sans-serif`; hSize -= 1; } while (hSize > 23 && ctx.measureText(headline).width > 866);
  ctx.fillStyle = '#ffffff';
  if (ctx.measureText(headline).width <= 866) {
    ctx.fillText(headline, 46, 108);
    ctx.font = '500 19px Inter, "Segoe UI", sans-serif'; ctx.fillStyle = '#dee2e7';
    ctx.fillText(data.missionTitle || '', 46, 140);
  } else {
    ctx.font = '800 25px Inter, "Segoe UI", sans-serif';
    const cut = headline.lastIndexOf(' ', Math.ceil(headline.length * 0.58));
    const l1 = cut > 18 ? headline.slice(0, cut) : headline, l2 = cut > 18 ? headline.slice(cut + 1) : '';
    ctx.fillText(l1, 46, 98);
    if (l2) ctx.fillText(l2, 46, 127);
    ctx.font = '500 16px Inter, "Segoe UI", sans-serif'; ctx.fillStyle = '#dee2e7';
    ctx.fillText(data.missionTitle || '', 46, 153);
  }

  // Rank badge
  ctx.fillStyle = '#1a1b1e'; ctx.strokeStyle = accent; ctx.lineWidth = 2.5;
  ctx.beginPath(); ctx.roundRect(46, 172, 190, 190, 12); ctx.fill(); ctx.stroke();
  ctx.textAlign = 'center';
  ctx.font = '800 76px "JetBrains Mono", monospace'; ctx.fillStyle = '#fff'; ctx.fillText(data.grade || 'A', 141, 268);
  ctx.font = '700 20px "JetBrains Mono", monospace'; ctx.fillStyle = '#c9d3dd'; ctx.fillText(`${data.points} баллов`, 141, 302);
  ctx.font = '600 14px Inter, sans-serif'; ctx.fillStyle = '#e8ecf1';
  wrapText(ctx, data.rankTitle || '', 141, 330, 164, 18, true);
  ctx.textAlign = 'left';

  // Stats & learned
  const stats = data.stats || [];
  stats.slice(0, 3).forEach((s, i) => {
    const x = 268 + i * 218;
    ctx.fillStyle = '#16181a'; ctx.strokeStyle = '#42474e'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.roundRect(x, 172, 204, 86, 8); ctx.fill(); ctx.stroke();
    ctx.font = '600 13px Inter, sans-serif'; ctx.fillStyle = '#c0c7d0'; ctx.fillText(s[0], x + 14, 197);
    ctx.font = '800 28px "JetBrains Mono", monospace'; ctx.fillStyle = '#fff'; ctx.fillText(String(s[1]), x + 14, 236);
  });
  ctx.fillStyle = '#16181a'; ctx.strokeStyle = '#42474e';
  ctx.beginPath(); ctx.roundRect(268, 274, 640, 88, 8); ctx.fill(); ctx.stroke();
  ctx.font = '700 13px Inter, sans-serif'; ctx.fillStyle = '#c9d3dd'; ctx.fillText('ИНЖЕНЕРНЫЙ ИНСАЙТ СМЕНЫ', 284, 298);
  ctx.font = '500 16px Inter, sans-serif'; ctx.fillStyle = '#eaeef3';
  wrapText(ctx, data.insight || '', 284, 322, 606, 21, false);

  ctx.font = '600 15px Inter, sans-serif'; ctx.fillStyle = '#fff';
  ctx.fillText(`Вызов другу: ${data.challenge || 'сможешь повторить без подсказок?'}`, 46, 406);
  ctx.font = '500 13px Inter, sans-serif'; ctx.fillStyle = '#d8dce1';
  wrapText(ctx, data.role || '', 46, 430, 860, 18, false);
  ctx.fillStyle = 'rgba(8,10,13,.88)';
  ctx.beginPath(); ctx.roundRect(38, 468, 462, 28, 6); ctx.fill();
  ctx.fillStyle = accent; ctx.font = '700 13px "JetBrains Mono", monospace';
  ctx.fillText('#SignalEngineer  #Радиосвязь  #ТелекомКолледж', 46, 487);
  return c;
}

function wrapText(ctx, text, x, y, maxW, lineH, center) {
  const words = String(text).split(' ');
  let line = '', yy = y;
  for (const w of words) {
    const test = line ? line + ' ' + w : w;
    if (ctx.measureText(test).width > maxW && line) {
      ctx.fillText(line, x, yy); line = w; yy += lineH;
      if (yy > y + lineH * 2) break;
    } else line = test;
  }
  if (line) ctx.fillText(line, x, yy);
}

export function showDebrief(data) {
  const bars = data.breakdown.map(b => `<div class="score-row"><span>${b.label}</span><div class="bar"><i style="width:${clamp(b.pct, 0, 100)}%"></i></div><span class="pts">+${b.pts}</span></div>`).join('');
  const html = `
    <div class="debrief-score">
      <div class="rank-badge"><div class="rank-grade">${data.grade}</div><div class="rank-pts">${data.points} БАЛЛОВ</div></div>
      <div><h3 class="debrief-title">${data.headline}</h3><div class="debrief-sub">Ранг: <b style="color:#fff">${data.rankTitle}</b> · ${data.starsText} · время ${data.timeText}</div></div>
    </div>
    <div class="score-bars">${bars}</div>
    ${data.unlockedModes ? '<div class="unlock-banner"><b>Обучение завершено!</b><span>Открыты полноценная карта Южного Приморья и отдельный ретро-режим.</span></div>' : ''}
    <div class="fact-grid">
      <div class="fact-card"><span class="tag">ЧТО ТЫ ПОНЯЛ(А) ДЕЙСТВИЕМ</span><h4>${data.learnedTitle}</h4><p>${data.learnedText}</p></div>
      <div class="fact-card"><span class="tag">КЕМ ЭТО РАБОТА</span><h4>${data.careerTitle}</h4><p>${data.careerText}</p><p style="margin-top:6px;color:#c9d3dd"><b>Старт в колледже:</b> ${data.careerStudy}</p></div>
    </div>`;
  const actions = [
    { label: '▣ Карточка PNG', kind: 'btn-ghost', onClick: () => { makeScorecardPng(data).toBlob(blob => { if (blob) downloadBlob(blob, `signal_engineer_${data.missionId}_card.png`); }, 'image/png'); toast('Карточка результата сохранена — отправь другу!', 'ok'); } },
    { label: '⧉ Скопировать вызов', kind: 'btn-ghost', onClick: () => copyText(data.shareText).then(ok => { if (ok) toast('Вызов скопирован — отправляй в чат класса', 'ok'); }) },
    { label: '↺ Ещё раз', kind: 'btn-ghost', onClick: () => { closeModal(); data.onReplay(); } },
    { label: '▦ Уровни', kind: 'btn-ghost', onClick: () => { closeModal(); data.onMissions(); } },
    ...(data.unlockedModes && data.onRetro ? [{ label: '☎ Ретро-режим', kind: 'btn-ghost', onClick: () => { closeModal(); data.onRetro(); } }] : []),
    ...(data.unlockedModes && data.onCity && data.missionId !== 'm3' ? [{ label: '🗺 Южное Приморье', kind: 'btn-ghost', onClick: () => { closeModal(); data.onCity(); } }] : []),
    ...(data.onNext ? [{ label: data.nextLabel || 'Следующий уровень →', kind: 'btn-accent', onClick: () => { closeModal(); data.onNext(); } }] : []),
  ];
  openModal({ title: `Смена закрыта · ${data.missionTitle}`, sub: data.subline || 'Дебрифинг со старшим инженером', html, wide: true, actions });
}

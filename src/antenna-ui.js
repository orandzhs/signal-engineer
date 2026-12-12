// SPDX-License-Identifier: AGPL-3.0-or-later
// SPDX-FileCopyrightText: Copyright (C) 2026 orandzhs
// Signal Engineer: free software under GNU AGPL v3.0 or later; see LICENSE.

// Antenna installation & tuning categories — shared between the right dock and the on-map station card.
import { ANTENNA_CATEGORIES, BS_FORMATS, RETRO_FORMAT_IDS, retroFormats, POWER_LEVELS, TILT_PRESETS, formatFor, isDampsUnlocked, shiftsCompleted } from './data.js';
import { escapeHtml, clamp, wrap360 } from './utils.js';
import { showFact, toast } from './ui.js';

export function categoryTabsHtml(activeId, extraClass = '') {
  return `<div class="cat-tabs ${extraClass}" role="tablist" aria-label="Категории установки и настройки антенн">
    ${ANTENNA_CATEGORIES.map(c => `<button type="button" role="tab" aria-selected="${c.id === activeId}" class="cat-tab ${c.id === activeId ? 'active' : ''}" data-antcat="${c.id}" title="${escapeHtml(c.title)}"><span class="cat-num">${c.num}</span>${c.short}</button>`).join('')}
  </div>`;
}

export function sectorRoseSvg(bs, size = 104, labelsOnly = false) {
  const az = wrap360(Math.round(bs.azimuth || 0));
  const fmt = formatFor(bs);
  const accent = bs.online === false ? '#6f7b88' : (fmt.archive ? '#c8a76a' : '#dce4ec');
  const petals = [0, 1, 2].map(i => {
    const a = az + i * 120;
    const label = ['A', 'B', 'C'][i];
    const color = labelsOnly && i === 0 ? '#f4cc85' : accent;
    const rad = (a - 90) * Math.PI / 180;
    const lx = 50 + Math.cos(rad) * 33, ly = 50 + Math.sin(rad) * 33;
    return `<g transform="rotate(${a} 50 50)">
      <path d="M50 50 L36 14 A40 40 0 0 1 64 14 Z" fill="${color}" fill-opacity="${i === 0 ? '.36' : '.18'}" stroke="${color}" stroke-width="1.2"/>
    </g>
    <text x="${lx.toFixed(1)}" y="${(ly + 3).toFixed(1)}" text-anchor="middle" font-size="${labelsOnly ? 11 : 8.5}" font-weight="700" fill="#fff">${label}${labelsOnly ? '' : ` ${a % 360}°`}</text>`;
  }).join('');
  return `<svg class="sector-rose" viewBox="0 0 100 100" width="${size}" height="${size}" role="img" aria-label="Три сектора по 120 градусов: A ${az}°, B ${(az + 120) % 360}°, C ${(az + 240) % 360}°">
    <circle cx="50" cy="50" r="42" fill="#12171d" stroke="#333d48" stroke-width="1"/>
    <circle cx="50" cy="50" r="22" fill="none" stroke="#262f39" stroke-dasharray="2 3"/>
    <path d="M50 4v6M50 90v6M4 50h6M90 50h6" stroke="#7f8b98" stroke-width="1"/>
    <text x="50" y="9" text-anchor="middle" font-size="7.5" fill="#9aa6b2">С</text>
    ${petals}
    <circle cx="50" cy="50" r="4" fill="#fff" stroke="${accent}" stroke-width="2"/>
  </svg>`;
}

export function stationStatusPill(bs) {
  const fmt = formatFor(bs);
  if (!bs.online) return '<span class="bs-pill bad">нет канала / питания</span>';
  if (bs.overloaded && !fmt.voiceOnly) return '<span class="bs-pill warn">перегруз вечером</span>';
  if (fmt.archive) return '<span class="bs-pill retro">архив · голос/SMS</span>';
  if (fmt.voiceOnly) return '<span class="bs-pill voice">голос · SMS</span>';
  return '<span class="bs-pill ok">в эфире</span>';
}

const MINI_LOCK = '<svg class="fmt-lock" viewBox="0 0 12 14" width="10" height="12" fill="none" aria-hidden="true"><rect x="1.5" y="6" width="9" height="6.5" rx="1.2" stroke="currentColor" stroke-width="1.2"/><path d="M3.5 6V4a2.5 2.5 0 0 1 5 0v2" stroke="currentColor" stroke-width="1.2"/></svg>';

export function formatPickerHtml(game, activeId, { next = false } = {}) {
  const unlocked = isDampsUnlocked(game.progress);
  const done = shiftsCompleted(game.progress);
  const row = (title, ids) => `
    <div class="field-label-row"><span class="field-label">${title}</span>${ids.includes('damps') ? '<button type="button" class="link-btn" data-fact="damps">архив D-AMPS</button>' : ''}</div>
    <div class="fmt-grid">${ids.map(id => {
      const f = BS_FORMATS.find(x => x.id === id);
      const locked = !!f.archive && !unlocked && !game.state?.retro;
      const cost = f.costDelta > 0 ? `+${f.costDelta}` : String(f.costDelta);
      const cap = f.voiceOnly ? (f.archive ? (locked ? `${done}/3 смен` : 'голос · 30 кГц') : 'голос · SMS') : `~${f.capMbps} Мбит/с`;
      const attr = next ? `data-next-fmt="${f.id}"` : `data-fmt="${f.id}" data-freq="${f.freqMHz}"`;
      return `<button type="button" class="fmt-card ${f.archive ? 'retro' : ''} ${locked ? 'locked' : ''} ${activeId === f.id ? 'active' : ''}" ${attr} aria-pressed="${activeId === f.id}" title="${escapeHtml(f.note)}">
        ${locked ? MINI_LOCK : ''}<b>${f.short} · ${f.freqMHz}</b><small>${cost} б. · ${cap}</small>
      </button>`;
    }).join('')}</div>`;
  if (game.state?.retro) return row('Ретро-стандарты', retroFormats(game.state.retroStage));
  return row('Широкополосный интернет', ['lte1800', 'lte2600', 'nr3500'])
    + row(next ? 'Голос / архив для новой БС' : 'Голос, дальность и архив', ['gsm900', 'umts2100']);
}

export function renderCategoryBody(game, bs, catId, { compact = false } = {}) {
  const st = game.state;
  const t = game.terrain;
  const cat = ANTENNA_CATEGORIES.find(c => c.id === catId) || ANTENNA_CATEGORIES[0];
  const groundH = Math.round(t.height(bs.x, bs.y));
  const topH = groundH + bs.mastH;
  const sandbox = st.missionId === 'sandbox';
  const canDelete = !bs.prewired || sandbox;
  let inner = '';

  if (cat.id === 'mount') {
    inner = `
      <div class="cat-summary">
        <div><span class="dim">Площадка</span><b>${escapeHtml(bs.siteName || 'Полевая площадка')}</b></div>
        <div><span class="dim">Место / верх опоры</span><b class="mono">${groundH} м / ${topH} м</b></div>
      </div>
      <div class="field-label">Высота опоры <button type="button" class="link-btn" data-fact="mount">как монтируют?</button></div>
      <div class="seg-row">
        <button type="button" class="seg-btn ${bs.mastH === 30 ? 'active' : ''}" data-mh="30">30 м<small>+0 б. · стандарт</small></button>
        <button type="button" class="seg-btn ${bs.mastH === 40 ? 'active' : ''}" data-mh="40">40 м<small>+7 б. · выше тени и леса</small></button>
      </div>
      <div class="cat-note">Безопасный доступ: площадка с лестницей или автовышка, каска и страховка. Выше опора — дальше видно луч, но дороже смета и шире зона помех.</div>
      <div class="action-grid two">
        <button type="button" class="btn btn-ghost btn-small" data-show-profile="1">▲ Профиль луча</button>
        ${canDelete ? `<button type="button" class="btn btn-ghost btn-small" data-del-bs="${bs.id}">✕ Убрать станцию</button>` : `<button type="button" class="btn btn-ghost btn-small" data-fact="mount">Площадка и СИЗ</button>`}
      </div>`;
  } else if (cat.id === 'aim') {
    const az = wrap360(Math.round(bs.azimuth || 0));
    const tilt = Math.round(bs.tilt != null ? bs.tilt : 4);
    inner = `
      <div class="aim-row">
        ${sectorRoseSvg(bs, compact ? 96 : 108)}
        <div class="aim-facts">
          <div><span class="dim">Азимут A</span> <b class="mono">${az}°</b></div>
          <div><span class="dim">B / C</span> <b class="mono">${(az + 120) % 360}° / ${(az + 240) % 360}°</b></div>
          <div><span class="dim">Наклон вниз</span> <b class="mono">${tilt}°</b></div>
          <button type="button" class="link-btn" data-fact="sectors">Зачем 3 × 120° и наклон?</button>
        </div>
      </div>
      <div class="field-label">Поворот веера секторов</div>
      <div class="seg-row three">
        <button type="button" class="seg-btn" data-rot="-15">↺ −15°<small>против часовой</small></button>
        <button type="button" class="seg-btn" data-autoaim="1">◎ К домам<small>авто-наводка</small></button>
        <button type="button" class="seg-btn" data-rot="15">↻ +15°<small>по часовой</small></button>
      </div>
      <div class="field-label">Электронаклон панелей вниз</div>
      <div class="seg-row three">
        ${TILT_PRESETS.map(p => `<button type="button" class="seg-btn ${Math.abs(tilt - p.deg) <= 1 ? 'active' : ''}" data-tilt="${p.deg}">${p.label}<small>${p.sub}</small></button>`).join('')}
      </div>
      <div class="cat-note">Луч с высокой сопки наклоняют к домам: 2° бьёт дальше, 8° прижимает соту к близким дворам и меньше мешает соседям.</div>`;
  } else if (cat.id === 'band') {
    const fmt = formatFor(bs);
    const loadRatio = bs.capMbps ? (bs.loadMbps || 0) / bs.capMbps : 0;
    const loadCol = bs.overloaded && !fmt.voiceOnly ? 'err-text' : (loadRatio > 0.85 ? 'warn-text' : 'ok-text');
    const pwr = bs.powerDbm || 46;
    const loadBox = fmt.voiceOnly
      ? `<div class="load-box ${fmt.archive ? 'retro-load' : ''}">
          <div class="load-head"><span>${fmt.archive ? 'Архивный TDMA · каналы 30 кГц' : 'Голосовой формат · узкая полоса'}</span><b class="mono ${fmt.archive ? 'st-amber' : ''}">${fmt.voiceOnly ? 'голос / SMS' : ''}</b></div>
          <small>${fmt.retro ? 'Учебная модель голосовой сети: радиус и качество зависят от стандарта и местности.' : 'Телефон сам возьмёт 4G/5G там, где их сигнала хватает, а на краю карты откатится на 2G для звонка.'}</small>
        </div>`
      : `<div class="load-box ${bs.overloaded ? 'bad' : ''}">
          <div class="load-head"><span>Вечерняя нагрузка · ${fmt.short}${sandbox && (st.env.trafficScale || 1) !== 1 ? ` · ×${(st.env.trafficScale || 1).toFixed(2).replace(/0$/, '')}` : ''}</span><b class="mono ${loadCol}">${bs.loadMbps || 0} / ${bs.capMbps || '—'} Мбит/с</b></div>
          <div class="meter"><div class="meter-fill" style="width:${clamp(loadRatio * 100, 2, 100)}%"></div></div>
          <small>${bs.overloaded ? '«Труба» забита: добавь соседнюю БС или более широкую полосу (4G 2600 / 5G 3500).' : 'Запас ёмкости есть.'} +3 дБ мощности не заменяют чистый эфир и полосу.</small>
        </div>`;
    inner = `
      <div class="field-label-row"><span class="field-label" style="margin-top:0">Формат базовой станции</span><button type="button" class="link-btn" data-fact="bands">чем отличаются?</button></div>
      ${formatPickerHtml(game, fmt.id)}
      <div class="cat-note"${fmt.archive ? ' style="border-color:rgba(229,191,121,.45)"' : ''}><b>${escapeHtml(fmt.gen)} ${fmt.band}:</b> ${escapeHtml(fmt.note)}</div>
      <div class="field-label">Мощность передатчика сектора</div>
      <div class="seg-row three">
        ${POWER_LEVELS.map(p => `<button type="button" class="seg-btn ${pwr === p.dbm ? 'active' : ''}" data-pwr="${p.dbm}">${p.label}<small>${p.sub}</small></button>`).join('')}
      </div>
      ${loadBox}
      ${st.showNest ? '<div class="info-box warn" style="margin-bottom:0">КСВ сектора B: <b>2,4</b> (норма &lt; 1,5) — гнездо / влага в разъёме возвращают ~4 дБ назад. <button type="button" class="link-btn" data-fact="vswr">Почему?</button></div>' : ''}`;
  } else {
    const bh = bs.backhaul;
    const opts = bs.bhOptions || [];
    const bestRrl = opts.find(o => o.type === 'rrl' && o.ok) || opts.find(o => o.type === 'rrl');
    const fib = opts.find(o => o.type === 'fiber');
    const mode = bs.rerouted ? 'reroute' : (bs.forceType || 'auto');
    const cutActive = st.env.fiberCut && st.env.fiberCut.active;
    inner = `
      <div class="info-box ${bs.online ? 'ok' : 'warn'}" style="margin-top:0">
        ${bh && bh.ok
          ? (bh.type === 'rrl' ? `✓ Радиомост → <b>${escapeHtml(bh.targetName)}</b><br><span class="mono">RSL ${bh.rsl.toFixed(0)} dBm · ${bh.dKm ? bh.dKm.toFixed(2) + ' км' : ''}</span>` : `✓ Оптика вдоль дороги до ядра<br><span class="mono">${bh.fiberKm.toFixed(1)} км трассы</span>`)
          : `⚠ Нет связи с ядром: <b>${escapeHtml(bh && bh.reason ? bh.reason : (bs.onBattery ? 'сели АКБ' : 'нет канала'))}</b>`}
      </div>
      <div class="field-label">Выбор транспорта <button type="button" class="link-btn" data-fact="rrl">про коридор РРЛ</button></div>
      <div class="seg-row ${cutActive && bestRrl && bestRrl.ok ? '' : 'three'}">
        <button type="button" class="seg-btn ${mode === 'auto' ? 'active' : ''}" data-bh="auto">Авто<small>рабочий и дешевле</small></button>
        <button type="button" class="seg-btn ${mode === 'rrl' ? 'active' : ''}" data-bh="rrl" ${!bestRrl ? 'disabled' : ''}>РРЛ<small>${bestRrl ? (bestRrl.ok ? `${bestRrl.rsl.toFixed(0)} dBm · ${bs.prewired ? '0' : bestRrl.cost} б.` : 'створ закрыт') : 'нет пары'}</small></button>
        <button type="button" class="seg-btn ${mode === 'fiber' ? 'active' : ''}" data-bh="fiber" ${!fib && bs.forceType !== 'fiber' ? 'disabled' : ''}>Оптика<small>${fib ? `${fib.fiberKm.toFixed(1)} км · ${fib.ok ? (bs.prewired ? '0' : fib.cost) + ' б.' : 'обрыв!'}` : 'обрыв на трассе'}</small></button>
      </div>
      ${cutActive && bestRrl && bestRrl.ok && !bs.rerouted ? `<button type="button" class="btn btn-accent btn-small btn-block" data-bh="reroute">⇄ Временный радиомост на время сварки</button>` : ''}
      <table class="kv-table" style="margin-top:8px">
        <tr><td>Питание шкафа</td><td class="${bs.onBattery ? 'warn-text' : ''}">${bs.onBattery ? `АКБ −48 В · ${Math.round(bs.batteryPct)}%` : '~220 В · АКБ 100%'}</td></tr>
        <tr><td>Стоимость узла с каналом</td><td>${game.stationCost(bs)} б.${bs.prewired ? ' (действ.)' : ''}</td></tr>
      </table>
      <div class="action-grid two" style="margin-top:8px">
        <button type="button" class="btn btn-ghost btn-small" data-fact="power">Питание и АКБ</button>
        <button type="button" class="btn btn-ghost btn-small" data-why="1">Почему так?</button>
      </div>`;
  }

  return `<div class="cat-hint">${escapeHtml(cat.hint)}</div>${inner}`;
}

export function bindCategoryControls(game, rootEl) {
  if (!rootEl) return;
  const st = game.state;
  rootEl.querySelectorAll('[data-antcat]').forEach(b => b.addEventListener('click', () => {
    st.antennaCat = b.dataset.antcat;
    game.audio.blip('click');
    game.renderTools();
    game.renderMapCard();
  }));
  rootEl.querySelectorAll('[data-fact]').forEach(b => b.addEventListener('click', () => showFact(b.dataset.fact)));
  rootEl.querySelectorAll('[data-why]').forEach(b => b.addEventListener('click', () => game.openWhy()));

  const sel = (st.evalRes ? st.evalRes.stations : st.stations).find(s => s.id === st.selectedBsId);
  if (!sel) return;

  rootEl.querySelectorAll('[data-mh]').forEach(b => b.addEventListener('click', () => {
    const mh = Number(b.dataset.mh);
    if (mh === sel.mastH) return;
    sel.mastH = mh;
    game.terrain.autoAim(sel, st.stations.filter(o => o.id !== sel.id));
    game.log(`${sel.name}: опора ${mh} м${mh === 40 ? ' (+7 б.) — луч поднят над препятствиями' : ''}`, 'info');
    game.audio.blip('place');
    game.recompute();
  }));
  rootEl.querySelectorAll('[data-fmt]').forEach(b => b.addEventListener('click', () => {
    game.setStationFormat(sel, b.dataset.fmt);
  }));
  rootEl.querySelectorAll('[data-pwr]').forEach(b => b.addEventListener('click', () => {
    const p = Number(b.dataset.pwr);
    if (p === (sel.powerDbm || 46)) return;
    sel.powerDbm = p; sel.powerTouched = true;
    game.log(`${sel.name}: мощность сектора ${p} дБм${p > 46 ? ' (+3 дБ, +2 б. — следи за помехами соседям)' : ''}`, 'radio');
    game.audio.blip('click');
    game.recompute();
  }));
  rootEl.querySelectorAll('[data-tilt]').forEach(b => b.addEventListener('click', () => {
    const d = Number(b.dataset.tilt);
    sel.tilt = d;
    game.log(`${sel.name}: электронаклон ${d}° вниз`, 'info');
    game.audio.blip('click');
    game.recompute();
  }));
  rootEl.querySelectorAll('[data-rot]').forEach(b => b.addEventListener('click', () => {
    sel.azimuth = wrap360(Math.round(sel.azimuth || 0) + Number(b.dataset.rot));
    game.audio.blip('click');
    game.recompute();
  }));
  rootEl.querySelectorAll('[data-autoaim]').forEach(b => b.addEventListener('click', () => {
    game.terrain.autoAim(sel, st.stations.filter(o => o.id !== sel.id));
    game.recompute();
    toast('Сектора и наклон выставлены к ближайшим группам домов', 'ok');
  }));
  rootEl.querySelectorAll('[data-bh]').forEach(b => b.addEventListener('click', () => {
    const mode = b.dataset.bh;
    if (mode === 'reroute') { sel.rerouted = true; sel.forceType = null; game.log(`${sel.name}: включён временный радиомост в обход обрыва`, 'ok'); }
    else { sel.rerouted = false; sel.forceType = mode === 'auto' ? null : mode; game.log(`${sel.name}: транспорт — ${mode === 'auto' ? 'автовыбор канала' : (mode === 'rrl' ? 'радиомост РРЛ' : 'оптика вдоль дороги')}`, 'info'); }
    game.audio.blip('click');
    game.recompute();
  }));
  rootEl.querySelectorAll('[data-del-bs]').forEach(b => b.addEventListener('click', () => game.removeStation(b.dataset.delBs)));
  rootEl.querySelectorAll('[data-show-profile]').forEach(b => b.addEventListener('click', () => {
    st.instrument = 'profile';
    if (st.mission.tabs.some(t => t.id === 'profile')) game.setStage('profile');
    else game.openWhy();
  }));
  rootEl.querySelectorAll('[data-open-mapcard]').forEach(b => b.addEventListener('click', () => {
    st.mapCardOpen = true;
    if (st.mission.tabs.some(t => t.id === 'map')) game.setStage('map');
    game.renderMapCard();
  }));
}

export function renderMapStationCard(game) {
  const el = document.getElementById('map-bs-popover');
  if (!el || !game.state) return;
  const st = game.state;
  const canShow = st.mapCardOpen && st.stage === 'map' && st.missionId !== 'm1' && st.missionId !== 'm3';
  const bs = canShow && st.evalRes ? st.evalRes.stations.find(s => s.id === st.selectedBsId) : null;
  if (!bs) { el.classList.add('hidden'); return; }
  el.classList.remove('hidden');
  const catId = st.antennaCat || 'mount';
  el.innerHTML = `
    <div class="map-card-head">
      <div class="map-card-title"><b>${escapeHtml(bs.name)}</b><span>${escapeHtml(bs.siteName || '')}</span></div>
      ${stationStatusPill(bs)}
      <button type="button" class="map-card-close" data-close-mapcard="1" aria-label="Свернуть карточку станции">✕</button>
    </div>
    <div class="map-card-switch">${st.evalRes.stations.map(s => `<button type="button" class="bs-chip ${s.id === bs.id ? 'active' : ''}" data-pick-bs="${s.id}">${escapeHtml(s.name.split('·')[0].trim())} · ${formatFor(s).short}</button>`).join('')}</div>
    ${categoryTabsHtml(catId, 'compact')}
    <div class="map-card-body">${renderCategoryBody(game, bs, catId, { compact: true })}</div>`;
  el.querySelector('[data-close-mapcard]').addEventListener('click', () => { st.mapCardOpen = false; el.classList.add('hidden'); });
  el.querySelectorAll('[data-pick-bs]').forEach(b => b.addEventListener('click', () => {
    st.selectedBsId = b.dataset.pickBs;
    st.selectedClusterId = null;
    game.renderTools();
    game.renderMapCard();
  }));
  bindCategoryControls(game, el);
  positionMapStationCard(game);
}

export function positionMapStationCard(game) {
  const el = document.getElementById('map-bs-popover');
  if (!el || el.classList.contains('hidden') || !game.state) return;
  const st = game.state;
  if (window.innerWidth <= 900) { el.style.left = ''; el.style.top = ''; el.style.right = ''; el.style.bottom = ''; return; }
  const bs = (st.evalRes ? st.evalRes.stations : st.stations).find(s => s.id === st.selectedBsId);
  const vp = document.getElementById('viewport');
  if (!bs || !vp || !game.mapView.box) return;
  const vw = vp.clientWidth, vh = vp.clientHeight;
  const p = game.mapView.toScreen(bs.x, bs.y);
  const cw = el.offsetWidth || 350, ch = el.offsetHeight || 380;
  const topSafe = 54;
  const stRef = game.state;
  const others = (stRef.evalRes ? stRef.evalRes.stations : stRef.stations).filter(o => o.id !== bs.id);
  const freePads = stRef.allowPlace ? (game.mapView.freePadPoints ? game.mapView.freePadPoints(stRef) : []) : [];
  const poi = [...others.map(o => game.mapView.toScreen(o.x, o.y)), ...freePads];
  const covers = (lx, ty) => poi.some(q => q.x > lx - 14 && q.x < lx + cw + 14 && q.y > ty - 18 && q.y < ty + ch + 18);
  let left = p.x + 28, top0 = clamp(p.y - Math.min(90, ch * 0.3), topSafe, Math.max(topSafe, vh - ch - 10));
  let side = 'right';
  if (left + cw > vw - 10 || (covers(left, top0) && p.x - cw - 24 >= 10 && !covers(p.x - cw - 28, top0))) {
    left = p.x - cw - 28; side = 'left';
  }
  if (left < 10) { left = clamp(p.x - cw / 2, 10, Math.max(10, vw - cw - 10)); side = 'float'; }
  const top = clamp(p.y - Math.min(90, ch * 0.3), topSafe, Math.max(topSafe, vh - ch - 10));
  el.dataset.side = side;
  el.style.left = `${Math.round(left)}px`;
  el.style.top = `${Math.round(top)}px`;
  el.style.setProperty('--arrow-y', `${Math.round(clamp(p.y - top - 5, 16, Math.max(16, ch - 20)))}px`);
}

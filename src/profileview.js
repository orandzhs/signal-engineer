import {curvedEarthProfile,seabedProfile} from './earth-propagation.js';
// SPDX-License-Identifier: AGPL-3.0-or-later
// SPDX-FileCopyrightText: Copyright (C) 2026 orandzhs
// Signal Engineer: free software under GNU AGPL v3.0 or later; see LICENSE.

// Friendly engineering instruments: terrain ray profile & OTDR fiber trace.
import { formatFor } from './data.js';
import { clamp, fmtKm } from './utils.js';

export function drawProfileView(ctx, w, h, model, state, tSec) {
  ctx.fillStyle = '#0c0d0e'; ctx.fillRect(0, 0, w, h);
  ctx.save();
  const top = state.city ? 126 : h > 320 ? 88 : 72;
  const left = 52, right = 24, bot = 40;
  const pw = w - left - right, ph = h - top - bot;
  const stations = state.evalRes ? state.evalRes.stations : state.stations;
  let bs = stations.find(s => s.id === state.selectedBsId) || (!state.city && stations[0]);
  let target = state.measurePoint;

  if (state.city && (!bs || !target || Math.hypot(target.x - bs.x, target.y - bs.y) < 0.001)) {
    ctx.textAlign = 'center'; ctx.fillStyle = '#e4e8ed'; ctx.font = '600 14px sans-serif';
    ctx.fillText('Профиль луча · Приморский край', w / 2, h / 2 - 12, w - 24);
    ctx.fillStyle = '#b9c6d2'; ctx.font = '12px sans-serif';
    ctx.fillText(!bs ? 'Поставьте или выберите станцию на карте.' : 'Включите «Замер» и укажите точку вдали от БС.', w / 2, h / 2 + 14, w - 24);
    ctx.restore();
    return;
  }
  if (!bs) {
    // Default illustrative profile: core <-> east across the central ridge.
    bs = { x: 1.50, y: 1.42, mastH: 30, name: 'Пример: Сопка Сосновая' };
    target = target || { x: 4.38, y: 2.69, label: 'ФАП' };
  } else if (!target) {
    target = { x: 2.30, y: 2.90, label: 'Центр Бухтово' };
  }
  const physicalProfile=model.profile(bs,target.x,target.y);
  const prof=state.city?curvedEarthProfile(physicalProfile):physicalProfile;
  if(state.city)prof.pts=seabedProfile(prof.pts);
  // Straight-line / convex-Earth view: preserve clearance without suggesting an underwater radio path.
  const low = state.city ? Math.min(0, ...prof.pts.map(p => Math.min(p.ground??p.h, p.fBot))) : 0;
  const minY = low > 15 ? Math.floor((low - 8) / 10) * 10 : Math.min(0, low);
  const high = Math.max(state.city ? 60 : 140, prof.ha + 15, ...prof.pts.map(p => Math.max(p.h, p.fTop)));
  const maxY = minY + (high - minY) * 1.08;
  const X = d => left + (d / (prof.dKm || 1)) * pw;
  const Y = v => top + ph - ((v - minY) / (maxY - minY)) * ph;

  // Grid & axes
  ctx.font = '10px "JetBrains Mono", Consolas, monospace';
  ctx.strokeStyle = 'rgba(105,112,123,0.246)'; ctx.fillStyle = '#abb2bb'; ctx.lineWidth = 1;
  const tick = state.city ? [10, 20, 25, 50, 100, 200, 500, 1000].find(t => t * ph / (maxY - minY) >= 28) || 2000 : 25;
  for (let m = Math.ceil(minY / tick) * tick; m <= maxY; m += tick) {
    const y = Y(m);
    ctx.beginPath(); ctx.moveTo(left, y); ctx.lineTo(left + pw, y); ctx.stroke();
    ctx.fillText(`${m}м`, 8, y + 3);
  }
  const nX = clamp(Math.ceil(prof.dKm * 2), 3, Math.max(3, Math.floor(pw / 70)));
  for (let i = 0; i <= nX; i++) {
    const d = prof.dKm * i / nX, x = X(d);
    ctx.beginPath(); ctx.moveTo(x, top); ctx.lineTo(x, top + ph); ctx.stroke();
    ctx.textAlign = i === 0 ? 'left' : (i === nX ? 'right' : 'center');
    ctx.fillText(prof.dKm < 1 ? `${Math.round(d * 1000)} м` : `${d.toFixed(1)} км`, x, top + ph + 16);
  }
  ctx.textAlign = 'left';

  // Fresnel corridor (light shading around beam)
  ctx.beginPath();
  prof.pts.forEach((p, i) => i ? ctx.lineTo(X(p.d), Y(p.fTop)) : ctx.moveTo(X(p.d), Y(p.fTop)));
  for (let i = prof.pts.length - 1; i >= 0; i--) { const p = prof.pts[i]; ctx.lineTo(X(p.d), Y(p.fBot)); }
  ctx.closePath();
  ctx.fillStyle = prof.blocked ? 'rgba(155,165,179,.10)' : 'rgba(232,237,242,.06)'; ctx.fill();

  // Terrain mass
  ctx.beginPath(); ctx.moveTo(X(0), top + ph);
  prof.pts.forEach(p => ctx.lineTo(X(p.d), Y(p.ground??p.h)));
  ctx.lineTo(X(prof.dKm), top + ph); ctx.closePath();
  const tg = ctx.createLinearGradient(0, top, 0, top + ph);
  tg.addColorStop(0, '#2f3b47'); tg.addColorStop(1, '#151c24');
  ctx.fillStyle = tg; ctx.fill();
  ctx.beginPath(); prof.pts.forEach((p, i) => i ? ctx.lineTo(X(p.d), Y(p.ground??p.h)) : ctx.moveTo(X(p.d), Y(p.ground??p.h)));
  ctx.strokeStyle = '#b0b7c0'; ctx.lineWidth = 1.6; ctx.stroke();

  // Sea is at 0 m MSL, raised here only by the effective-Earth plotting transform.
  if (state.city) {
    for (let i=1;i<prof.pts.length;i++) {
      const p=prof.pts[i],prev=prof.pts[i-1]; if(!p.water&&!prev.water) continue;
      ctx.fillStyle='rgba(61,159,196,.20)';ctx.beginPath();ctx.moveTo(X(prev.d),Y(prev.sea));ctx.lineTo(X(p.d),Y(p.sea));ctx.lineTo(X(p.d),Y(p.ground));ctx.lineTo(X(prev.d),Y(prev.ground));ctx.closePath();ctx.fill();
      ctx.strokeStyle='#71d6ee';ctx.lineWidth=2.5;
      ctx.beginPath();ctx.moveTo(X(prev.d),Y(prev.sea));ctx.lineTo(X(p.d),Y(p.sea));ctx.stroke();
    }
  }

  // Forest band markers along ground
  ctx.fillStyle = '#6e7682';
  for (let i = 2; i < prof.pts.length - 2; i += 4) {
    const p = prof.pts[i];
    if (p.land !== 2) continue;
    const x = X(p.d), y = Y(p.h);
    ctx.beginPath(); ctx.moveTo(x, y - 7); ctx.lineTo(x - 3, y - 1); ctx.lineTo(x + 3, y - 1); ctx.fill();
  }

  // Ray line
  const blocked = prof.blocked;
  const rayCol = blocked ? '#d9825f' : '#dfe6ee';
  ctx.save();
  ctx.strokeStyle = rayCol; ctx.lineWidth = 2;
  if (blocked) ctx.setLineDash([7, 5]);
  ctx.beginPath();
  prof.pts.forEach((p, i) => i ? ctx.lineTo(X(p.d), Y(p.ray)) : ctx.moveTo(X(p.d), Y(p.ray)));
  ctx.stroke();
  ctx.restore();


  // Antenna mast at left & receiver at right
  const hSite = model.height(bs.x, bs.y);
  ctx.strokeStyle = '#e4e8ed'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(X(0), Y(hSite)); ctx.lineTo(X(0), Y(prof.ha)); ctx.stroke();
  ctx.fillStyle = '#c9d3dd'; ctx.beginPath(); ctx.arc(X(0), Y(prof.ha), 4, 0, Math.PI * 2); ctx.fill();
  const rxX = X(prof.dKm), rxY = Y(prof.hb);
  ctx.fillStyle = '#e9edf2'; ctx.fillRect(rxX - 5, rxY, 10, 8);
  ctx.beginPath(); ctx.moveTo(rxX - 7, rxY); ctx.lineTo(rxX, rxY - 6); ctx.lineTo(rxX + 7, rxY); ctx.fill();

  // Obstruction callout
  if (blocked && prof.obsKm > 0.02 && prof.obsKm < prof.dKm - 0.02) {
    const ox = X(prof.obsKm), oy = Y(prof.tr.obsH);
    const pNear = prof.pts.reduce((a, p) => Math.abs(p.d - prof.obsKm) < Math.abs(a.d - prof.obsKm) ? p : a, prof.pts[0]);
    const ry = Y(pNear.ray);
    ctx.strokeStyle = '#d9825f'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(ox, oy); ctx.lineTo(ox, ry); ctx.stroke();
    ctx.fillStyle = '#d3dce5'; ctx.font = '600 11px Inter, sans-serif'; ctx.textAlign = 'center';
    ctx.fillText(`▲ +${Math.round(prof.maxObs)} м выше луча`, clamp(ox, left + 60, left + pw - 60), Math.max(top + 12, oy - 8));
    ctx.textAlign = 'left';
  }

  // Crane marker if RRL corridor inspection is active (canvas Y grows downward!)
  if (state.highlightRrl && state.env && state.env.crane && state.env.crane.active) {
    const mx = left + pw * 0.52;
    const pMid = prof.pts[Math.floor(prof.pts.length * 0.52)];
    const gy = Y(pMid.h), rayY = Y(pMid.ray), fBotY = Y(pMid.fBot);
    const up = state.env.crane.boomUp;
    const mastTopY = up ? rayY - 16 : Math.min(gy - 10, fBotY + 20);
    const jibX = mx + (up ? 26 : 16), jibY = up ? rayY + 3 : mastTopY + 9;
    // Base truck on the ground
    ctx.fillStyle = up ? '#d0a95c' : '#8d9aa8';
    ctx.fillRect(mx - 10, gy - 5, 20, 5);
    ctx.strokeStyle = up ? '#d0a95c' : '#8d9aa8'; ctx.lineWidth = 2;
    if (!up) ctx.setLineDash([3, 3]);
    ctx.beginPath(); ctx.moveTo(mx - 3, gy - 5); ctx.lineTo(mx - 3, mastTopY); ctx.lineTo(jibX, jibY); ctx.stroke();
    ctx.setLineDash([]);
    ctx.textAlign = 'left';
    if (up) {
      ctx.fillStyle = 'rgba(155,165,179,.26)';
      ctx.fillRect(mx - 4, Y(pMid.fTop), 8, Math.max(2, fBotY - Y(pMid.fTop)));
      ctx.fillStyle = '#d8b56e'; ctx.font = '600 11px Inter, sans-serif';
      ctx.save(); ctx.shadowColor = '#040812'; ctx.shadowBlur = 5;
      ctx.fillText('▲ Стрела в зоне Френеля · RSL −91 dBm', clamp(mx - 150, left, left + pw - 235), Math.max(top + 13, mastTopY - 10));
      ctx.restore();
    } else {
      ctx.fillStyle = '#d8dce1'; ctx.font = '10.5px Inter, sans-serif';
      ctx.fillText('стрела опущена · RSL −45 dBm', clamp(mx + 8, left, left + pw - 160), Math.max(top + 13, mastTopY - 6));
    }
  }

  // Header summary card
  ctx.textAlign = 'left';
  if (state.city) {
    const link = state.cityMeasurement?.links.find(l => l.bsId === bs.id) || model.linkAt(bs, target, state.env);
    ctx.font = '600 14px sans-serif'; ctx.fillStyle = blocked ? '#efab87' : '#8fd0b7';
    ctx.fillText(`${link.seaDiffractionDb>0?'За радиогоризонтом · дифракция на сферической Земле':blocked?'Радиотень · потери на рельефе':'Прямая видимость · дифракционные потери'} ${link.diffLoss.toFixed(1)} дБ`, left, top - 58, pw);
    ctx.fillStyle = '#e1e8ed'; ctx.font = '12px sans-serif';
    ctx.fillText(`${bs.name} (${Math.round(prof.ha)} м) → приёмник (${Math.round(prof.hb)} м) · ${fmtKm(prof.dKm)}`, left, top - 38, pw);
    ctx.fillStyle = '#b6c5d0'; ctx.font = '11px monospace';
    ctx.fillText(`${bs.freqMHz} МГц · RSRP ${link.rsrp.toFixed(1)} dBm · ${formatFor(bs).omni ? 'круговая ТД' : `азимут A ${bs.azimuth}°`}`, left, top - 20, pw);
    ctx.textAlign='right';ctx.font='10px sans-serif';ctx.fillText('Эквивалентный профиль k=4/3 · вертикальный масштаб увеличен',left+pw,top-5,pw);ctx.textAlign='left';
    ctx.fillText(`Море: ${(prof.tr.waterKm || 0).toFixed(2)} км · дно условное, не батиметрия · пунктир — геометрическая прямая`, left, h - 6, pw);
    ctx.restore();
    return;
  }
  const link = state.evalRes && bs.id ? model.linkAt(bs, { x: target.x, y: target.y, h: Math.max(1.5, model.height(target.x, target.y)), indoor: 4 }, { weather: (state.env && state.env.weather) || 'clear' }) : null;
  ctx.font = '600 12px Inter, sans-serif';
  ctx.fillStyle = blocked ? '#d9e0e8' : '#8fd0b7';
  const title = state.highlightRrl
    ? (state.env.crane && state.env.crane.boomUp ? 'Радиомост: рельеф чистый, но стрела крана периодически входит в коридор луча' : 'Радиомост: коридор свободен — пролёт стабилен')
    : (blocked ? `Сопка перекрывает прямую видимость · потери на дифракции +${Math.round(prof.tr.diffLoss)} дБ` : `Прямая видимость есть · запас над препятствием ${Math.max(0, Math.round(-prof.maxObs))} м`);
  ctx.fillText(title, left, top - 40);
  ctx.font = '10.5px Inter, sans-serif'; ctx.fillStyle = '#c1c8d1';
  const sub = `${bs.name || 'Станция'} (антенна ${Math.round(prof.ha)} м) → ${target.label || 'точка замера'} · ${prof.dKm.toFixed(2)} км${link ? ` · FSPL ${link.fspl.toFixed(1)} дБ · лес ${link.forestLoss.toFixed(1)} дБ · RSRP ≈ ${link.rsrp.toFixed(0)} dBm` : ''}`;
  ctx.fillText(sub, left, top - 23);
  ctx.restore();
}

export function drawOtdrView(ctx, w, h, state, tSec) {
  ctx.fillStyle = '#0c0d0e'; ctx.fillRect(0, 0, w, h);
  const top = h > 320 ? 88 : 72;
  const left = 50, right = 26, bot = 38;
  const pw = w - left - right, ph = h - top - bot;
  const lenKm = 3.2;
  const X = km => left + (km / lenKm) * pw;
  const Y = db => top + ((2 - db) / 36) * ph; // +2 .. -34 dB
  const measured = state.caseState && state.caseState.otdrDone;
  const cutKm = state.env && state.env.fiberCut ? state.env.fiberCut.km : 1.8;
  const fixed = state.caseState && state.caseState.fiberFixed;

  ctx.save();
  ctx.textAlign = 'left';
  ctx.font = '10px "JetBrains Mono", Consolas, monospace';
  ctx.strokeStyle = 'rgba(105,112,123,0.264)'; ctx.fillStyle = '#abb2bb';
  for (let db = 0; db >= -30; db -= 10) {
    const y = Y(db); ctx.beginPath(); ctx.moveTo(left, y); ctx.lineTo(left + pw, y); ctx.stroke();
    ctx.fillText(`${db} дБ`, 6, y + 3);
  }
  for (let km = 0; km <= 3.01; km += 0.4) {
    const x = X(km); ctx.beginPath(); ctx.moveTo(x, top); ctx.lineTo(x, top + ph); ctx.stroke();
    ctx.textAlign = 'center'; ctx.fillText(`${km.toFixed(1)}`, x, top + ph + 15);
  }
  ctx.textAlign = 'left';

  ctx.font = '600 12.5px Inter, sans-serif'; ctx.fillStyle = '#f2f5f8';
  ctx.fillText('OTDR · рефлектограмма магистрального волокна (λ 1310 нм)', left, top - 40);
  ctx.font = '11px Inter, sans-serif'; ctx.fillStyle = '#c1c8d1';
  ctx.fillText(fixed ? 'После сварки муфты: трасса проходит до кросса 3,2 км' : (measured ? `Резкий отражённый пик и обрыв трассы на ${cutKm.toFixed(1)} км — едем к колодцу № 18 у трассы` : 'Нажми «Сделать замер OTDR», чтобы увидеть, где оборвано волокно'), left, top - 23);

  const traceY = km => {
    let db = -1.2 - km * 1.1;
    if (km > 0.8) db -= 0.5; // splice
    if (km > 1.55) db -= 0.9; // cross-connect
    return db + Math.sin(km * 37 + tSec * 2) * 0.15;
  };
  const endKm = fixed ? lenKm : (measured ? cutKm : lenKm);
  ctx.beginPath();
  for (let i = 0; i <= 260; i++) {
    const km = (i / 260) * endKm;
    const x = X(km), y = Y(traceY(km));
    if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  ctx.strokeStyle = fixed ? '#55b493' : (measured ? '#c9d3dd' : '#989fa8'); ctx.lineWidth = 2; ctx.stroke();

  // Launch pulse & connector event
  ctx.fillStyle = '#e4e8ed'; ctx.font = '10px Inter, sans-serif';
  ctx.fillText('Кросс узла', X(0.04), Y(-0.2) - 8);
  ctx.fillText('сварка 0,8 км', X(0.72), Y(traceY(0.8)) - 8);
  ctx.fillText('муфта 1,55 км', X(1.22), Y(traceY(1.55)) - 12);

  if (measured && !fixed) {
    const cx = X(cutKm), baseY = Y(traceY(cutKm));
    // Fresnel reflection spike + drop to noise
    ctx.strokeStyle = '#d9825f'; ctx.lineWidth = 2.2;
    ctx.beginPath(); ctx.moveTo(cx - 3, baseY); ctx.lineTo(cx, Y(1.2)); ctx.lineTo(cx + 3, baseY); ctx.stroke();
    ctx.beginPath();
    for (let i = 0; i <= 90; i++) {
      const km = cutKm + (i / 90) * (lenKm - cutKm);
      const x = X(km), y = Y(-26 - (km - cutKm) * 1.4 + Math.sin(i * 2.3) * 0.9);
      if (i === 0) ctx.lineTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.lineWidth = 1.4; ctx.stroke();
    ctx.fillStyle = 'rgba(155,165,179,.20)';
    ctx.fillRect(cx - 2, top, 4, ph);
    callout(ctx, clamp(cx + 24, left + 90, left + pw - 90), baseY + 42, `✕ ОБРЫВ: ${cutKm.toFixed(1)} км`, '#d9825f');
    ctx.fillStyle = '#c1c8d1'; ctx.font = '10.5px Inter, sans-serif';
    ctx.fillText('после обрыва — только шум', clamp(cx + 10, left, left + pw - 150), Y(-22));
  } else if (!measured) {
    ctx.fillStyle = 'rgba(12,13,14,0.6)'; ctx.fillRect(left + pw * 0.35, top, pw * 0.65, ph);
    callout(ctx, left + pw * 0.66, top + ph * 0.45, 'Замер ещё не снят', '#9aa8b7');
  } else if (fixed) {
    callout(ctx, left + pw * 0.7, top + 26, '✓ Волокно восстановлено · потери в норме', '#55b493');
  }
  ctx.restore();
}

function callout(ctx, x, y, text, col) {
  ctx.save();
  ctx.font = '700 12px Inter, "Segoe UI", sans-serif';
  const w = ctx.measureText(text).width + 18;
  ctx.fillStyle = 'rgba(18,20,22,0.96)'; ctx.strokeStyle = col; ctx.lineWidth = 1.3;
  ctx.beginPath(); ctx.roundRect(x - w / 2, y - 12, w, 24, 5); ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.fillText(text, x, y + 4);
  ctx.restore();
}

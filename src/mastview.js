// SPDX-License-Identifier: AGPL-3.0-or-later
// SPDX-FileCopyrightText: Copyright (C) 2026 orandzhs
// Signal Engineer: free software under GNU AGPL v3.0 or later; see LICENSE.

// Side-view 2D mast + climatic cabinet scene for Level 1 (and hardware inspections).
import { BUILD_STEPS, CABLE_STEPS } from './data.js';
import { clamp, lerp } from './utils.js';

// The remote footing uses the same polyline as the visible ridge (not a guessed y).
export function mastRidgeY(w,h,x){
 const gh=34+.84*(h-48),t=clamp(x/w*40,0,40),i=Math.min(39,Math.floor(t));
 const at=k=>gh-24-Math.sin(k*.42)*12-Math.exp(-(((k-35)/5)**2))*54-Math.exp(-(((k-6)/6)**2))*26;
 return lerp(at(i),at(i+1),t-i);
}

export class MastView {
  constructor() {
    this.hoverStep = null;
  }

  layout(w, h) {
    const top = 34, bottom = 14;
    return { w, h, top, ground: h - bottom - (h - top - bottom) * 0.04 };
  }

  toPx(w, h, nx, ny) {
    const top = 34, bot = 14;
    return { x: nx * w, y: top + ny * (h - top - bot) };
  }

  pick(px, py, w, h, placed = null, equipment = null) {
    const top = 34, bot = 14;
    const nx = px / w;
    let ny = (py - top) / (h - top - bot);
    if(equipment&&nx>=.33&&nx<.60)ny=.84-(.84-ny)/(equipment.mastH/40);
    for (const st of BUILD_STEPS) {
      if(placed?.has(st.id))continue;
      const s = st.slot;
      const padX = st.id === 'panels' || st.id === 'mast' ? 0.02 : 0.015;
      if (nx >= s.x - padX && nx <= s.x + s.w + padX && ny >= s.y - 0.02 && ny <= s.y + s.h + 0.03) return st.id;
    }
    if (nx > 0.33 && nx < 0.79 && ny > 0.1 && ny < 0.86) return 'cable';
    return null;
  }

  draw(ctx, w, h, state, tSec) {
    const m = state.build;
    const placed = m.placed;
    const cables = m.cables;
    const accent = state.accent || '#fe8019';
    const equipment=state.workshop?{mastH:30,powerDbm:46,tilt:5,cooling:'passive',...state.workshopEquipment}:null;
    const towerScale=equipment?equipment.mastH/40:1;
    const P = (nx, ny) => this.toPx(w, h, nx, equipment&&nx>=.33&&nx<.60?.84-(.84-ny)*towerScale:ny);
    const top = 34, bot = 14;
    const gh = P(0, 0.84).y,workshop=!!state.workshop;

    if(workshop){ctx.fillStyle='#282828';ctx.fillRect(0,0,w,h);}
    else {
    // Night engineering sky + distant Primorye ridges
    const sky = ctx.createLinearGradient(0, 0, 0, gh);
    sky.addColorStop(0, '#282828'); sky.addColorStop(0.65, '#32302f'); sky.addColorStop(1, '#3c3836');
    ctx.fillStyle = sky; ctx.fillRect(0, 0, w, h);

    ctx.fillStyle = '#151719';
    ctx.beginPath(); ctx.moveTo(0, gh);
    for (let i = 0; i <= 40; i++) {
      const x = i / 40 * w;
      const y = mastRidgeY(w,h,x);
      ctx.lineTo(x, y);
    }
    ctx.lineTo(w, gh); ctx.closePath(); ctx.fill();

    }

    // Blueprint grid + height ruler (0..40 m)
    ctx.strokeStyle = 'rgba(105,112,123,0.132)'; ctx.lineWidth = 1;
    const y40 = P(0, 0.08).y;
    const rulerMax=40;
    for (let mtr = 0; mtr <= rulerMax; mtr += 5) {
      const y = lerp(gh, y40, mtr / rulerMax);
      ctx.beginPath(); ctx.moveTo(38, y); ctx.lineTo(w - 12, y); ctx.stroke();
      ctx.save();
      ctx.fillStyle = '#a5acb5'; ctx.font = '9.5px "JetBrains Mono", monospace'; ctx.textAlign = 'left';
      ctx.fillText(`${mtr} м`, 4, y + 3);
      ctx.restore();
      ctx.strokeStyle = mtr % 10 === 0 ? 'rgba(160,167,176,0.308)' : 'rgba(105,112,123,0.158)';
      ctx.beginPath(); ctx.moveTo(34, y); ctx.lineTo(38, y); ctx.stroke();
      ctx.strokeStyle = 'rgba(105,112,123,0.132)';
    }

    if(!workshop){
    // Ground & concrete pad
    const ground = ctx.createLinearGradient(0, gh, 0, h);
    ground.addColorStop(0, '#16181a'); ground.addColorStop(1, '#282828');
    ctx.fillStyle = ground; ctx.fillRect(0, gh, w, h - gh);
    ctx.strokeStyle = '#3b3f45'; ctx.beginPath(); ctx.moveTo(0, gh + 0.5); ctx.lineTo(w, gh + 0.5); ctx.stroke();
    const padA = P(0.40, 0.84), padB = P(0.79, 0.86);
    ctx.fillStyle = '#1f2125';
    ctx.beginPath(); ctx.moveTo(padA.x, padA.y); ctx.lineTo(padB.x, padB.y - 4); ctx.lineTo(padB.x + 12, padB.y + 6); ctx.lineTo(padA.x - 10, padA.y + 9); ctx.fill();
    ctx.strokeStyle = '#4b5059'; ctx.stroke();

    }

    // Remote relay hill & opposite dish
    const rem = P(0.89, 0.47);
    const remBase = {x:rem.x,y:mastRidgeY(w,h,rem.x)+2};
    if(!workshop){
    drawRemoteCellTower(ctx,rem,remBase,placed.has('backhaul')?accent:'#89939e');
    drawTag(ctx, rem.x, remBase.y + 20, 'Опорный узел · соседняя сопка', '#bec5ce');
    }

    // RRL beam when backhaul placed & wired
    const dishPos = P(0.575, 0.505);
    if (!workshop&&placed.has('backhaul')) {
      const live = cables.has('bh');
      ctx.save();
      ctx.strokeStyle = live ? 'rgba(215,225,235,.82)' : 'rgba(130,145,162,.35)';
      ctx.lineWidth = live ? 2 : 1.2;
      ctx.setLineDash(live ? [8, 6] : [3, 5]);
      ctx.lineDashOffset = 0;
      ctx.beginPath(); ctx.moveTo(dishPos.x + 6, dishPos.y); ctx.lineTo(rem.x - 6, rem.y); ctx.stroke();
      ctx.setLineDash([2, 4]); ctx.lineWidth = 9;
      ctx.strokeStyle = live ? 'rgba(215,225,235,.07)' : 'rgba(130,145,162,.04)';
      ctx.stroke();
      ctx.restore();
      if (live) drawTag(ctx, (dishPos.x + rem.x) / 2 + 10, (dishPos.y + rem.y) / 2 - 10, 'Радиомост · RSL −48 dBm', '#c9d3dd');
    }

    // Power feed from utility pillar (left)
    const util = P(0.30, 0.81);
    ctx.fillStyle = '#3c3836'; ctx.strokeStyle = '#4b4f57';
    ctx.fillRect(util.x - 8, util.y - 18, 16, 20); ctx.strokeRect(util.x - 8, util.y - 18, 16, 20);
    ctx.fillStyle = state.env && state.env.mainsFail && state.env.mainsFail.active ? '#d9825f' : '#d0a95c';
    ctx.font = '10px sans-serif'; ctx.textAlign = 'center'; ctx.fillText('~', util.x, util.y - 5);
    drawTag(ctx, util.x, util.y + 16, 'Ввод −48 В', '#d7dbe0');

    // Access: service van + aerial lift & technician
    if (!workshop&&placed.has('mast')) {
      const van = P(0.17, 0.82);
      ctx.fillStyle = '#2a2d32'; ctx.strokeStyle = '#747b88';
      ctx.beginPath(); ctx.roundRect(van.x - 26, van.y - 15, 48, 14, 3); ctx.fill(); ctx.stroke();
      ctx.fillStyle = accent; ctx.fillRect(van.x - 24, van.y - 8, 44, 3);
      ctx.fillStyle = accent; ctx.fillRect(van.x + 8, van.y - 13, 11, 5);
      ctx.fillStyle = '#0c0d0e';
      ctx.beginPath(); ctx.arc(van.x - 15, van.y, 5, 0, Math.PI * 2); ctx.arc(van.x + 12, van.y, 5, 0, Math.PI * 2); ctx.fill();
      const plat = P(0.455, 0.33);
      ctx.strokeStyle = '#d0a95c'; ctx.lineWidth = 2.2;
      ctx.beginPath(); ctx.moveTo(van.x - 4, van.y - 15); ctx.lineTo((van.x + plat.x) / 2, van.y - 46); ctx.lineTo(plat.x - 8, plat.y + 6); ctx.stroke();
      ctx.fillStyle = '#40454c'; ctx.strokeStyle = '#b2b9c2'; ctx.lineWidth = 1;
      ctx.fillRect(plat.x - 15, plat.y - 2, 16, 8); ctx.strokeRect(plat.x - 15, plat.y - 2, 16, 8);
      // Tiny engineer with helmet & harness
      const ex = plat.x - 7, ey = plat.y - 10;
      ctx.fillStyle = accent; ctx.beginPath(); ctx.arc(ex, ey, 3, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#d0a95c'; ctx.fillRect(ex - 3.5, ey - 3.5, 7, 2.2);
      ctx.strokeStyle = accent; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(ex, ey + 3); ctx.lineTo(plat.x + 4, plat.y - 8); ctx.stroke();
      drawTag(ctx, van.x, van.y + 15, 'Автовышка · страховка', accent);
    }

    // Mast foundation ghost or lattice tower
    const baseL = P(0.455, 0.84), baseR = P(0.525, 0.84), topP = P(0.49, 0.08);
    if (!placed.has('mast')) {
      ctx.setLineDash([4, 4]); ctx.strokeStyle = '#4b5059';
      ctx.beginPath(); ctx.moveTo(baseL.x, baseL.y); ctx.lineTo(topP.x, topP.y); ctx.lineTo(baseR.x, baseR.y); ctx.stroke();
      ctx.setLineDash([]);
    } else {
      ctx.strokeStyle = '#bbc2cb'; ctx.lineWidth = 1.6;
      const segs = equipment?Math.round(equipment.mastH/3):11;
      const leftAt = k => lerp(baseL.x, topP.x - 3, k), rightAt = k => lerp(baseR.x, topP.x + 3, k);
      const yAt = k => lerp(baseL.y, topP.y, k);
      ctx.beginPath(); ctx.moveTo(baseL.x, baseL.y); ctx.lineTo(topP.x - 3, topP.y);
      ctx.moveTo(baseR.x, baseR.y); ctx.lineTo(topP.x + 3, topP.y); ctx.stroke();
      ctx.lineWidth = 1; ctx.strokeStyle = '#747b88';
      for (let k = 0; k < segs; k++) {
        const t0 = k / segs, t1 = (k + 1) / segs;
        ctx.beginPath();
        ctx.moveTo(leftAt(t0), yAt(t0)); ctx.lineTo(rightAt(t1), yAt(t1));
        ctx.moveTo(rightAt(t0), yAt(t0)); ctx.lineTo(leftAt(t1), yAt(t1));
        ctx.moveTo(leftAt(t0), yAt(t0)); ctx.lineTo(rightAt(t0), yAt(t0));
        ctx.stroke();
      }
      // Work platform
      const pfL = P(0.44, 0.33), pfR = P(0.54, 0.33);
      ctx.strokeStyle = '#dde1e6'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(pfL.x, pfL.y); ctx.lineTo(pfR.x, pfR.y); ctx.stroke();
      // Top beacon
      const on = m.powerOn;
      ctx.fillStyle = on ? '#c9d3dd' : '#d9825f';
      ctx.beginPath(); ctx.arc(topP.x, topP.y - 4, 2.6, 0, Math.PI * 2); ctx.fill();
    }

    // Visible steel brackets connect equipment to the lattice, not empty sky.
    const mount=(nx,ny)=>{
      const p=P(nx,ny),t=clamp((.84-ny)/(.84-.08),0,1);
      const l=lerp(baseL.x,topP.x-3,t),r=lerp(baseR.x,topP.x+3,t);
      ctx.strokeStyle='#939aa3';ctx.lineWidth=2;
      ctx.beginPath();ctx.moveTo(p.x,p.y);ctx.lineTo(p.x<(l+r)/2?l:r,p.y);ctx.stroke();
      ctx.fillStyle='#bbc2cb';ctx.fillRect(p.x-2,p.y-4,4,8);
    };
    if(placed.has('mast')){
      if(placed.has('rrh')){mount(.405,.38);mount(.488,.36);mount(.545,.38);}
      if(placed.has('backhaul')){mount(.575,.505);}
    }

    // Optical line down the mast (drawn behind boxes)
    if (cables.has('cpri')) {
      const a = P(0.49, 0.38), b = P(0.505, 0.83), c = P(0.625, 0.70);
      drawCable(ctx, [[a.x, a.y], [b.x, b.y], [c.x, c.y]], '#f4d35e', tSec, true);
    }
    if (cables.has('bh')) {
      const a = P(0.625, 0.70), b = P(0.505, 0.83), c = P(0.575, 0.505);
      const rack=P(.505,.505);
      drawCable(ctx, [[a.x, a.y], [b.x, b.y], [rack.x,rack.y], [c.x, c.y]], '#c9d3dd', tSec, false);
    }
    if (cables.has('pwr')) {
      const cab = P(0.615, 0.79);
      drawCable(ctx, [[util.x + 8, util.y - 4], [(util.x + cab.x) / 2, gh + 4], [cab.x, cab.y]], state.env && state.env.mainsFail && state.env.mainsFail.active ? '#d9825f' : '#55b493', tSec, false);
    }

    // Sector panel antennas + RRH boxes + RF jumpers
    const ants = [
      { ax: 0.382, ay: 0.145, rx: 0.405, ry: 0.355, az: '0°' },
      { ax: 0.490, ay: 0.120, rx: 0.488, ry: 0.335, az: '120°' },
      { ax: 0.568, ay: 0.150, rx: 0.545, ry: 0.355, az: '240°' },
    ];
    for (let i = 0; i < ants.length; i++) {
      const a = ants[i];
      if (placed.has('panels')) {
        const p = P(a.ax, a.ay);
        const aw = Math.max(7, w * 0.018), ah = (h - top - bot) * 0.165*towerScale;
        // Mechanical downtilt pivots each panel about its mounting centre.
        ctx.save();ctx.translate(p.x,p.y+ah/2);ctx.rotate((equipment?.tilt||0)*Math.PI/180*(i===0?-1:1));ctx.translate(-p.x,-p.y-ah/2);
        ctx.fillStyle = accent; ctx.strokeStyle = '#bec5ce'; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.roundRect(p.x - aw / 2, p.y, aw, ah, 2); ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#bdc4cd'; ctx.fillRect(p.x - aw / 2, p.y + ah * 0.32, aw, 2); ctx.fillRect(p.x - aw / 2, p.y + ah * 0.72, aw, 2);
        ctx.restore();
        const mastX = P(0.49, a.ay + 0.08).x;
        ctx.strokeStyle = '#939aa3'; ctx.beginPath(); ctx.moveTo(p.x, p.y + ah * 0.5); ctx.lineTo(mastX, p.y + ah * 0.5); ctx.stroke();
        if (m.powerOn) {
          const dir = i === 0 ? -1 : (i === 2 ? 1 : 0.2);
          for (let r = 1; r <= 3; r++) {
            const ph = (tSec * 1.2 + r * 0.3) % 1;
            ctx.strokeStyle = `rgba(96,220,255,${(1 - ph) * 0.55})`;
            ctx.beginPath(); ctx.arc(p.x, p.y + ah * 0.4, 8 + ph * 28, dir < 0 ? Math.PI * 0.65 : -Math.PI * 0.35, dir < 0 ? Math.PI * 1.35 : Math.PI * 0.35); ctx.stroke();
          }
        }
      }
      if (placed.has('rrh')) {
        const r = P(a.rx, a.ry);
        const powerScale=equipment?({43:.78,46:1,49:1.27}[equipment.powerDbm]):1;
        const rw = Math.max(9, w * 0.024)*powerScale, rh = (h - top - bot) * 0.075*powerScale;
        ctx.fillStyle = '#9aa1aa'; ctx.strokeStyle = '#dde1e6';
        ctx.beginPath(); ctx.roundRect(r.x - rw / 2, r.y, rw, rh, 2); ctx.fill(); ctx.stroke();
        if(equipment){
          ctx.strokeStyle='#68717d';ctx.lineWidth=1;
          const fins={43:3,46:5,49:8}[equipment.powerDbm];
          for(let k=1;k<=fins;k++){const x=r.x-rw/2+rw*k/(fins+1);ctx.beginPath();ctx.moveTo(x,r.y+5);ctx.lineTo(x,r.y+rh-4);ctx.stroke();}
        }
        ctx.fillStyle = cables.has('rf') ? '#55b493' : '#d0a95c';
        ctx.fillRect(r.x + rw / 2 - 3, r.y + 3, 2, 2);
        if (cables.has('rf') && placed.has('panels')) {
          const p = P(a.ax, a.ay + 0.165);
          drawCable(ctx, [[p.x, p.y], [p.x + (i === 0 ? -3 : 3), (p.y + r.y) / 2], [r.x, r.y]], '#c9d3dd', tSec, false);
        }
      }
    }

    if (placed.has('panels')) {
      const p = P(0.355, 0.12);
      drawTag(ctx, p.x + 6, p.y, equipment?`Панели ×3 · наклон ${equipment.tilt}°`:'Панельные антенны ×3', accent);
    }
    if (placed.has('rrh')) {
      const p = P(0.35, 0.40);
      drawTag(ctx, p.x + 12, p.y + 6, equipment?`RRH ×3 · ${{43:20,46:40,49:80}[equipment.powerDbm]} Вт`:'Приёмопередатчики RRH', '#dde1e6');
    }
    if (placed.has('backhaul')) {
      drawDish(ctx, dishPos.x, dishPos.y, 1, accent);
      drawTag(ctx, dishPos.x + 18, dishPos.y + 16, 'Радиорелейная', accent);
    }

    // Climatic cabinet with visible BBU & battery shelves
    if (placed.has('bbu')) {
      const c0 = P(0.61, 0.64), c1 = P(0.77, 0.84);
      const cw = c1.x - c0.x, ch = c1.y - c0.y;
      ctx.fillStyle = '#1b2c48'; ctx.strokeStyle = '#7b9cc9'; ctx.lineWidth = 1.4;
      ctx.fillRect(c0.x, c0.y, cw, ch); ctx.strokeRect(c0.x, c0.y, cw, ch);
      ctx.fillStyle = '#0a1426'; ctx.fillRect(c0.x + 4, c0.y + 12, cw - 8, ch - 16);
      // Header thermostat
      ctx.fillStyle = '#29436b'; ctx.fillRect(c0.x + 4, c0.y + 3, cw - 8, 7);
      ctx.fillStyle = '#c9d3dd'; ctx.font = '8px "JetBrains Mono", monospace'; ctx.textAlign = 'left';
      ctx.fillText('+22°C', c0.x + 7, c0.y + 9);
      // Open door to the right
      ctx.fillStyle = '#243b5e'; ctx.strokeStyle = '#5f83b4';
      ctx.beginPath(); ctx.moveTo(c1.x, c0.y); ctx.lineTo(c1.x + cw * 0.42, c0.y + 5); ctx.lineTo(c1.x + cw * 0.42, c1.y - 3); ctx.lineTo(c1.x, c1.y); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.strokeStyle = '#3e5f8f';
      for (let v = 0; v < 4; v++) { ctx.beginPath(); ctx.moveTo(c1.x + 4, c0.y + 12 + v * 4); ctx.lineTo(c1.x + cw * 0.32, c0.y + 15 + v * 4); ctx.stroke(); }

      if(equipment?.cooling==='shade'){
        // Ventilated double roof, with a visible air gap above the cabinet.
        ctx.fillStyle='#abb2bb';ctx.strokeStyle='#d1d7df';
        ctx.beginPath();ctx.moveTo(c0.x-9,c0.y-7);ctx.lineTo(c1.x+cw*.42+7,c0.y-7);ctx.lineTo(c1.x+cw*.42+12,c0.y-14);ctx.lineTo(c0.x-4,c0.y-14);ctx.closePath();ctx.fill();ctx.stroke();
        ctx.beginPath();ctx.moveTo(c0.x+5,c0.y-7);ctx.lineTo(c0.x+5,c0.y);ctx.moveTo(c1.x-5,c0.y-7);ctx.lineTo(c1.x-5,c0.y);ctx.stroke();
      }else if(equipment?.cooling==='active'){
        const fx=c1.x+cw*.22,fy=c0.y+ch*.56,fr=Math.min(cw*.13,ch*.19);
        ctx.fillStyle='#435366';ctx.strokeStyle='#b6c4d1';ctx.fillRect(fx-fr-4,fy-fr-5,fr*2+8,fr*2+10);ctx.strokeRect(fx-fr-4,fy-fr-5,fr*2+8,fr*2+10);
        ctx.beginPath();ctx.arc(fx,fy,fr,0,Math.PI*2);ctx.stroke();
        for(let k=0;k<4;k++){const a=k*Math.PI/2;ctx.beginPath();ctx.moveTo(fx,fy);ctx.lineTo(fx+Math.cos(a)*fr,fy+Math.sin(a)*fr);ctx.stroke();}
        ctx.fillStyle='#55b493';ctx.fillRect(fx-2,fy+fr+2,4,2);
      }
      if(equipment)drawTag(ctx,c0.x+cw*.65,c0.y-22,{passive:'Пассивные жалюзи',shade:'Солнцезащитный кожух',active:'Активное охлаждение'}[equipment.cooling],'#c9dcf5');

      // IDU shelf
      if (placed.has('backhaul')) {
        const y = c0.y + 15;
        ctx.fillStyle = '#314b78'; ctx.fillRect(c0.x + 7, y, cw - 14, 7);
        ctx.fillStyle = cables.has('bh') ? '#55b493' : '#d0a95c'; ctx.fillRect(c1.x - 11, y + 2, 3, 3);
      }
      // BBU system unit
      const by = c0.y + ch * 0.34;
      ctx.fillStyle = '#2b4f83'; ctx.strokeStyle = '#8cb6e8';
      ctx.fillRect(c0.x + 7, by, cw - 14, ch * 0.22); ctx.strokeRect(c0.x + 7, by, cw - 14, ch * 0.22);
      for (let k = 0; k < 4; k++) {
        ctx.fillStyle = cables.has('cpri') ? (k % 2 ? '#c9d3dd' : '#55b493') : '#46628c';
        ctx.fillRect(c0.x + 10 + k * 6, by + 4, 3, 3);
      }
      ctx.fillStyle = accent; ctx.font = '8.5px "JetBrains Mono", monospace';
      ctx.fillText('BBU', c0.x + 10, by + ch * 0.22 - 3);

      // Battery shelf
      const batY = c0.y + ch * 0.66;
      if (placed.has('battery')) {
        for (let k = 0; k < 2; k++) {
          ctx.fillStyle = '#334264'; ctx.strokeStyle = '#8da4c8';
          ctx.fillRect(c0.x + 7 + k * ((cw - 16) / 2), batY, (cw - 18) / 2, ch * 0.22);
          ctx.fillStyle = cables.has('pwr') ? '#55b493' : '#d0a95c';
          ctx.fillRect(c0.x + 10 + k * ((cw - 16) / 2), batY + 4, (cw - 26) / 2, 3);
        }
        ctx.fillStyle = '#cfe0f5'; ctx.fillText('АКБ −48В', c0.x + 9, batY + ch * 0.22 - 3);
      } else {
        ctx.setLineDash([3, 3]); ctx.strokeStyle = '#5b7aa6';
        ctx.strokeRect(c0.x + 7, batY, cw - 14, ch * 0.22); ctx.setLineDash([]);
      }
      drawTag(ctx, c0.x + cw / 2, c1.y + 16, placed.has('battery') ? 'Климатшкаф · BBU + АКБ' : 'Климатшкаф · ждёт АКБ', '#c9dcf5');
    }

    // Active target highlight (single obvious next spot)
    const targetId = m.selectedStep;
    if (targetId && !placed.has(targetId)) {
      const st = BUILD_STEPS.find(s => s.id === targetId);
      if (st) {
        const s = st.slot;
        const a = P(s.x - 0.012, s.y - 0.012), b = P(s.x + s.w + 0.012, s.y + s.h + 0.012);
        ctx.save();
        ctx.fillStyle = 'rgba(232,237,242,.08)';
        ctx.strokeStyle = accent; ctx.lineWidth = 1.8; ctx.setLineDash([6, 4]); ctx.lineDashOffset = 0;
        ctx.beginPath(); ctx.roundRect(a.x, a.y, b.x - a.x, b.y - a.y, 5); ctx.fill(); ctx.stroke();
        ctx.restore();
        const label = `Сюда: ${st.title}`;
        const ly = Math.max(top + 10, a.y - 10);
        drawCallout(ctx, clamp((a.x + b.x) / 2, 90, w - 90), ly, label, accent);
      }
    }

    // Cable-step callout when all hardware placed
    if (placed.size >= BUILD_STEPS.length && m.nextCableIndex < CABLE_STEPS.length && !m.powerOn) {
      const cs = CABLE_STEPS[m.nextCableIndex];
      const anchor = cs.id === 'rf' ? P(0.49, 0.31) : (cs.id === 'cpri' ? P(0.51, 0.56) : (cs.id === 'bh' ? P(0.73, 0.48) : P(0.42, 0.80)));
      ctx.save(); ctx.setLineDash([3, 3]); ctx.strokeStyle = accent; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(anchor.x, anchor.y, 9, 0, Math.PI * 2); ctx.stroke(); ctx.restore();
      drawCallout(ctx, clamp(anchor.x + 60, 110, w - 110), anchor.y - 16, `Клик: ${cs.short}`, accent);
    }

    if (m.powerOn) {
      const onCol = '#55b493';
      drawCallout(ctx, w * 0.5, top + 12, `✓ ON AIR · КСВ 1,18 · сектор вещает`, onCol);
    }

    if (state.showNest) {
      const n = P(0.572, 0.19);
      ctx.strokeStyle = '#c79a62'; ctx.lineWidth = 1.5;
      for (let k = 0; k < 5; k++) { ctx.beginPath(); ctx.arc(n.x, n.y + k * 1.3, 5 - k * 0.5, 0.1, Math.PI - 0.1); ctx.stroke(); }
      drawTag(ctx, n.x + 26, n.y + 2, 'Гнездо → КСВ ↑', '#d0a95c');
    }
  }
}

// Distant cellular site: keep the dish/beam anchor and the ridge footing fixed.
export function drawRemoteCellTower(ctx, dish, base, accent){
  ctx.save();
  const height=Math.max(12,base.y-dish.y),tipY=dish.y-Math.max(34,Math.min(42,height*.22));
  const halfWidth=clamp(height*.075,7,16),topHalf=2.5;
  const at=t=>({y:lerp(base.y,tipY,t),half:lerp(halfWidth,topHalf,t)});
  ctx.strokeStyle='#8d969f';ctx.lineWidth=1.4;
  ctx.beginPath();ctx.moveTo(base.x-halfWidth,base.y);ctx.lineTo(base.x-topHalf,tipY);
  ctx.moveTo(base.x+halfWidth,base.y);ctx.lineTo(base.x+topHalf,tipY);ctx.stroke();
  const segments=clamp(Math.round(height/22),4,12);
  ctx.strokeStyle='#626d77';ctx.lineWidth=1;
  for(let i=0;i<segments;i++){
    const a=at(i/segments),b=at((i+1)/segments);
    ctx.beginPath();ctx.moveTo(base.x-a.half,a.y);ctx.lineTo(base.x+b.half,b.y);
    ctx.moveTo(base.x+a.half,a.y);ctx.lineTo(base.x-b.half,b.y);
    ctx.moveTo(base.x-a.half,a.y);ctx.lineTo(base.x+a.half,a.y);ctx.stroke();
  }
  // Crossarm and three slim panel radomes distinguish this from a relay pole.
  const panelY=tipY+5,panelH=clamp(height*.10,10,20),span=halfWidth+5;
  ctx.strokeStyle='#b0bac4';ctx.lineWidth=1.4;
  ctx.beginPath();ctx.moveTo(base.x-span,panelY+panelH*.65);ctx.lineTo(base.x+span,panelY+panelH*.65);ctx.stroke();
  for(const offset of [-span,0,span]){
    const x=base.x+offset,y=panelY+(offset===0?-3:0);
    ctx.fillStyle='#b9c4cd';ctx.strokeStyle='#6f7d89';
    ctx.beginPath();ctx.roundRect(x-2.5,y,5,panelH,1.5);ctx.fill();ctx.stroke();
  }
  // Side bracket retains the original dish location for the radio link.
  ctx.strokeStyle='#939da6';ctx.beginPath();ctx.moveTo(base.x-5,dish.y+4);ctx.lineTo(dish.x,dish.y);ctx.stroke();
  drawDish(ctx,dish.x,dish.y,-1,accent);
  // Separate concrete feet meet the same visible hill surface.
  ctx.strokeStyle='#a1a9b1';ctx.lineWidth=3;
  for(const sign of [-1,1]){
    const x=base.x+sign*halfWidth;
    ctx.beginPath();ctx.moveTo(x-3,base.y);ctx.lineTo(x+3,base.y);ctx.stroke();
  }
  ctx.restore();
}

function drawDish(ctx, x, y, dir, col) {
  ctx.save();
  ctx.strokeStyle = '#949ba4'; ctx.lineWidth = 1.4;
  ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - dir * 8, y + 4); ctx.stroke();
  ctx.fillStyle = col; ctx.strokeStyle = '#d7dbe0';
  ctx.beginPath(); ctx.ellipse(x, y, 4.5, 10, dir * -0.25, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  ctx.restore();
}

function drawCable(ctx, pts, col, tSec, pulses) {
  ctx.save();
  ctx.strokeStyle = 'rgba(3,8,16,.75)'; ctx.lineWidth = 3.6;
  ctx.beginPath(); pts.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)); ctx.stroke();
  ctx.strokeStyle = col; ctx.lineWidth = 1.8;
  ctx.beginPath(); pts.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)); ctx.stroke();
  // Static trace: no travelling light dots along cables.
  ctx.restore();
}

function samplePolyline(pts, t) {
  const lens = []; let total = 0;
  for (let i = 0; i < pts.length - 1; i++) { const l = Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]); lens.push(l); total += l; }
  let d = t * total;
  for (let i = 0; i < lens.length; i++) {
    if (d <= lens[i] || i === lens.length - 1) {
      const k = lens[i] ? clamp(d / lens[i], 0, 1) : 0;
      return { x: lerp(pts[i][0], pts[i + 1][0], k), y: lerp(pts[i][1], pts[i + 1][1], k) };
    }
    d -= lens[i];
  }
  return { x: pts[0][0], y: pts[0][1] };
}

function drawTag(ctx, x, y, text, col) {
  ctx.save();
  ctx.font = '9.5px Inter, "Segoe UI", sans-serif';
  ctx.fillStyle = col || '#dde1e6';
  ctx.textAlign = 'center';
  ctx.shadowColor = 'rgba(0,0,0,.8)'; ctx.shadowBlur = 3;
  ctx.fillText(text, x, y);
  ctx.restore();
}

function drawCallout(ctx, x, y, text, col) {
  ctx.save();
  ctx.font = '600 10.5px Inter, "Segoe UI", sans-serif';
  const w = ctx.measureText(text).width + 16;
  ctx.fillStyle = 'rgba(8,15,30,.94)'; ctx.strokeStyle = col; ctx.lineWidth = 1.2;
  ctx.beginPath(); ctx.roundRect(x - w / 2, y - 10, w, 19, 4); ctx.fill(); ctx.stroke();
  ctx.fillStyle = col; ctx.textAlign = 'center'; ctx.fillText(text, x, y + 3);
  ctx.restore();
}

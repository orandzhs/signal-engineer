import {canShareBroadcastSite,siteFormatAllowed,normalizeRds} from './broadcast-site.js';
import {TV_AUDIO_SYSTEMS,tvAudioSystem} from './tv-audio.js';
// SPDX-License-Identifier: AGPL-3.0-or-later
import {BROADCAST_FORMATS,broadcastFormat,tvBandsFor,selectedTvBand,tvBandFor,broadcastPowerLimitKw,broadcastFrequencyAllowed} from './broadcast.js';
import {toast} from './ui.js';
import {formatFor} from './data.js';
import {escapeHtml as esc,wrap360} from './utils.js';
export function beginBroadcastPlacement(game,formatId){
 const st=game.state;if(!broadcastFormat(formatId))return false;
 const fmt=broadcastFormat(formatId);if(fmt.service==='tv')st.broadcastTvBand=selectedTvBand(fmt,st.broadcastTvBand).id;
 st.nextFormatId=formatId;st.selectedBsId=null;st.mapBand='all';st.allowPlace=true;
 game.setMapTool('place');return true;
}
export function broadcastFormatCards(selected){
 return `<div class="broadcast-format-picker" aria-label="Стандарт передатчика">${[['tv','Телевидение'],['radio','Радио']].map(([service,label])=>`<details class="broadcast-category" open><summary>${label}</summary>${[false,true].map(digital=>`<section class="broadcast-format-group"><h4>${digital?'Цифра':'Аналог'}</h4><div class="broadcast-format-grid">${BROADCAST_FORMATS.filter(b=>b.service===service&&b.digital===digital).map(b=>`<button type="button" class="broadcast-format-card ${selected===b.id?'active':''}" data-broadcast-format="${b.id}" aria-pressed="${selected===b.id}"><b>${esc(b.label)}</b><small>${service==='tv'?'ТВ':'Радио'} · ${digital?'цифровое':'аналоговое'}</small></button>`).join('')}</div></section>`).join('')}</details>`).join('')}</div>`;
}
export function renderBroadcastTools(game,title,body) {
 const st=game.state,s=st.stations.find(s=>s.id===st.selectedBsId);
 const base=broadcastFormat(s?.formatId||st.nextFormatId);
 if(base?.service==='tv'){
  // Old drafts/saves must not leave a hidden, selected low-VHF frequency.
  st.broadcastTvBand=selectedTvBand(base,s?tvBandFor(s.freqMHz)?.id:st.broadcastTvBand).id;
  if(s&&!broadcastFrequencyAllowed(base,s.freqMHz))s.freqMHz=selectedTvBand(base,st.broadcastTvBand).frequency;
 }
 const f=formatFor(s||{formatId:st.nextFormatId}),r=st.cityMeasurement;
 const powerLimit=broadcastPowerLimitKw(st,f);
 body.classList.add('broadcast-tools');
 title.textContent='РАДИОВЕЩАНИЕ И ТЕЛЕВИДЕНИЕ';
 body.innerHTML=`<div class="info-box">Свободное проектирование. Выберите стандарт и поставьте передатчик на суше. «Замер» показывает качество приёма. Частоты примерные, не разрешение на вещание.</div>
 ${broadcastFormatCards(f.id)}
 ${f.service==='tv'?`<label class="field-label">Диапазон ТВ<select data-broadcast-tv-band>${tvBandsFor(f).map(b=>`<option value="${b.id}" ${(s?tvBandFor(s.freqMHz)?.id:st.broadcastTvBand||'uhf')===b.id?'selected':''}>${b.label}</option>`).join('')}</select></label><small class="dim">Метровые и дециметровые окна — учебные; наличие стандарта не означает разрешение вещания в стране.</small>`:''}
 ${s?`<h3>${esc(s.name)}</h3><label class="field-label">Частота, МГц (${f.min}–${f.max})<input type="number" data-broadcast-frequency min="${f.min}" max="${f.max}" step="${f.freqMHz<3?.001:.01}" value="${s.freqMHz}"></label>
 ${f.service==='tv'&&!f.digital?`<label class="field-label">Звуковая система ТВ<select data-broadcast-audio>${TV_AUDIO_SYSTEMS.map(a=>`<option value="${a.id}" ${tvAudioSystem(s).id===a.id?'selected':''}>${a.label} · ${a.mode} · ${a.offset>0?'+':''}${a.offset} МГц</option>`).join('')}</select></label><small class="dim">Отдельная звуковая несущая: тест 400–1000 Гц, не стереопилот. Звук ТВ: FM, для L/L′ — AM. Кнопка ниже настроит SDR-прослушку.</small><button class="btn btn-small" data-broadcast-sound>SDR: звуковая несущая</button>`:''}
 ${f.id==='bc-fm'?`<h3>RDS · учебные данные</h3><label><input type="checkbox" data-broadcast-rds ${s.rds?.enabled?'checked':''}> Включить RDS</label><label class="field-label">PS · до 8 символов<input data-broadcast-ps maxlength="8" value="${esc(s.rds?.ps||'FM RADIO')}"></label><label class="field-label">RadioText · до 64 символов<input data-broadcast-rt maxlength="64" value="${esc(s.rds?.text||'')}"></label><label class="field-label">PI · 4 HEX<input data-broadcast-pi maxlength="4" value="${esc(s.rds?.pi||'1234')}"></label><label class="field-label">PTY · 0–31<input type="number" data-broadcast-pty min="0" max="31" step="1" value="${s.rds?.pty||0}"></label><small class="dim">Имитация отображения данных, не RF-кодер RDS 57 кГц.</small>`:''}
 <h3>Общая площадка</h3><p class="dim">${s.siteHostId?`На площадке ${esc(st.stations.find(t=>t.id===s.siteHostId)?.name||s.siteHostId)}; координаты и высота задаются основным передатчиком.`:'Основной передатчик площадки.'} FM/DAB/ТВ можно добавлять на FM/DAB/ТВ и КВ/СВ; обратное размещение КВ/СВ запрещено. ДВ — отдельно.</p>
 ${!s.siteHostId&&BROADCAST_FORMATS.some(b=>canShareBroadcastSite(s.formatId,b.id))?`<label class="field-label">Добавить передатчик на эту площадку<select data-broadcast-guest>${BROADCAST_FORMATS.filter(b=>canShareBroadcastSite(s.formatId,b.id)).map(b=>`<option value="${b.id}">${b.label}</option>`).join('')}</select></label><button class="btn" data-broadcast-attach>+ На эту площадку</button>`:''}
 ${/^bc-sw-/.test(f.id)?`<label class="field-label">КВ: угол максимального излучения, °<input data-broadcast-elevation type="number" min="3" max="89" step="1" value="${s.hfElevationDeg||35}"></label><small class="dim">Отдельно от наклона наземной антенны: высокие углы — ближний NVIS-приём, низкие — дальние скачки. День/ночь определяются игровыми часами.</small>`:''}
 <label class="field-label">Мощность, кВт (0,1–${powerLimit})<input type="number" data-broadcast-power min="0.1" max="${powerLimit}" step="0.1" value="${(10**((s.powerDbm-30)/10)/1000).toFixed(1)}"></label>
 <label class="field-label">Высота вышки, м (10–600)<input type="number" data-broadcast-height min="10" max="600" value="${s.mastH}"></label>
 <label class="field-label">Диаграмма антенны<select data-broadcast-pattern><option value="omni" ${s.antennaPattern!=='directional'?'selected':''}>Круговая</option><option value="directional" ${s.antennaPattern==='directional'?'selected':''}>Направленная · один лепесток</option></select></label>
 <label class="field-label">Азимут, ° от севера (0–360)<input type="number" data-broadcast-azimuth min="0" max="360" step="1" value="${s.azimuth||0}"></label>
 <label class="field-label">Наклон, ° (−15…+20; плюс — вниз)<input type="number" data-broadcast-tilt min="-15" max="20" step="0.5" value="${s.tilt??0}"></label>
 <small class="dim">Азимут действует у направленной антенны; на карте её можно повернуть за маркер A. Наклон действует в обоих режимах. Для ДВ/СВ/КВ диаграмма — условное учебное приближение.</small>
 <div class="seg-row"><button class="btn" data-broadcast-apply>Применить</button><button class="btn" data-broadcast-tune>SDR: к передатчику</button><button class="btn" data-broadcast-delete>Удалить</button></div>`:'<p>Режим размещения: нажмите на сушу.</p>'}
 <button class="btn btn-accent btn-block" data-broadcast-new>+ Разместить ${esc(f.label)} на карте</button>
 ${r?.broadcast?`<div class="info-box"><b>${esc(r.broadcast.name)} · ${r.broadcast.score}%</b><p>${r.rsrp.toFixed(1)} dBm · SINR ${r.sinr.toFixed(1)} дБ</p>${r.broadcast.description}</div>`:''}
 ${r?.link?.ionosphere?`<div class="info-box"><b>КВ · ${r.link.ionosphere.state.night?'Ночь':'День'}</b><p>Путь: ${r.link.ionosphere.dominant==='ground'?'земная волна':r.link.ionosphere.layer+' · скачков '+r.link.ionosphere.hops}. Земная: ${r.link.ionosphere.groundDbm.toFixed(1)} dBm · ионосферная: ${Number.isFinite(r.link.ionosphere.skyDbm)?r.link.ionosphere.skyDbm.toFixed(1)+' dBm':'нет возврата'}.</p><p>${r.link.ionosphere.firstHopKm===null?'Частота выше MUF всех моделируемых лучей':`Начало геометрической зоны возврата: ~${Math.round(r.link.ionosphere.firstHopKm)} км`}. ${r.link.ionosphere.deadZone?'Слабые оба пути: возможная зона молчания.':''}</p><small>Виртуальные E/F-слои, поглощение D, до 3 скачков. Не прогноз ионосферы. Дальние скачки могут лежать за пределами региональной карты.</small></div>`:''}
 <h3>Передатчики · ${st.stations.length}/${st.maxStations}</h3>${st.stations.map(t=>`<button class="btn btn-small" data-broadcast-select="${t.id}">${esc(t.name)} · ${formatFor(t).label} · ${t.freqMHz} МГц</button>`).join('')}
 <div class="cat-note">ДВ/СВ: условная земная волна; ночью СВ получает дополнительный запас. КВ: земная волна, E/F-возврат и зона молчания, поглощение D днём. FM/ТВ: рельеф, радиовидимость, погода и переотражения. Дальняя зона по всей доступной карте рассчитывается приближённо: 2 км внутри края, 4 км за его пределами, без глобальных КВ-трасс и точного расчёта почвы/ионосферы. Аналоговые PAL/NTSC/SECAM здесь задают профиль ТВ, а не кодируют изображение.</div>`;
 const el=k=>body.querySelector(`[data-broadcast-${k}]`);
 body.querySelectorAll('[data-broadcast-format]').forEach(button=>button.onclick=()=>{const f=broadcastFormat(button.dataset.broadcastFormat);if(s&&!siteFormatAllowed(st.stations,s,f.id)){return toast('Этот стандарт несовместим с общей площадкой','warn');}st.nextFormatId=f.id;if(f.service==='tv')st.broadcastTvBand=selectedTvBand(f,st.broadcastTvBand).id;if(!s)beginBroadcastPlacement(game,f.id);if(s){s.formatId=f.id;s.freqMHz=f.service==='tv'?selectedTvBand(f,st.broadcastTvBand).frequency:f.freqMHz;}game.recompute();game._tuneBroadcast(s);game.say(`${formatFor(s||{formatId:st.nextFormatId}).label}: параметры передатчика обновлены. Выберите точку замера для оценки приёма.`);});
 if(el('tv-band'))el('tv-band').onchange=e=>{const band=selectedTvBand(f,e.target.value);st.broadcastTvBand=band.id;if(s)s.freqMHz=band.frequency;game.recompute();game._tuneBroadcast(s);game.say(`${formatFor(s||{formatId:st.nextFormatId}).label}: параметры передатчика обновлены. Выберите точку замера для оценки приёма.`);};
 if(s){el('apply').onclick=()=>{const freq=Number(el('frequency').value),kw=Number(el('power').value),height=Number(el('height').value),azimuth=Number(el('azimuth').value),tilt=Number(el('tilt').value);if(!broadcastFrequencyAllowed(f,freq)||freq<f.min||freq>f.max||!Number.isFinite(kw)||kw<.1||kw>broadcastPowerLimitKw(st,f,freq)||!Number.isFinite(height)||height<10||height>600||!Number.isFinite(azimuth)||azimuth<0||azimuth>360||!Number.isFinite(tilt)||tilt< -15||tilt>20)return toast('Проверьте частоту, мощность, высоту и углы: значения вне диапазона','warn'); if(el('elevation')){const e=Number(el('elevation').value);if(!Number.isFinite(e)||e<3||e>89)return toast('Угол КВ: 3–89°','warn');s.hfElevationDeg=e;}if(el('rds')){try{s.rds=normalizeRds({enabled:el('rds').checked,ps:el('ps').value,text:el('rt').value,pi:el('pi').value,pty:el('pty').value});}catch(error){return toast(error.message,'warn');}}if(el('audio'))s.tvAudioSystem=el('audio').value;s.freqMHz=freq;s.powerDbm=60+10*Math.log10(kw);s.mastH=height;s.azimuth=wrap360(azimuth);s.tilt=tilt;s.antennaPattern=el('pattern').value;game.recompute();game._tuneBroadcast(s);game.say(`${formatFor(s||{formatId:st.nextFormatId}).label}: параметры передатчика обновлены. Выберите точку замера для оценки приёма.`);};
 if(el('sound'))el('sound').onclick=()=>{s.tvAudioSystem=el('audio').value;const a=tvAudioSystem(s);game.spectrum.resetView(s.freqMHz+a.offset,.5,s.freqMHz+a.offset);game.spectrum.setBandwidth(a.mode==='AM'?.012:.15);const detector=a.mode==='AM'?'AM':'NFM';game.audio.demodulation=detector;document.getElementById('sdr-demodulation').value=detector;game.setStage('sdr');};
 if(el('attach'))el('attach').onclick=()=>{
 if(st.stations.length>=st.maxStations)return toast('Достигнут лимит передатчиков','warn');
 const id=el('guest').value;if(!canShareBroadcastSite(s.formatId,id))return;
 const fmt=broadcastFormat(id),guest=game.makeStation(s.x,s.y,{formatId:id,mastH:s.mastH});
 Object.assign(guest,{siteHostId:s.id,name:`Передатчик ${st.stations.length+1}`,freqMHz:fmt.freqMHz,powerDbm:60,mastH:s.mastH,tilt:0,antennaPattern:'omni'});
 // Pick a free illustrative frequency on this site when adding the same format.
 const step=fmt.bwMHz*1.25;
 const sameSite=st.stations.filter(t=>t.id===s.id||t.siteHostId===s.id);
 while(sameSite.some(t=>Math.abs((t.freqMHz||0)-guest.freqMHz)<fmt.bwMHz)&&guest.freqMHz+step<=fmt.max)guest.freqMHz+=step;
 if(!broadcastFrequencyAllowed(fmt,guest.freqMHz)||sameSite.some(t=>Math.abs((t.freqMHz||0)-guest.freqMHz)<fmt.bwMHz))return toast('Нет свободной частоты: настройте существующие передатчики','warn');
 st.stations.push(guest);st.selectedBsId=guest.id;game.recompute();game._tuneBroadcast(guest);
 };
 el('tune').onclick=()=>{game._tuneBroadcast(s);game.setStage('sdr');};
 el('delete').onclick=()=>{if(st.stations.some(t=>t.siteHostId===s.id))return toast('Сначала удалите дополнительные передатчики площадки','warn');st.stations=st.stations.filter(t=>t!==s);st.selectedBsId=null;game.recompute();};}
 el('new').onclick=()=>{beginBroadcastPlacement(game,f.id);game.renderTools();};
 body.querySelectorAll('[data-broadcast-select]').forEach(b=>b.onclick=()=>{st.selectedBsId=b.dataset.broadcastSelect;game.renderTools();});
}

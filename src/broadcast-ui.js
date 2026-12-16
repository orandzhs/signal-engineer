// SPDX-License-Identifier: AGPL-3.0-or-later
import {BROADCAST_FORMATS,broadcastFormat,TV_BANDS,tvBandFor,broadcastFrequencyAllowed} from './broadcast.js';
import {toast} from './ui.js';
import {formatFor} from './data.js';
import {escapeHtml as esc,wrap360} from './utils.js';
export function renderBroadcastTools(game,title,body) {
 const st=game.state,s=st.stations.find(s=>s.id===st.selectedBsId),f=formatFor(s||{formatId:st.nextFormatId}),r=st.cityMeasurement;
 title.textContent='РАДИОВЕЩАНИЕ И ТЕЛЕВИДЕНИЕ';
 body.innerHTML=`<div class="info-box">Свободное проектирование. Выберите стандарт и поставьте передатчик на суше. «Замер» показывает качество приёма. Частоты примерные, не разрешение на вещание.</div>
 <label class="field-label">Стандарт<select data-broadcast-format>${BROADCAST_FORMATS.map(b=>`<option value="${b.id}" ${f.id===b.id?'selected':''}>${b.label} · ${b.digital?'цифра':'аналог'}</option>`).join('')}</select></label>
 ${f.service==='tv'?`<label class="field-label">Диапазон ТВ<select data-broadcast-tv-band>${TV_BANDS.map(b=>`<option value="${b.id}" ${(s?tvBandFor(s.freqMHz)?.id:st.broadcastTvBand||'uhf')===b.id?'selected':''}>${b.label}</option>`).join('')}</select></label><small class="dim">Метровые и дециметровые окна — учебные; наличие стандарта не означает разрешение вещания в стране.</small>`:''}
 ${s?`<h3>${esc(s.name)}</h3><label class="field-label">Частота, МГц (${f.min}–${f.max})<input type="number" data-broadcast-frequency min="${f.min}" max="${f.max}" step="${f.freqMHz<3?.001:.01}" value="${s.freqMHz}"></label>
 <label class="field-label">Мощность, кВт (0,1–100)<input type="number" data-broadcast-power min="0.1" max="100" step="0.1" value="${(10**((s.powerDbm-30)/10)/1000).toFixed(1)}"></label>
 <label class="field-label">Высота вышки, м (10–600)<input type="number" data-broadcast-height min="10" max="600" value="${s.mastH}"></label>
 <label class="field-label">Диаграмма антенны<select data-broadcast-pattern><option value="omni" ${s.antennaPattern!=='directional'?'selected':''}>Круговая</option><option value="directional" ${s.antennaPattern==='directional'?'selected':''}>Направленная · один лепесток</option></select></label>
 <label class="field-label">Азимут, ° от севера (0–360)<input type="number" data-broadcast-azimuth min="0" max="360" step="1" value="${s.azimuth||0}"></label>
 <label class="field-label">Наклон, ° (−15…+20; плюс — вниз)<input type="number" data-broadcast-tilt min="-15" max="20" step="0.5" value="${s.tilt??0}"></label>
 <small class="dim">Азимут действует у направленной антенны; на карте её можно повернуть за маркер A. Наклон действует в обоих режимах. Для ДВ/СВ/КВ диаграмма — условное учебное приближение.</small>
 <div class="seg-row"><button class="btn" data-broadcast-apply>Применить</button><button class="btn" data-broadcast-tune>SDR: к передатчику</button><button class="btn" data-broadcast-new>+ Новый</button><button class="btn" data-broadcast-delete>Удалить</button></div>`:'<p>Режим размещения: нажмите на сушу.</p>'}
 ${r?.broadcast?`<div class="info-box"><b>${esc(r.broadcast.name)} · ${r.broadcast.score}%</b><p>${r.rsrp.toFixed(1)} dBm · SINR ${r.sinr.toFixed(1)} дБ</p>${r.broadcast.description}</div>`:''}
 <h3>Передатчики · ${st.stations.length}/${st.maxStations}</h3>${st.stations.map(t=>`<button class="btn btn-small" data-broadcast-select="${t.id}">${esc(t.name)} · ${formatFor(t).label} · ${t.freqMHz} МГц</button>`).join('')}
 <div class="cat-note">ДВ/СВ: условная земная волна; ночью СВ получает дополнительный запас. КВ: условный суточный ионосферный вклад. FM/ТВ: рельеф, радиовидимость, погода и переотражения. Дальняя зона по всей доступной карте рассчитывается приближённо с шагом 2 км, без глобальных КВ-трасс и точного расчёта почвы/ионосферы. Аналоговые PAL/NTSC/SECAM здесь задают профиль ТВ, а не кодируют изображение.</div>`;
 const el=k=>body.querySelector(`[data-broadcast-${k}]`);
 el('format').onchange=e=>{const f=broadcastFormat(e.target.value);st.nextFormatId=f.id;if(s){s.formatId=f.id;s.freqMHz=f.service==='tv'?(TV_BANDS.find(b=>b.id===st.broadcastTvBand)||TV_BANDS[2]).frequency:f.freqMHz;}game.recompute();game._tuneBroadcast(s);game.say(`${formatFor(s||{formatId:st.nextFormatId}).label}: параметры передатчика обновлены. Выберите точку замера для оценки приёма.`);};
 if(el('tv-band'))el('tv-band').onchange=e=>{st.broadcastTvBand=e.target.value;if(s)s.freqMHz=TV_BANDS.find(b=>b.id===e.target.value).frequency;game.recompute();game._tuneBroadcast(s);game.say(`${formatFor(s||{formatId:st.nextFormatId}).label}: параметры передатчика обновлены. Выберите точку замера для оценки приёма.`);};
 if(s){el('apply').onclick=()=>{const freq=Number(el('frequency').value),kw=Number(el('power').value),height=Number(el('height').value),azimuth=Number(el('azimuth').value),tilt=Number(el('tilt').value);if(!broadcastFrequencyAllowed(f,freq)||freq<f.min||freq>f.max||!Number.isFinite(kw)||kw<.1||kw>100||!Number.isFinite(height)||height<10||height>600||!Number.isFinite(azimuth)||azimuth<0||azimuth>360||!Number.isFinite(tilt)||tilt< -15||tilt>20)return toast('Проверьте частоту, мощность, высоту и углы: значения вне диапазона','warn'); s.freqMHz=freq;s.powerDbm=60+10*Math.log10(kw);s.mastH=height;s.azimuth=wrap360(azimuth);s.tilt=tilt;s.antennaPattern=el('pattern').value;game.recompute();game._tuneBroadcast(s);game.say(`${formatFor(s||{formatId:st.nextFormatId}).label}: параметры передатчика обновлены. Выберите точку замера для оценки приёма.`);};
 el('tune').onclick=()=>{game._tuneBroadcast(s);game.setStage('sdr');};
 el('new').onclick=()=>{st.selectedBsId=null;game.setMapTool('place');game.renderTools();};
 el('delete').onclick=()=>{st.stations=st.stations.filter(t=>t!==s);st.selectedBsId=null;game.recompute();};}
 body.querySelectorAll('[data-broadcast-select]').forEach(b=>b.onclick=()=>{st.selectedBsId=b.dataset.broadcastSelect;game.renderTools();});
}

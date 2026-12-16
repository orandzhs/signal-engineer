// SPDX-License-Identifier: AGPL-3.0-or-later
import {TERMINALS,CONNECTIONS,initInfrastructure,nodes,transportStatus,terminalStatus,terminalModel} from './infrastructure.js';
import {routeStats} from './telephone.js';
import {openModal,closeModal,toast} from './ui.js';
import {escapeHtml as esc} from './utils.js';
export function openInfrastructure(game) {
 const st=game.state;if(!st?.city)return;
 const media=st.retro||st.broadcast;
 const i=initInfrastructure(st),transport=transportStatus(st,game.terrain),all=nodes(st);
 const redraw=()=>{game.recompute();openInfrastructure(game);};
 const options=all.map(n=>`<option value="${esc(n.id)}">${esc(n.name)}</option>`).join('');
 const targets=(t)=>t.connection==='copper'?(st.telephoneRoutes||[]).map(r=>({id:r.id,name:r.id})):st.stations;
 openModal({title:'Терминалы и транспорт',wide:true,sub:'Учебные профили оборудования · подключения проверяются моделью',html:`
 ${st.retro?`<h3>Телеграфы и таксофоны</h3><div class="infra-form"><label>Модель<select data-terminal-model>${TERMINALS.map(m=>`<option value="${m.id}" ${st.retroStage<m.stage?'disabled':''}>${esc(m.name)}${st.retroStage<m.stage?` · этап ${m.stage+1}`:''}</option>`).join('')}</select></label><label>Подключение<select data-terminal-connection></select></label><label>В ряд (25 м)<input data-terminal-count type="number" value="1" min="1" max="12"></label><button class="btn" data-terminal-place>Разместить на карте</button></div>
 <p class="dim">УТЭК — после 6 этапов; ИСТ — после следующего этапа. Телеграф — медная линия. Выберите подключение, затем точку на суше. Медная линия должна проходить в пределах 150 м.</p>
 ${i.terminals.map(t=>{const status=terminalStatus(t,st,game.terrain,transport),m=terminalModel(t.model);return `<section class="save-row"><b>${esc(m?.name||t.model)} · ${status.ok?'✓ Работает':'✕ Нет связи'}</b><small>${esc(status.reason)}</small><label>Подключение <select data-terminal-edit="${t.id}">${(m?.connections||[]).map(c=>`<option value="${c}" ${t.connection===c?'selected':''}>${CONNECTIONS[c]}</option>`).join('')}</select></label><label>Узел / линия<select data-terminal-target="${t.id}"><option value="auto">Автовыбор</option>${targets(t).map(n=>`<option value="${esc(n.id)}" ${t.target===n.id?'selected':''}>${esc(n.name||n.id)}</option>`).join('')}</select></label><div><button class="btn btn-small" data-infra-focus="${t.id}">Показать</button><button class="btn btn-small" data-terminal-delete="${t.id}">Удалить</button></div></section>`;}).join('')}`:''}
 <h3>РРЛ и оптика</h3><label><input type="checkbox" data-transport-enforce ${i.enforce?'checked':''}> БС работают только при наличии пути к узлу связи</label><p class="dim">Без этой опции сохраняется прежнее условное подключение БС. РРЛ проверяет рельеф и запас; оптика соединяет узлы по нарисованной трассе. Цены и пропускная способность общей сети не рассчитываются.</p>
 <button class="btn btn-small" data-house-place>+ Абонентский дом на карте</button>
 <div class="infra-form"><label>Откуда<select data-link-from>${options}</select></label><label>Куда<select data-link-to>${options}</select></label><label>Тип<select data-link-type><option value="fiber">Оптика по точкам</option><option value="rrl">РРЛ</option></select></label>
 ${media?'<label>Сигнал РРЛ<select data-link-waveform><option value="data">Цифровые данные</option><option value="fm-radio">ЧМ-аудио · радио РРЛ</option><option value="fm-video">ЧМ-видео · РРЛ</option><option value="mmds">ЧМ-видео · MMDS (учебный канал 2,5 ГГц)</option></select></label>':''}
 <label>РРЛ, ГГц<select data-link-ghz>${media?'<option>2.5</option>':''}<option>6</option><option>11</option><option>18</option></select></label><label>Полоса, МГц<select data-link-width><option>7</option><option>14</option><option selected>28</option><option>56</option></select></label><label>Антенна, м<select data-link-dish><option>0.3</option><option selected>0.6</option><option>1.2</option></select></label><label>Мощность, dBm<input data-link-power type="number" min="5" max="30" value="20"></label><button class="btn" data-link-add>Создать соединение</button></div>
 ${st.infraDraft?`<div class="info-box">Проект оптики: ${st.infraDraft.points.length} точек. Добавляйте изгибы на карте. Конец будет привязан к выбранному узлу.<div><button class="btn" data-link-finish>Завершить</button><button class="btn" data-link-undo>Убрать точку</button><button class="btn" data-infra-cancel>Отменить</button><button class="btn" data-infra-continue>К карте</button></div></div>`:''}
 ${transport.links.map(l=>`<section class="save-row"><b>${l.type==='fiber'?'Оптика':'РРЛ'} · ${esc(l.from)} → ${esc(l.to)} · ${l.status.ok?'✓':'✕'}</b><small>${esc(l.status.reason)}${l.type==='rrl'?` · ${l.ghz} ГГц / ${l.width} МГц / ${l.dish} м · запас ${l.status.margin?.toFixed(1)||'—'} дБ ${['fm-video','fm-radio'].includes(l.waveform)?` · ${l.waveform==='fm-radio'?'ЧМ-аудио':'ЧМ-видео'} (не IP-транспорт)`:` · ~${l.status.capacity||0} Мбит/с`}`:` · ${routeStats(l.points).km.toFixed(2)} км`}</small>${l.type==='rrl'?`<button class="btn btn-small" data-link-edit="${l.id}">Настроить РРЛ</button>${media?`<button class="btn btn-small" data-link-monitor="${l.id}">SDR / прослушать ${l.service==='mmds'?'MMDS':'РРЛ'}</button>`:''}`:''}<button class="btn btn-small" data-link-delete="${l.id}">Удалить</button></section>`).join('')}
 ${st.monitoredRelayId?'<button class="btn" data-link-monitor-stop>Вернуться к абонентскому приёму</button>':''}
 <p class="dim">ЧМ-видео — звуковая имитация демодулированного видеосигнала 625/50. РРЛ/MMDS прослушивается на приёмном конце линии, не в точке замера. Учебный MMDS — отдельный канал, не полноценная многоканальная система; не все реальные MMDS использовали ЧМ-видео. ЧМ-видеолиния не даёт IP-подключения БС.</p>
 <h3>Абонентские дома</h3>${i.houses.map(h=>`<div class="save-row">${esc(h.name)} · ${transport.reached.has(h.id)?'✓ Подключён к узлу':'Нет пути к узлу'}<button class="btn btn-small" data-house-delete="${h.id}">Удалить</button></div>`).join('')}
 <button class="btn" data-infra-cancel>Отменить размещение / проект</button>`,onMount:r=>{
 const get=key=>r.querySelector(`[data-${key}]`),on=(key,fn)=>{const b=get(key);if(b)b.onclick=fn;};
 if(st.retro){const update=()=>{get('terminal-connection').innerHTML=terminalModel(get('terminal-model').value).connections.map(c=>`<option value="${c}">${CONNECTIONS[c]}</option>`).join('');};update();get('terminal-model').onchange=update;
 on('terminal-place',()=>{st.infraPlacement={kind:'terminal',model:get('terminal-model').value,connection:get('terminal-connection').value,count:Number(get('terminal-count').value)};game.setStage('map');closeModal();game.say('Нажмите на сушу: поставить ряд терминалов. Для отмены откройте «Терминалы / транспорт».');});}
 on('house-place',()=>{st.infraPlacement={kind:'house'};game.setStage('map');closeModal();game.say('Нажмите на сушу, чтобы поставить абонентский дом.');});
 get('transport-enforce').onchange=e=>{i.enforce=e.target.checked;redraw();};
 on('link-add',()=>{
  if(i.links.length>=100&&!st.infraEdit)return toast('Лимит: 100 соединений','warn');
  const from=get('link-from').value,to=get('link-to').value;if(from===to)return toast('Выберите разные узлы','warn');
  const type=get('link-type').value;
  const link={id:`transport-${Date.now()}`,from,to,type,ghz:Number(get('link-ghz').value),width:Number(get('link-width').value),dish:Number(get('link-dish').value),power:Math.max(5,Math.min(30,Number(get('link-power').value)||20))};
  const waveform=type==='rrl'?(get('link-waveform')?.value||'data'):'data';link.waveform=waveform==='mmds'?'fm-video':waveform;link.service=waveform==='mmds'?'mmds':'rrl';if(waveform==='mmds')link.ghz=2.5;
  if(type==='rrl'){const index=i.links.findIndex(l=>l.id===st.infraEdit);if(index>=0){link.id=st.infraEdit;i.links[index]=link;}else i.links.push(link);st.infraEdit=null;redraw();}else{st.infraDraft={...link,points:[all.find(n=>n.id===from)].map(({x,y})=>({x,y}))};st.infraPlacement=null;st.infraEdit=null;game.setStage('map');closeModal();game.say('Оптика: добавляйте точки на карте, затем «Терминалы / транспорт» → «Завершить».');}
 });
 on('link-finish',()=>{const d=st.infraDraft,end=all.find(n=>n.id===d.to);if(!end)return toast('Конечный узел удалён','warn');d.points.push({x:end.x,y:end.y});i.links.push(d);st.infraDraft=null;redraw();});
 on('link-undo',()=>{if(st.infraDraft.points.length>1)st.infraDraft.points.pop();openInfrastructure(game);});
 on('infra-continue',closeModal);on('infra-cancel',()=>{st.infraPlacement=null;st.infraDraft=null;redraw();});
 for(const [attr,fn] of [
 ['terminal-edit',(t,e)=>{t.connection=e.target.value;t.target='auto';}],['terminal-target',(t,e)=>t.target=e.target.value]])r.querySelectorAll(`[data-${attr}]`).forEach(b=>b.onchange=e=>{const t=i.terminals.find(t=>t.id===b.getAttribute(`data-${attr}`));fn(t,e);redraw();});
 for(const [attr,key] of [['terminal-delete','terminals'],['link-delete','links'],['house-delete','houses']])r.querySelectorAll(`[data-${attr}]`).forEach(b=>b.onclick=()=>{const id=b.getAttribute(`data-${attr}`);i[key]=i[key].filter(x=>x.id!==id);if(key==='houses')i.links=i.links.filter(l=>l.from!==id&&l.to!==id);redraw();});
 r.querySelectorAll('[data-link-edit]').forEach(b=>b.onclick=()=>{st.infraEdit=b.dataset.linkEdit;openInfrastructure(game);});
 const editing=i.links.find(l=>l.id===st.infraEdit&&l.type==='rrl');
 if(editing){if(get('link-waveform'))get('link-waveform').value=editing.service==='mmds'?'mmds':editing.waveform||'data';for(const k of ['from','to','type','ghz','width','dish','power'])get('link-'+k).value=String(editing[k]);get('link-add').textContent='Сохранить настройки РРЛ';}
 r.querySelectorAll('[data-link-monitor]').forEach(b=>b.onclick=()=>{const link=i.links.find(l=>l.id===b.dataset.linkMonitor);st.monitoredRelayId=link.id;game.spectrum.resetView(link.ghz*1000,Math.max(8,link.width*1.5),link.ghz*1000);closeModal();game.setStage('sdr');game.say('Монитор приёмного конца РРЛ/MMDS. Звук включается отдельно кнопкой прослушки.');});
 on('link-monitor-stop',()=>{st.monitoredRelayId=null;closeModal();game.renderAll();});
 r.querySelectorAll('[data-infra-focus]').forEach(b=>b.onclick=()=>{const t=i.terminals.find(t=>t.id===b.dataset.infraFocus);game.mapView.center={x:t.x,y:t.y};game.mapView.zoom=4;closeModal();});
 }});
}

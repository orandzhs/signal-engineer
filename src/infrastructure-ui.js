import {finishFiberDraft,undoFiberPoint,beginFiberRoute} from './fiber-editor.js';
import {repairWeatherDamage} from './weather-damage.js';
// SPDX-License-Identifier: AGPL-3.0-or-later
import {TERMINALS,CONNECTIONS,initInfrastructure,nodes,transportStatus,terminalStatus,terminalModel} from './infrastructure.js';
import {routeStats} from './telephone.js';
import {openModal,closeModal,toast} from './ui.js';
import {escapeHtml as esc} from './utils.js';
export function openInfrastructure(game) {
 const st=game.state;if(!st?.city)return;
 const media=st.retro||st.broadcast||st.fullSandbox;
 const i=initInfrastructure(st),transport=transportStatus(st,game.terrain),all=nodes(st);
 const redraw=()=>{game.recompute();openInfrastructure(game);};
 const options=all.map(n=>`<option value="${esc(n.id)}">${esc(n.name)}</option>`).join('');
 const targets=(t)=>t.connection==='copper'?(st.telephoneRoutes||[]).map(r=>({id:r.id,name:r.id})):st.stations;
 openModal({title:'Терминалы и транспорт',wide:true,pausesGame:false,panelClass:'infrastructure-panel',sub:'Управление сетью · симуляция продолжается',html:`
 ${(st.retro||st.fullSandbox)?`<h3>Телеграфы и таксофоны</h3><div class="infra-form"><label>Модель<select data-terminal-model>${TERMINALS.map(m=>`<option value="${m.id}" ${st.retroStage<m.stage?'disabled':''}>${esc(m.name)}${st.retroStage<m.stage?` · этап ${m.stage+1}`:''}</option>`).join('')}</select></label><label>Подключение<select data-terminal-connection></select></label><label>В ряд (25 м)<input data-terminal-count type="number" value="1" min="1" max="12"></label><button class="btn" data-terminal-place>Разместить на карте</button></div>
 <p class="dim">${st.fullSandbox?'В песочнице доступны все модели.':'УТЭК — после 6 этапов; ИСТ — после следующего этапа.'} Телеграф — медная линия. Выберите подключение, затем точку на суше. Медная линия должна проходить в пределах 150 м.</p>
 ${i.terminals.map(t=>{const status=terminalStatus(t,st,game.terrain,transport),m=terminalModel(t.model);return `<section class="save-row"><b>${esc(m?.name||t.model)} · ${status.ok?'✓ Работает':'✕ Нет связи'}</b><small>${esc(status.reason)}</small><label>Подключение <select data-terminal-edit="${t.id}">${(m?.connections||[]).map(c=>`<option value="${c}" ${t.connection===c?'selected':''}>${CONNECTIONS[c]}</option>`).join('')}</select></label><label>Узел / линия<select data-terminal-target="${t.id}"><option value="auto">Автовыбор</option>${targets(t).map(n=>`<option value="${esc(n.id)}" ${t.target===n.id?'selected':''}>${esc(n.name||n.id)}</option>`).join('')}</select></label><div><button class="btn btn-small" data-infra-focus="${t.id}">Показать</button><button class="btn btn-small" data-terminal-delete="${t.id}">Удалить</button></div></section>`;}).join('')}`:''}
 <h3>Погода, электролинии и ремонт</h3><details class="infra-help"><summary>Как возникают аварии</summary><p class="dim">Воздушные линии подвержены гололёду, тайфунам и смерчам. Подземная прокладка защищает от этого вида аварии. Обрывы сохраняются после потепления, ремонт — учебный, без стоимости и времени. АКБ/генераторы региональных БС пока не моделируются.</p><p class="dim">Май–сентябрь: в каждом 14-дневном интервале шанс опасного события 45% (тайфун или смерч). Зона ветра отмечена на карте; вероятность — игровое правило, не климатическая статистика.</p></details>
 ${all.filter(n=>st.stations.some(s=>s.id===n.id)&&!n.cellularHostId&&!n.siteHostId).map(n=>`<section class="save-row"><b data-live-power="${n.id}">${esc(n.name)} · ${st.weatherDamage?.power?.[n.id]?'⚠ '+esc(st.weatherDamage.power[n.id].reason):'Питание исправно'}</b><label>Питающая линия<select data-power-type="${n.id}"><option value="overhead" ${n.powerLineType!=='underground'?'selected':''}>Воздушная</option><option value="underground" ${n.powerLineType==='underground'?'selected':''}>Подземная</option></select></label><button class="btn btn-small" data-weather-repair="power" data-asset="${n.id}" ${st.weatherDamage?.power?.[n.id]?'':'disabled'}>Восстановить питание</button></section>`).join('')}
 <h3>Температура радиооборудования</h3><details class="infra-help"><summary>Нагрев и охлаждение</summary><p class="dim">Летом: 65% выбора солнечного нагрева на сухой день, поверхность до 30–56 °C. Термозащита отключает отдельные модули и автоматически возвращает их после охлаждения. Защита от солнца/охлаждение пока бесплатны.</p></details>
 ${st.stations.map(s=>`<section class="save-row"><b data-live-thermal="${s.id}">${esc(s.name)} · ${st.thermal?.[s.id]?.tempC?.toFixed(1)??'—'} °C ${st.thermal?.[s.id]?.tripped?'⚠ Термозащита':'· норма'}</b><label>Охлаждение<select data-cooling="${s.id}"><option value="passive" ${!s.cooling||s.cooling==='passive'?'selected':''}>Пассивное</option><option value="shade" ${s.cooling==='shade'?'selected':''}>Солнцезащитный кожух</option><option value="active" ${s.cooling==='active'?'selected':''}>Активное охлаждение</option></select></label></section>`).join('')}
 <h3>РРЛ и оптика</h3>${st.fullSandbox?`<label><input type="checkbox" data-free-transport ${i.enforce?'checked':''}> Требовать путь к узлу связи</label>`:''}<p class="dim">${st.fullSandbox?'Проверка транспорта настраивается для этой песочницы.':'Для сотовых БС подключение к узлу связи обязательно; радио и ТВ могут работать от местного источника программы.'} РРЛ проверяет рельеф и запас сигнала; оптика соединяет узлы по нарисованной трассе.</p>
 <button class="btn btn-small" data-house-place>+ Абонентский дом на карте</button>
 <p class="dim">Оптика: до 20 км по суше за одну линию. Морская часть без лимита. Учебная стоимость: $1 000/км суши, $5 000/км моря.</p>
 <div class="infra-form"><label>Откуда<select data-link-from>${options}</select></label><label>Куда<select data-link-to>${options}</select></label><label>Тип<select data-link-type><option value="fiber">Оптика по точкам</option><option value="rrl">РРЛ</option></select></label>
 ${media?'<label>Сигнал РРЛ<select data-link-waveform><option value="data">Цифровые данные</option><option value="fm-radio">ЧМ-аудио · радио РРЛ</option><option value="fm-video">ЧМ-видео · РРЛ</option><option value="mmds">ЧМ-видео · MMDS (учебный канал 2,5 ГГц)</option></select></label>':''}
 <label>Прокладка оптики<select data-link-deployment><option value="overhead">Воздушная · риск гололёда/ветра</option><option value="underground">Подземная · защита от гололёда/ветра</option></select></label>
 <label>РРЛ, ГГц<select data-link-ghz>${media?'<option>2.5</option>':''}<option>6</option><option>11</option><option>18</option></select></label><label>Полоса, МГц<select data-link-width><option>7</option><option>14</option><option selected>28</option><option>56</option></select></label><label>Антенна, м<select data-link-dish><option>0.3</option><option selected>0.6</option><option>1.2</option></select></label><label>Мощность, dBm<input data-link-power type="number" min="5" max="30" value="20"></label><button class="btn" data-link-add>Создать соединение</button></div>
 ${st.infraDraft?`<div class="info-box">Проект оптики: ${st.infraDraft.points.length} точек. Добавляйте изгибы на карте. Конец будет привязан к выбранному узлу.<div><button class="btn" data-link-finish>Завершить</button><button class="btn" data-link-undo>Убрать точку</button><button class="btn" data-infra-cancel>Отменить</button><button class="btn" data-infra-continue>К карте</button></div></div>`:''}
 ${transport.links.map(l=>`<section class="save-row"><b>${l.type==='fiber'?'Оптика':'РРЛ'} · ${esc(l.from)} → ${esc(l.to)} · ${l.status.ok?'✓':'✕'}</b><small data-live-link="${l.id}">${esc(l.status.reason)}${l.type==='rrl'?` · ${l.ghz} ГГц / ${l.width} МГц / ${l.dish} м · запас ${l.status.margin?.toFixed(1)||'—'} дБ ${['fm-video','fm-radio'].includes(l.waveform)?` · ${l.waveform==='fm-radio'?'ЧМ-аудио':'ЧМ-видео'} (не IP-транспорт)`:` · ~${l.status.capacity||0} Мбит/с`}`:` · ${routeStats(l.points).km.toFixed(2)} км · $${(l.cost||0).toLocaleString()} (море ×5)`}</small>${l.type==='rrl'?`<button class="btn btn-small" data-link-edit="${l.id}">Настроить РРЛ</button>${media?`<button class="btn btn-small" data-link-monitor="${l.id}">SDR / прослушать ${l.service==='mmds'?'MMDS':'РРЛ'}</button>`:''}`:''}<button class="btn btn-small" data-link-delete="${l.id}">Удалить</button></section>`).join('')}
 ${st.monitoredRelayId?'<button class="btn" data-link-monitor-stop>Вернуться к абонентскому приёму</button>':''}
 ${st.broadcast?`<p class="dim">ЧМ-видео — звуковая имитация демодулированного видеосигнала 625/50. РРЛ/MMDS прослушивается на приёмном конце линии, не в точке замера. Учебный MMDS — отдельный канал, не полноценная многоканальная система; не все реальные MMDS использовали ЧМ-видео. ЧМ-видеолиния не даёт IP-подключения БС.</p>`:''}
 ${i.links.filter(l=>l.type==='fiber').map(l=>`<section class="save-row">Оптика ${esc(l.id)} · ${l.deployment==='underground'?'подземная':'воздушная'}<select data-fiber-type="${l.id}"><option value="overhead" ${l.deployment!=='underground'?'selected':''}>Воздушная</option><option value="underground" ${l.deployment==='underground'?'selected':''}>Подземная</option></select><button class="btn btn-small" data-weather-repair="fiber" data-asset="${l.id}" ${st.weatherDamage?.fiber?.[l.id]?'':'disabled'}>Устранить обрыв</button></section>`).join('')}
 <h3>Абонентские дома</h3>${i.houses.map(h=>`<div class="save-row">${esc(h.name)} · ${transport.reached.has(h.id)?'✓ Подключён к узлу':'Нет пути к узлу'}<button class="btn btn-small" data-house-delete="${h.id}">Удалить</button></div>`).join('')}
 <button class="btn" data-infra-cancel>Отменить размещение / проект</button>`,onMount:r=>{
 const content=r.querySelector('.modal-body');
 const headings=[...content.querySelectorAll(':scope > h3')];
 headings.forEach(heading=>{const section=document.createElement('details');section.className='infra-section';section.open=!/Погода|Температура/.test(heading.textContent);const summary=document.createElement('summary');summary.textContent=heading.textContent;heading.before(section);section.append(summary);let node=heading.nextSibling;while(node&&!(node.nodeType===1&&node.tagName==='H3')){const next=node.nextSibling;section.append(node);node=next;}heading.remove();});
 updateInfrastructureLive(game);
 const freeTransport=r.querySelector('[data-free-transport]');if(freeTransport)freeTransport.onchange=e=>{i.enforce=e.target.checked;redraw();};
 const get=key=>r.querySelector(`[data-${key}]`),on=(key,fn)=>{const b=get(key);if(b)b.onclick=fn;};
 if(st.retro||st.fullSandbox){const update=()=>{get('terminal-connection').innerHTML=terminalModel(get('terminal-model').value).connections.map(c=>`<option value="${c}">${CONNECTIONS[c]}</option>`).join('');};update();get('terminal-model').onchange=update;
 on('terminal-place',()=>{st.infraPlacement={kind:'terminal',model:get('terminal-model').value,connection:get('terminal-connection').value,count:Number(get('terminal-count').value)};game.setStage('map');closeModal();game.say('Нажмите на сушу: поставить ряд терминалов. Для отмены откройте «Терминалы / транспорт».');});}
 on('house-place',()=>{st.infraPlacement={kind:'house'};game.setStage('map');closeModal();game.say('Нажмите на сушу, чтобы поставить абонентский дом.');});
 on('link-add',()=>{
  if(i.links.length>=100&&!st.infraEdit)return toast('Лимит: 100 соединений','warn');
  const from=get('link-from').value,to=get('link-to').value;if(from===to)return toast('Выберите разные узлы','warn');
  const type=get('link-type').value;
  const link={deployment:get('link-deployment').value,id:`transport-${Date.now()}`,from,to,type,ghz:Number(get('link-ghz').value),width:Number(get('link-width').value),dish:Number(get('link-dish').value),power:Math.max(5,Math.min(30,Number(get('link-power').value)||20))};
  const waveform=type==='rrl'?(get('link-waveform')?.value||'data'):'data';link.waveform=waveform==='mmds'?'fm-video':waveform;link.service=waveform==='mmds'?'mmds':'rrl';if(waveform==='mmds')link.ghz=2.5;
  if(type==='rrl'){const index=i.links.findIndex(l=>l.id===st.infraEdit);if(index>=0){link.id=st.infraEdit;i.links[index]=link;}else i.links.push(link);st.infraEdit=null;redraw();}else{try{beginFiberRoute(st,from,to,{deployment:link.deployment});st.infraEdit=null;game.setStage('map');closeModal();game.renderToolbar();game.say('Оптика: начало закреплено. Клики добавляют изгибы; нажмите на подсвеченный конечный узел или «Завершить оптику» сверху. Esc — отмена.');}catch(error){toast(esc(error.message),'warn');}}
 });
 on('link-finish',()=>{try{finishFiberDraft(st,game.terrain);redraw();}catch(error){toast(esc(error.message),'warn');}});
 on('link-undo',()=>{undoFiberPoint(st);openInfrastructure(game);});
 on('infra-continue',closeModal);on('infra-cancel',()=>{st.infraPlacement=null;st.infraDraft=null;redraw();});
 for(const [attr,fn] of [
 ['terminal-edit',(t,e)=>{t.connection=e.target.value;t.target='auto';}],['terminal-target',(t,e)=>t.target=e.target.value]])r.querySelectorAll(`[data-${attr}]`).forEach(b=>b.onchange=e=>{const t=i.terminals.find(t=>t.id===b.getAttribute(`data-${attr}`));fn(t,e);redraw();});
 for(const [attr,key] of [['terminal-delete','terminals'],['link-delete','links'],['house-delete','houses']])r.querySelectorAll(`[data-${attr}]`).forEach(b=>b.onclick=()=>{const id=b.getAttribute(`data-${attr}`);i[key]=i[key].filter(x=>x.id!==id);if(key==='houses')i.links=i.links.filter(l=>l.from!==id&&l.to!==id);redraw();});
 r.querySelectorAll('[data-link-edit]').forEach(b=>b.onclick=()=>{st.infraEdit=b.dataset.linkEdit;openInfrastructure(game);});
 r.querySelectorAll('[data-cooling]').forEach(b=>b.onchange=()=>{st.stations.find(s=>s.id===b.dataset.cooling).cooling=b.value;redraw();});
 r.querySelectorAll('[data-weather-repair]').forEach(b=>b.onclick=()=>{repairWeatherDamage(st,b.dataset.weatherRepair,b.dataset.asset);redraw();});
 r.querySelectorAll('[data-power-type]').forEach(b=>b.onchange=()=>{const s=st.stations.find(s=>s.id===b.dataset.powerType);s.powerLineType=b.value;redraw();});
 r.querySelectorAll('[data-fiber-type]').forEach(b=>b.onchange=()=>{const l=i.links.find(l=>l.id===b.dataset.fiberType);l.deployment=b.value;redraw();});
 const editing=i.links.find(l=>l.id===st.infraEdit&&l.type==='rrl');
 if(editing){if(get('link-waveform'))get('link-waveform').value=editing.service==='mmds'?'mmds':editing.waveform||'data';for(const k of ['from','to','type','ghz','width','dish','power'])get('link-'+k).value=String(editing[k]);get('link-add').textContent='Сохранить настройки РРЛ';}
 r.querySelectorAll('[data-link-monitor]').forEach(b=>b.onclick=()=>{const link=i.links.find(l=>l.id===b.dataset.linkMonitor);st.monitoredRelayId=link.id;game.spectrum.resetView(link.ghz*1000,Math.max(8,link.width*1.5),link.ghz*1000);closeModal();game.setStage('sdr');game.say('Монитор приёмного конца РРЛ/MMDS. Звук включается отдельно кнопкой прослушки.');});
 on('link-monitor-stop',()=>{st.monitoredRelayId=null;closeModal();game.renderAll();});
 r.querySelectorAll('[data-infra-focus]').forEach(b=>b.onclick=()=>{const t=i.terminals.find(t=>t.id===b.dataset.infraFocus);game.mapView.center={x:t.x,y:t.y};game.mapView.zoom=4;closeModal();});
 }});
}

// Patch live readouts only: never replace forms or discard unfinished edits.
export function updateInfrastructureLive(game){
 const panel=document.querySelector('.infrastructure-panel');if(!panel)return;
 const now=performance.now();if(panel._liveUpdatedAt!=null&&now-panel._liveUpdatedAt<750)return;panel._liveUpdatedAt=now;
 const st=game.state;if(!st)return;
 const subtitle=panel.querySelector('.modal-sub');if(subtitle)subtitle.textContent=st.clock?.paused?'Управление сетью · ручная пауза включена':'Управление сетью · симуляция продолжается';
 const status=transportStatus(st,game.terrain);
 panel.querySelectorAll('[data-live-link]').forEach(el=>{const link=status.links.find(l=>l.id===el.dataset.liveLink);if(link)el.textContent=link.status.reason+(link.type==='rrl'?` · ${link.ghz} ГГц / ${link.width} МГц`: ` · ${routeStats(link.points).km.toFixed(2)} км`);});
 panel.querySelectorAll('[data-live-thermal]').forEach(el=>{const s=st.stations.find(s=>s.id===el.dataset.liveThermal);if(!s)return;const unit=st.thermal?.[s.id];el.textContent=`${s.name} · ${unit?.tempC?.toFixed(1)??'—'} °C · ${unit?.tripped?'Термозащита':'норма'}`;});
 panel.querySelectorAll('[data-live-power]').forEach(el=>{const s=st.stations.find(s=>s.id===el.dataset.livePower);if(!s)return;el.textContent=`${s.name} · ${st.weatherDamage?.power?.[s.id]?.reason||'Питание исправно'}`;});
 panel.querySelectorAll('[data-weather-repair]').forEach(b=>{b.disabled=!st.weatherDamage?.[b.dataset.weatherRepair]?.[b.dataset.asset];});
}

// SPDX-License-Identifier: AGPL-3.0-or-later
import {TEMPLATE_PARTS,TEMPLATE_CABLES,TEMPLATE_OPTIONS,templateDraft,templateComplete,addTemplatePart,addTemplateCable,approveStationTemplate} from './station-template.js';
import {openModal,closeModal,toast} from './ui.js';
import {escapeHtml as esc} from './utils.js';
const positions=[[20,20],[240,20],[460,20],[460,190],[20,190],[240,190]];
const paths={rf:'M420 55H460',cpri:'M550 90V190',bh:'M420 225H460',pwr:'M110 260V290H550V260'};
function schematic(draft){
 return `<svg class="station-template-diagram" viewBox="0 0 660 320" role="group" aria-label="Монтажная схема БС без привязки к местности">
 <path d="M200 55H240" class="template-bracket"/>
 ${TEMPLATE_CABLES.map(c=>`<path d="${paths[c.id]}" class="template-wire ${draft.cables.includes(c.id)?'connected':''}"/>`).join('')}
 ${TEMPLATE_PARTS.map((p,i)=>{const [x,y]=positions[i],done=draft.parts.includes(p.id);return `<g transform="translate(${x} ${y})" role="button" tabindex="0" aria-label="${done?'Установлено: ': 'Установить: '}${p.label}" aria-pressed="${done}" data-template-part="${p.id}" class="template-node ${done?'assembled':''}"><rect width="180" height="70" rx="6"/><text x="90" y="29">${esc(p.label)}</text><text x="90" y="51" class="template-node-status">${done?'✓ Установлено':'+ Установить'}</text></g>`;}).join('')}
 </svg>`;
}
export function openStationWorkshop(game){
 const st=game.state;
 st.stationTemplateDraft=templateDraft(st.stationTemplateDraft||st.stationTemplate);
 const render=()=>{
  const draft=st.stationTemplateDraft,allParts=TEMPLATE_PARTS.every(p=>draft.parts.includes(p.id));
  const next=TEMPLATE_CABLES.find(c=>!draft.cables.includes(c.id));
  const select=(key,labels)=>`<select data-template-choice="${key}">${TEMPLATE_OPTIONS[key].map((value,i)=>`<option value="${value}" ${draft.equipment[key]===value?'selected':''}>${labels[i]}</option>`).join('')}</select>`;
  const oldScroll=document.querySelector('.station-workshop .modal-body')?.scrollTop||0;
  openModal({title:'Мастерская · шаблон базовой станции',sub:'Один раз соберите комплект, затем используйте его для новых сотовых БС',wide:true,panelClass:'station-workshop',html:`
   <p class="dim">Это монтажная схема, не площадка на карте: здесь нет земли, координат и привязки к рельефу. Диапазон и стандарт выбираются в основной панели игры. Узлы показаны функционально; в ретро это радиоблоки своего поколения, а не обязательно современные RRH.</p>
   <div class="template-equipment">
    <label>Опора${select('mastH',['Мачта 30 м','Мачта 40 м'])}</label>
    <label>Радиоблоки${select('powerDbm',['Радиоблок 20 Вт · 43 дБм','Радиоблок 40 Вт · 46 дБм','Радиоблок 80 Вт · 49 дБм'])}</label>
    <label>Антенны · наклон${select('tilt',['2° · вдаль','5° · баланс','8° · ближняя зона'])}</label>
    <label>Климатический шкаф${select('cooling',['Пассивное охлаждение','Солнцезащитный кожух','Активное охлаждение'])}</label>
   </div>
   <h3>1 · Установите узлы (${draft.parts.length}/${TEMPLATE_PARTS.length})</h3>
   <p class="dim">Нажимайте на блоки схемы. Высота, мощность, наклон и охлаждение будут перенесены на новые станции.</p>
   <div class="template-diagram-scroll">${schematic(draft)}</div>
   <h3>2 · Соедините цепочку (${draft.cables.length}/${TEMPLATE_CABLES.length})</h3>
   <div class="template-connections">${TEMPLATE_CABLES.map(c=>`<button type="button" class="btn ${draft.cables.includes(c.id)?'done':''}" data-template-cable="${c.id}" ${!allParts||draft.cables.includes(c.id)||next?.id!==c.id?'disabled':''}>${draft.cables.includes(c.id)?'✓':'→'} ${c.label}</button>`).join('')}</div>
   <p class="info-box">В шаблоне собирается внутренний тракт. После установки БС на карте всё равно нужен реальный путь к ядру — проложенная оптика или настроенная РРЛ. Опора не появится на карте до отдельного клика по площадке. Сборка шаблона бесплатная; каждая установленная станция оплачивается по обычным правилам.</p>
  `,actions:[{label:'Вернуться без установки',onClick:()=>closeModal()},{label:'Проверить и сохранить шаблон',kind:'btn-accent',disabled:!templateComplete(draft),onClick:()=>{
    try{
     st.stationTemplate=approveStationTemplate(draft);st.cityNextHeight=st.stationTemplate.equipment.mastH;delete st.stationTemplateDraft;
     closeModal();game._saveCityStations();game.renderAll();game.say('Шаблон БС готов. Теперь выберите площадку на карте: новые сотовые станции используют этот комплект без повторной сборки. Оптика и РРЛ подключаются отдельно.');
    }catch(error){toast(esc(error.message),'warn');}
   }}],onMount:root=>{
    root.querySelector('.modal-body').scrollTop=oldScroll;
    root.querySelectorAll('[data-template-choice]').forEach(control=>control.onchange=()=>{const key=control.dataset.templateChoice;draft.equipment[key]=key==='cooling'?control.value:Number(control.value);draft.approved=false;render();});
    root.querySelectorAll('[data-template-part]').forEach(node=>{
     const activate=()=>{addTemplatePart(draft,node.dataset.templatePart);render();};
     node.onclick=activate;node.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();activate();}};
    });
    root.querySelectorAll('[data-template-cable]').forEach(button=>button.onclick=()=>{try{addTemplateCable(draft,button.dataset.templateCable);render();}catch(error){toast(esc(error.message),'warn');}});
   }});
 };
 render();
}

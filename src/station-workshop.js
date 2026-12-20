import {MastView} from './mastview.js';
// SPDX-License-Identifier: AGPL-3.0-or-later
import {TEMPLATE_PARTS,TEMPLATE_CABLES,TEMPLATE_OPTIONS,templateDraft,templateComplete,addTemplatePart,addTemplateCable,approveStationTemplate} from './station-template.js';
import {openModal,closeModal,toast} from './ui.js';
import {escapeHtml as esc} from './utils.js';
function schematic(draft){
 return `<div class="template-assembly-layout">
  <div class="template-diagram-scroll"><canvas class="station-template-diagram" width="900" height="560" aria-label="Сборка мачты, антенн, радиоблоков и шкафа — без местности"></canvas></div>
  <div class="template-parts-panel"><b>Оборудование · ${draft.parts.length}/${TEMPLATE_PARTS.length}</b>
  ${TEMPLATE_PARTS.map(p=>`<button type="button" class="action-card ${draft.parts.includes(p.id)?'done':''}" data-template-part="${p.id}" ${draft.parts.includes(p.id)?'disabled':''}><span class="action-ico">${draft.parts.includes(p.id)?'✓':'+'}</span><span class="action-main"><span class="action-title">${esc(p.label)}</span><span class="action-sub">${draft.parts.includes(p.id)?'Установлено':'Установить на чертеже'}</span></span></button>`).join('')}
  </div></div>`;
}
export function openStationWorkshop(game){
 const st=game.state,view=new MastView();
 st.stationTemplateDraft=templateDraft(st.stationTemplateDraft||st.stationTemplate);
 const render=()=>{
  const draft=st.stationTemplateDraft,allParts=TEMPLATE_PARTS.every(p=>draft.parts.includes(p.id));
  const next=TEMPLATE_CABLES.find(c=>!draft.cables.includes(c.id));
  const select=(key,labels)=>`<select data-template-choice="${key}">${TEMPLATE_OPTIONS[key].map((value,i)=>`<option value="${value}" ${draft.equipment[key]===value?'selected':''}>${labels[i]}</option>`).join('')}</select>`;
  const oldScroll=document.querySelector('.station-workshop .modal-body')?.scrollTop||0;
  openModal({title:'Мастерская · шаблон базовой станции',sub:'Один раз соберите комплект, затем используйте его для новых сотовых БС',wide:true,panelClass:'station-workshop',html:`
   <p class="dim">Соберите мачту и шкаф, как в обучении: нажимайте на подсвеченные места или карточки оборудования справа. Это сборочный чертёж без земли и координат. Стандарт и диапазон выбираются в основной игре.</p>
   <div class="template-equipment">
    <label>Опора${select('mastH',['Мачта 30 м','Мачта 40 м'])}</label>
    <label>Радиоблоки${select('powerDbm',['Радиоблок 20 Вт · 43 дБм','Радиоблок 40 Вт · 46 дБм','Радиоблок 80 Вт · 49 дБм'])}</label>
    <label>Антенны · наклон${select('tilt',['2° · вдаль','5° · баланс','8° · ближняя зона'])}</label>
    <label>Климатический шкаф${select('cooling',['Пассивное охлаждение','Солнцезащитный кожух','Активное охлаждение'])}</label>
   </div>
   <h3>1 · Установите узлы (${draft.parts.length}/${TEMPLATE_PARTS.length})</h3>
   <p class="dim">Выбранные высота, мощность, наклон и охлаждение будут перенесены на новые станции.</p>
   ${schematic(draft)}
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
    const canvas=root.querySelector('canvas'),ctx=canvas.getContext('2d');
    const placed=new Set(draft.parts),cables=new Set(draft.cables);
    const draw=(hover=null)=>view.draw(ctx,canvas.width,canvas.height,{
     workshop:true,workshopEquipment:draft.equipment,accent:st.accent,env:{},
     build:{placed,cables,selectedStep:hover||TEMPLATE_PARTS.find(p=>!placed.has(p.id))?.id,nextCableIndex:draft.cables.length,powerOn:false}
    },0);
    const point=e=>{const r=canvas.getBoundingClientRect();return {x:(e.clientX-r.left)*canvas.width/r.width,y:(e.clientY-r.top)*canvas.height/r.height};};
    draw();
    canvas.onpointermove=e=>{const p=point(e),id=view.pick(p.x,p.y,canvas.width,canvas.height,placed);canvas.style.cursor=id?'pointer':'default';draw(id==='cable'?null:id);};
    canvas.onpointerleave=()=>draw();
    canvas.onclick=e=>{const p=point(e),id=view.pick(p.x,p.y,canvas.width,canvas.height,placed);try{if(id==='cable'&&allParts&&next)addTemplateCable(draft,next.id);else if(id&&id!=='cable')addTemplatePart(draft,id);else return;render();}catch(error){toast(esc(error.message),'warn');}};
    root.querySelectorAll('[data-template-part]').forEach(node=>node.onclick=()=>{addTemplatePart(draft,node.dataset.templatePart);render();});
    root.querySelectorAll('[data-template-cable]').forEach(button=>button.onclick=()=>{try{addTemplateCable(draft,button.dataset.templateCable);render();}catch(error){toast(esc(error.message),'warn');}});
   }});
 };
 render();
}

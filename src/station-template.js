// SPDX-License-Identifier: AGPL-3.0-or-later
import {isCellularFormat} from './cellular-site.js';
export const TEMPLATE_PARTS=[
 {id:'mast',label:'Опора и крепления'},
 {id:'panels',label:'Три секторные антенны'},
 {id:'rrh',label:'Радиоблоки'},
 {id:'bbu',label:'Шкаф и системный блок'},
 {id:'battery',label:'Резерв питания −48 В'},
 {id:'backhaul',label:'Транспортный интерфейс'},
];
export const TEMPLATE_CABLES=[
 {id:'rf',label:'Антенны → радиоблоки'},
 {id:'cpri',label:'Радиоблоки → системный блок'},
 {id:'bh',label:'Транспорт → системный блок'},
 {id:'pwr',label:'Питание → АКБ → шкаф'},
];
export const TEMPLATE_OPTIONS={
 mastH:[30,40],powerDbm:[43,46,49],tilt:[2,5,8],cooling:['passive','shade','active'],
};
const defaults={mastH:30,powerDbm:46,tilt:5,cooling:'passive'};
export function templateDraft(source){
 const equipment={...defaults};
 for(const key of Object.keys(defaults))if(TEMPLATE_OPTIONS[key].includes(source?.equipment?.[key]))equipment[key]=source.equipment[key];
 return {version:1,equipment,parts:TEMPLATE_PARTS.filter(p=>Array.isArray(source?.parts)&&source.parts.includes(p.id)).map(p=>p.id),cables:TEMPLATE_CABLES.filter(p=>Array.isArray(source?.cables)&&source.cables.includes(p.id)).map(p=>p.id),approved:false};
}
export function templateComplete(template){
 return template?.version===1&&TEMPLATE_PARTS.every(p=>Array.isArray(template.parts)&&template.parts.includes(p.id))&&TEMPLATE_CABLES.every(p=>Array.isArray(template.cables)&&template.cables.includes(p.id))&&Object.keys(defaults).every(k=>TEMPLATE_OPTIONS[k].includes(template.equipment?.[k]));
}
export function stationTemplateReady(template){return template?.approved===true&&templateComplete(template);}
export function needsStationTemplate(state,formatId){return !!state.city&&isCellularFormat(formatId)&&!stationTemplateReady(state.stationTemplate);}
export function addTemplatePart(draft,id){
 if(!TEMPLATE_PARTS.some(p=>p.id===id))throw Error('Неизвестный узел');
 if(!draft.parts.includes(id))draft.parts.push(id);draft.approved=false;
}
export function addTemplateCable(draft,id){
 if(!TEMPLATE_PARTS.every(p=>draft.parts.includes(p.id)))throw Error('Сначала соберите все узлы');
 const next=TEMPLATE_CABLES.find(p=>!draft.cables.includes(p.id));
 if(next?.id!==id)throw Error('Соедините цепочку по порядку');
 draft.cables.push(id);draft.approved=false;
}
// The reusable workshop wires its internal harness automatically after mounting.
// The first training mission retains its own manual cable exercise.
export function wireTemplateAssembly(draft){
 if(!TEMPLATE_PARTS.every(p=>draft.parts.includes(p.id)))return false;
 for(const cable of TEMPLATE_CABLES)if(!draft.cables.includes(cable.id))addTemplateCable(draft,cable.id);
 return true;
}
export function approveStationTemplate(draft){
 if(!templateComplete(draft))throw Error('Установите все узлы и соедините четыре цепи');
 return {...templateDraft(draft),approved:true};
}
export function applyStationTemplate(station,template,{sharedMast=false}={}){
 if(!isCellularFormat(station.formatId)||!stationTemplateReady(template))return station;
 const equipment=template.equipment;
 if(!sharedMast)station.mastH=equipment.mastH;
 station.powerDbm=equipment.powerDbm;station.tilt=equipment.tilt;station.cooling=equipment.cooling;
 station.equipmentTemplate={version:1,...equipment};
 // Assembly is not a physical fiber/RRL connection, nor a power/transport bypass.
 return station;
}

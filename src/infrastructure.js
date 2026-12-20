import {cellularSiteEdges} from './cellular-site.js';
// SPDX-License-Identifier: AGPL-3.0-or-later
import { REGION_PHONE_ENDPOINTS } from './city.js';
export const CONNECTIONS={copper:'Медная линия',gsm:'GSM',satellite:'Спутник',radio:'Радиосвязь',cdma:'Радио CDMA-450',ip:'IP / оптика'};
export const TERMINALS=[
 {id:'telegraph',name:'Телеграф',stage:0,connections:['copper']},
 {id:'amt69',name:'АМТ-69 · карты',stage:0,connections:['copper']},
 {id:'vmts',name:'ВМТС-Кард',stage:0,connections:['copper']},
 {id:'tmgs',name:'ТМГС-15280',stage:0,connections:['gsm','copper','satellite']},
 {id:'utek',name:'УТЭК-002',stage:6,connections:['gsm','copper','radio']},
 {id:'ist002',name:'ИСТ-002',stage:7,connections:['gsm','satellite','copper','ip','cdma']},
 {id:'ist003',name:'ИСТ-003',stage:7,connections:['gsm','radio','copper']},
];
export const emptyInfrastructure=()=>({terminals:[],houses:[],links:[],enforce:false});
export const terminalModel=id=>TERMINALS.find(m=>m.id===id);
export function initInfrastructure(st) {
 const i=st.infrastructure ||= emptyInfrastructure();
 // Regional modes always require backhaul, including restored legacy saves.
 if(st.city&&!st.fullSandbox)i.enforce=true;
 for(const k of ['terminals','houses','links'])if(!Array.isArray(i[k]))i[k]=[];
 return i;
}
export function nodes(st) {
 const root=REGION_PHONE_ENDPOINTS[0];
 return [{...root,id:'core',name:'Узел связи · Владивосток',mastH:40},...st.stations.map(s=>({...s,name:s.name||s.id})),...initInfrastructure(st).houses];
}
export function radioRelay(link,a,b,terrain,env={}) {
 if(!a||!b)return {ok:false,reason:'Узел удалён'};
 const d=Math.max(.05,Math.hypot(a.x-b.x,a.y-b.y)),f=link.ghz*1000;
 const tr=terrain.trace(a.x,a.y,terrain.height(a.x,a.y)+(a.mastH||10),b.x,b.y,terrain.height(b.x,b.y)+(b.mastH||10),{freqMHz:f});
 const gain=20*Math.log10(Math.PI*link.dish/(.3/link.ghz)*.6);
 const c=env.climate;
 const rain=(c?.rainMmHour??c?.precipitation??0)*.008*link.ghz*d+(c?.snowMmHour||0)*.001*link.ghz*d+(c?.icingMm||0)*.06*link.ghz;
 const rx=link.power+2*gain-(32.44+20*Math.log10(d)+20*Math.log10(f))-tr.diffLoss-rain-3;
 const threshold=-84+10*Math.log10(link.width/7);
 return {ok:tr.los&&rx>=threshold,reason:!tr.los?'Рельеф закрывает РРЛ':rx<threshold?'Недостаточный запас':'РРЛ в норме',rx,margin:rx-threshold,km:d,capacity:['fm-video','fm-radio'].includes(link.waveform)?0:link.width*3};
}
export function transportStatus(st,terrain) {
 const i=initInfrastructure(st),all=nodes(st),byId=new Map(all.map(n=>[n.id,n]));
 const links=i.links.map(l=>{
   const a=byId.get(l.from),b=byId.get(l.to);
   return {...l,status:st.weatherDamage?.fiber?.[l.id]?{ok:false,reason:st.weatherDamage.fiber[l.id].reason||'Обрыв воздушной оптики'}:l.type==='rrl'?radioRelay(l,a,b,terrain,st.env):{ok:!!a&&!!b,reason:a&&b?'Оптика в норме':'Узел удалён'}};
 });
 const shared=cellularSiteEdges(st.stations);
 const reached=new Set(['core']);let changed=true;
 while(changed){changed=false;for(const [a,b] of shared){if(reached.has(a)&&!reached.has(b)){reached.add(b);changed=true;}if(reached.has(b)&&!reached.has(a)){reached.add(a);changed=true;}}for(const l of links)if(l.status.ok&&!['fm-video','fm-radio'].includes(l.waveform)){if(reached.has(l.from)&&!reached.has(l.to)){reached.add(l.to);changed=true;}if(reached.has(l.to)&&!reached.has(l.from)){reached.add(l.from);changed=true;}}}
 return {links,reached};
}
function pointSegment(p,a,b) {
 const dx=b.x-a.x,dy=b.y-a.y,t=Math.max(0,Math.min(1,((p.x-a.x)*dx+(p.y-a.y)*dy)/(dx*dx+dy*dy||1)));
 return Math.hypot(p.x-a.x-t*dx,p.y-a.y-t*dy);
}
export function terminalStatus(t,st,terrain,transport) {
 const model=terminalModel(t.model);
 if(!model||!model.connections.includes(t.connection))return {ok:false,reason:'Несовместимый интерфейс'};
 if((st.retroStage||0)<model.stage)return {ok:false,reason:'Модель ещё закрыта'};
 if(t.connection==='satellite')return {ok:true,reason:'Условный спутниковый канал · задержка ~600 мс'};
 if(t.connection==='copper') {
   const routes=(st.telephoneRoutes||[]).filter(r=>t.target==='auto'||r.id===t.target);
   const route=routes.find(r=>r.points.some((b,j)=>j&&pointSegment(t,r.points[j-1],b)<=.15));
   return {ok:!!route,reason:route?`Подключён к ${route.id}`:'Нет медной линии в пределах 150 м'};
 }
 if(t.connection==='ip') {
   const link=transport.links.find(l=>l.type==='fiber'&&l.status.ok&&(transport.reached.has(l.from)||transport.reached.has(l.to))&&
     l.points.some((b,j)=>j&&pointSegment(t,l.points[j-1],b)<=.1));
   return {ok:!!link,reason:link?`IP через ${link.id}`:'Нет связной оптики в пределах 100 м'};
 }
 const allowed=st.stations.filter(s=>(t.target==='auto'||s.id===t.target)&&s.online!==false&&
   (t.connection==='gsm'?['gsm900','gsm1800'].includes(s.formatId):t.connection==='cdma'?s.formatId==='cdma450':['nmt450','cdma450','cdmaone','damps'].includes(s.formatId)));
 const result=terrain.measureAt(allowed,t,st.env);
 return {ok:!!result.link&&result.status==='good',reason:result.link?`${result.link.bsId} · ${result.rsrp.toFixed(1)} dBm`:'Нет подходящей работающей БС'};
}
export function placeTerminalRow(st,point,modelId,connection,count,terrain) {
 const i=initInfrastructure(st),model=terminalModel(modelId);
 count=Math.max(1,Math.min(12,Math.floor(Number(count)||1)));
 if((!st.retro&&!st.fullSandbox)||!model||st.retroStage<model.stage||!model.connections.includes(connection))throw Error('Модель или подключение недоступны');
 if(i.terminals.length+count>200)throw Error('Лимит: 200 терминалов');
 const row=Array.from({length:count},(_,n)=>({id:`terminal-${Date.now()}-${i.terminals.length+n}`,model:modelId,connection,target:'auto',x:point.x+n*.025,y:point.y}));
 if(row.some(p=>terrain.isWater(p.x,p.y)))throw Error('Весь ряд должен находиться на суше');
 i.terminals.push(...row);return row;
}

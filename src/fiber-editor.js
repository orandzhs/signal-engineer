import {CORE,WORLD} from './terrain.js';
import {initInfrastructure,nodes} from './infrastructure.js';
import {routeStats,validRoutePoint} from './telephone.js';
export function fiberNodes(st){return st.city?nodes(st):[{...CORE},...st.stations];}
export function trainingFiberDone(st){
 return !!st.infrastructure?.links.some(l=>l.type==='fiber'&&l.from==='core'&&l.points.length>=3&&st.stations.some(s=>s.id===l.to&&s.forceType==='fiber'&&s.trainingFiberPath));
}
export function beginFiberRoute(st,fromId,toId,{deployment='overhead'}={}){
 if(st.infraDraft)throw Error('Завершите или отмените текущую трассу');
 if(fromId===toId)throw Error('Выберите разные узлы');
 if(!st.city&&fromId!=='core')throw Error('На учебной карте начинайте от узла связи');
 const all=fiberNodes(st),from=all.find(n=>n.id===fromId),to=all.find(n=>n.id===toId);
 if(!from||!to)throw Error('Сначала поставьте БС и выберите существующие узлы');
 const i=initInfrastructure(st);if(i.links.length>=100)throw Error('Лимит: 100 соединений');
 st.infraPlacement=null;st.phoneDraft=null;
 st.infraDraft={id:`fiber-${Date.now()}-${Math.random().toString(36).slice(2,8)}`,type:'fiber',from:fromId,to:toId,deployment:deployment==='underground'?'underground':'overhead',points:[{x:from.x,y:from.y}]};
 return st.infraDraft;
}
export function beginTrainingFiber(st,targetId){
 if(st.missionId!=='m2'||st.city)throw Error('Практика доступна на втором уровне');
 if(!st.stations.some(s=>s.id===targetId))throw Error('Сначала поставьте БС и выберите её');
 st.infrastructure ||= {terminals:[],houses:[],links:[],enforce:false};
 st.infraDraft={id:`training-fiber-${targetId}`,type:'fiber',from:'core',to:targetId,points:[{x:CORE.x,y:CORE.y}]};
 return st.infraDraft;
}
export function fiberRouteStats(points,terrain){
 if(!terrain)return routeStats(points);
 const sections=[];let km=0,waterKm=0;
 for(let i=1;i<points.length;i++){
  const a=points[i-1],b=points[i],d=Math.hypot(b.x-a.x,b.y-a.y),n=Math.max(1,Math.ceil(d/.125));
  for(let j=0;j<n;j++){
   const at=t=>({x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t}),mid=at((j+.5)/n),water=terrain.isWater(mid.x,mid.y);
   sections.push({a:at(j/n),b:at((j+1)/n),water,km:d/n});if(water)waterKm+=d/n;
  }km+=d;
 }
 return {sections,km,waterKm,landKm:km-waterKm};
}
export function fiberDraftTarget(st){return fiberNodes(st).find(n=>n.id===st.infraDraft?.to);}
export function appendFiberPoint(st,point){
 const valid=st.city?validRoutePoint(point):point&&Number.isFinite(point.x)&&Number.isFinite(point.y)&&point.x>=0&&point.x<=WORLD.w&&point.y>=0&&point.y<=WORLD.h;
 const d=st.infraDraft;if(!d||!valid)throw Error('Точка за пределами карты');
 if(d.points.length>=128)throw Error('Лимит: 128 точек');
 if(d.points.length&&Math.hypot(point.x-d.points.at(-1).x,point.y-d.points.at(-1).y)<.005)return false;
 d.points.push({x:point.x,y:point.y});return true;
}
export const FIBER_LAND_LIMIT_KM=20;
// Illustrative construction costs in dollars, not commercial quotations.
export function fiberConstructionCost(stats){return Math.round(stats.landKm*1000+stats.waterKm*5000);}
export function finishFiberDraft(st,terrain){
 const d=st.infraDraft;if(!d)throw Error('Нет проекта оптики');
 const end=fiberDraftTarget(st);if(!end)throw Error('Конечный узел удалён');
 if(!fiberNodes(st).some(n=>n.id===d.from))throw Error('Начальный узел удалён');
 if(st.missionId==='m2'&&!st.city&&d.points.length<2)throw Error('Добавьте хотя бы один изгиб трассы кликом по карте, затем завершите на БС');
 const points=[...d.points];
 if(!points.length||Math.hypot(points.at(-1).x-end.x,points.at(-1).y-end.y)>.001)points.push({x:end.x,y:end.y});
 if(points.length<2||routeStats(points).km<.001)throw Error('Выберите разные площадки для соединения');
 const stats=fiberRouteStats(points,terrain);
 if(st.city&&stats.landKm>FIBER_LAND_LIMIT_KM+1e-6)throw Error(`За одну прокладку допускается до 20 км по суше (сейчас ${stats.landKm.toFixed(2)} км). Разбейте линию на соединения через промежуточные узлы. Морской участок в лимит не входит.`);
 const link={...d,type:'fiber',points,...(st.city?{landKm:stats.landKm,waterKm:stats.waterKm,cost:fiberConstructionCost(stats)}:{})};
 const i=initInfrastructure(st);i.links=i.links.filter(l=>l.id!==link.id);i.links.push(link);
 if(!st.city){const target=st.stations.find(s=>s.id===d.to);target.trainingFiberPath=points;target.forceType='fiber';}
 st.infraDraft=null;return link;
}
export function undoFiberPoint(st){if(st.infraDraft?.points.length>1)st.infraDraft.points.pop();}

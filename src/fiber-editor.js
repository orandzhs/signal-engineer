import {initInfrastructure,nodes} from './infrastructure.js';
import {routeStats,validRoutePoint} from './telephone.js';
export function fiberDraftTarget(st){return nodes(st).find(n=>n.id===st.infraDraft?.to);}
export function appendFiberPoint(st,point){
 const d=st.infraDraft;if(!d||!validRoutePoint(point))throw Error('Точка за пределами карты');
 if(d.points.length>=128)throw Error('Лимит: 128 точек');
 if(d.points.length&&Math.hypot(point.x-d.points.at(-1).x,point.y-d.points.at(-1).y)<.005)return false;
 d.points.push({x:point.x,y:point.y});return true;
}
export function finishFiberDraft(st){
 const d=st.infraDraft;if(!d)throw Error('Нет проекта оптики');
 const end=fiberDraftTarget(st);if(!end)throw Error('Конечный узел удалён');
 const points=[...d.points];
 if(!points.length||Math.hypot(points.at(-1).x-end.x,points.at(-1).y-end.y)>.001)points.push({x:end.x,y:end.y});
 if(points.length<2||routeStats(points).km<.001)throw Error('Выберите разные площадки для соединения');
 const link={...d,type:'fiber',points};
 initInfrastructure(st).links.push(link);st.infraDraft=null;return link;
}
export function undoFiberPoint(st){if(st.infraDraft?.points.length>1)st.infraDraft.points.pop();}

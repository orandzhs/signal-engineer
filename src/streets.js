import {PRIMORYE_GEOMETRY,polygonsOf,containsGeometry} from './region-geography.js';
// SPDX-License-Identifier: AGPL-3.0-or-later
// Optional, user-initiated OSM street download. No third-party request on startup.
// © OpenStreetMap contributors, ODbL 1.0. Cached separately from game saves.
export const STREET_TOWNS = [
  {id:'ussuriysk',name:'Уссурийск',lon:131.951,lat:43.797,radius:11},
  {id:'nakhodka',name:'Находка',lon:132.893,lat:42.823,radius:12},
  {id:'artem',name:'Артём',lon:132.189,lat:43.355,radius:12},
  {id:'bolshoy-kamen',name:'Большой Камень',lon:132.354,lat:43.112,radius:7},
  {id:'fokino',name:'Фокино',lon:132.410,lat:42.973,radius:6},
  {id:'slavyanka',name:'Славянка',lon:131.385,lat:42.862,radius:6},
  {id:'trudovoye',name:'Трудовое',lon:132.083,lat:43.303,radius:5},
  {id:'volno-nadezhdinskoye',name:'Вольно-Надеждинское',lon:131.997,lat:43.375,radius:5},
  {id:'razdolnoye',name:'Раздольное',lon:131.896,lat:43.539,radius:5},
  {id:'zarubino',name:'Зарубино',lon:131.075,lat:42.632,radius:5},
  {id:'posyet',name:'Посьет',lon:130.807,lat:42.654,radius:4},
  {id:'khasan',name:'Хасан',lon:130.638,lat:42.431,radius:4},
];
// Bounded one-degree requests: no giant region-wide Overpass query.
// Include every intersecting cell, including thin coastal strips and islands.
function intersectsCell(west,south){
 const east=west+1,north=south+1;
 const inside=([x,y])=>x>=west&&x<=east&&y>=south&&y<=north;
 if([[west,south],[east,south],[east,north],[west,north]].some(([x,y])=>containsGeometry(PRIMORYE_GEOMETRY,x,y)))return true;
 for(const rings of polygonsOf(PRIMORYE_GEOMETRY))for(const ring of rings){
  if(ring.some(inside))return true;
  for(let i=0,j=ring.length-1;i<ring.length;j=i++){
   const [x,y]=ring[j],[bx,by]=ring[i],dx=bx-x,dy=by-y;
   let lo=0,hi=1,hit=true;
   for(const [p,q] of [[-dx,x-west],[dx,east-x],[-dy,y-south],[dy,north-y]]){
    if(p===0){if(q<0){hit=false;break;}continue;}
    const t=q/p;if(p<0)lo=Math.max(lo,t);else hi=Math.min(hi,t);
    if(lo>hi){hit=false;break;}
   }
   if(hit)return true;
  }
 }
 return false;
}
export const REGION_ROAD_TILES=[];
for(let south=42;south<49;south++)for(let west=130;west<140;west++)if(intersectsCell(west,south)){
 REGION_ROAD_TILES.push({id:`region-roads-${south}-${west}`,name:`Участок ${west}–${west+1}° в. д., ${south}–${south+1}° с. ш.`,bounds:{west,south,east:west+1,north:south+1},scope:'region'});
}
const targets=()=>[...STREET_TOWNS,...REGION_ROAD_TILES];
function targetBounds(target){
 if(target.bounds)return target.bounds;
 const dx=target.radius/81.3,dy=target.radius/111.1;
 return {west:target.lon-dx,east:target.lon+dx,south:target.lat-dy,north:target.lat+dy};
}
export const STREET_ENDPOINTS = ['https://overpass-api.de/api/interpreter','https://overpass.kumi.systems/api/interpreter','https://overpass.private.coffee/api/interpreter'];
const VERSION=1, DB='efir_osm_streets_v1';
export function streetQuery(town) {
  const b=targetBounds(town),box=[b.south,b.west,b.north,b.east].map(v=>v.toFixed(6)).join(',');
  const tracks=town.scope==='region'?'|track|road':'';
  return `[out:json][timeout:45];way["highway"~"^(motorway|trunk|primary|secondary|tertiary|unclassified|residential|living_street|service${tracks})(_link)?$"](${box});out geom;`;
}
// Overpass/proxies may return HTML/XML even with HTTP 200. Never show raw server pages.
export async function parseStreetResponse(response){
 if(!response.ok)throw new Error(`Сервер OSM: HTTP ${response.status}`);
 const text=(await response.text()).replace(/^\uFEFF/,'').trim();
 if(!text.startsWith('{'))throw new Error('Сервер OSM вернул не JSON (возможны перегрузка или блокировка). Попробуйте позже или через другую сеть.');
 try{return JSON.parse(text);}catch{throw new Error('Ответ OSM повреждён или обрезан. Повторите загрузку позже.');}
}
// Overpass returns complete ways even when only one segment intersects a bbox.
// Clip those segments, rather than dropping a long intercity road at a tile edge.
function clipRoad(points,b){
 const lines=[];let line=null;
 for(let i=1;i<points.length;i++){
  const [x,y]=points[i-1],[bx,by]=points[i],dx=bx-x,dy=by-y;
  let lo=0,hi=1,hit=true;
  for(const [p,q] of [[-dx,x-b.west],[dx,b.east-x],[-dy,y-b.south],[dy,b.north-y]]){
   if(p===0){if(q<0){hit=false;break;}continue;}
   const t=q/p;if(p<0)lo=Math.max(lo,t);else hi=Math.min(hi,t);
   if(lo>hi){hit=false;break;}
  }
  if(!hit){line=null;continue;}
  const at=t=>[Math.round((x+dx*t)*1e5)/1e5,Math.round((y+dy*t)*1e5)/1e5],a=at(lo),z=at(hi);
  if(a[0]===z[0]&&a[1]===z[1])continue;
  if(line&&line.at(-1)[0]===a[0]&&line.at(-1)[1]===a[1])line.push(z);
  else{line=[a,z];lines.push(line);}
 }
 return lines;
}
// Keep only finite, in-window WGS84 polylines; never render API HTML or tags.
export function normalizeStreetData(data,town) {
  if (!Array.isArray(data?.elements)) throw new Error('OSM вернул данные неизвестного формата');
  if (data.remark) throw new Error('Сервер OSM не завершил запрос. Попробуйте позже.');
  const lines=[],wayIds=[],majorLines=[],seen=new Set(),bounds=targetBounds(town);
  let vertices=0;
  for (const way of data.elements) {
    if (way.type!=='way' || !Array.isArray(way.geometry) || way.geometry.length<2 || way.geometry.length>10000 || !Number.isSafeInteger(way.id) || seen.has(way.id)) continue;
    const valid=way.geometry.every(p=>p&&Number.isFinite(p.lon)&&Number.isFinite(p.lat)&&(town.scope==='region'?Math.abs(p.lon)<=180&&Math.abs(p.lat)<=90:p.lon>=bounds.west-.2&&p.lon<=bounds.east+.2&&p.lat>=bounds.south-.2&&p.lat<=bounds.north+.2));
    if (!valid) continue;
    vertices+=way.geometry.length;
    if(vertices>500000) throw new Error('Слишком большой ответ OSM');
    seen.add(way.id);
    const line=way.geometry.map(p=>[Math.round(p.lon*1e5)/1e5,Math.round(p.lat*1e5)/1e5]);
    for(const part of town.scope==='region'?clipRoad(line,bounds):[line]){
     lines.push(part);wayIds.push(way.id);
     if(/^(motorway|trunk|primary|secondary|tertiary)(_link)?$/.test(way.tags?.highway))majorLines.push(part);
    }
  }
  if (!lines.length && town.scope!=='region') throw new Error('Улицы не получены — повторите загрузку позже');
  return {lines,wayIds,majorLines};
}
export function normalizeStreets(data,town){return normalizeStreetData(data,town).lines;}
export function mergeStreetRecords(records){
 const collected=new Map(),streets=[],majorRoads=[];
 for(const record of records){
  const major=new Set((record.majorLines||[]).map(line=>JSON.stringify(line)));
  for(const line of record.lines){
   const key=JSON.stringify(line),previous=collected.get(key);
   collected.set(key,{line,major:!!previous?.major||major.has(key)});
  }
 }
 for(const road of collected.values())(road.major?majorRoads:streets).push(road.line);
 return {streets,majorRoads};
}
function openCache() {
  return new Promise((resolve,reject)=>{
    if (!globalThis.indexedDB) return reject(new Error('Браузер не поддерживает хранилище улиц'));
    const request=indexedDB.open(DB,1);
    request.onupgradeneeded=()=>request.result.createObjectStore('towns',{keyPath:'id'});
    request.onsuccess=()=>resolve(request.result);
    request.onerror=()=>reject(request.error);
    request.onblocked=()=>reject(new Error('Закройте другие вкладки игры и повторите'));
  });
}
async function cacheAction(mode,action) {
  const db=await openCache();
  try {
    return await new Promise((resolve,reject)=>{
      const tx=db.transaction('towns',mode),request=action(tx.objectStore('towns'));
      tx.oncomplete=()=>resolve(request.result);
      tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error||new Error('Хранилище недоступно'));
    });
  } finally { db.close(); }
}
export async function readStreetCache() {
  const records=await cacheAction('readonly',store=>store.getAll());
  return records.filter(r=>{
   const target=targets().find(t=>t.id===r?.id);if(!target||r.version!==VERSION)return false;
   const b=targetBounds(target);
   const validPoint=p=>Array.isArray(p)&&p.length===2&&Number.isFinite(p[0])&&Number.isFinite(p[1])&&p[0]>=b.west-.2&&p[0]<=b.east+.2&&p[1]>=b.south-.2&&p[1]<=b.north+.2;
   const validLine=line=>Array.isArray(line)&&line.length>=2&&line.length<=10000&&line.every(validPoint);
   return Array.isArray(r.lines)&&r.lines.length<=100000&&r.lines.every(validLine)&&(!r.majorLines||(Array.isArray(r.majorLines)&&r.majorLines.length<=100000&&r.majorLines.every(validLine)))&&(!r.wayIds||(Array.isArray(r.wayIds)&&r.wayIds.length===r.lines.length&&r.wayIds.every(Number.isSafeInteger)));
  });
}
export async function downloadTownStreets(town,signal) {
  let last;
  for (const endpoint of STREET_ENDPOINTS) {
    if(signal?.aborted) throw new DOMException('Загрузка отменена','AbortError');
    const timer=new AbortController();
    const onAbort=()=>timer.abort();signal?.addEventListener('abort',onAbort,{once:true});
    const timeout=setTimeout(()=>timer.abort(),60000);
    try {
      const response=await fetch(endpoint,{method:'POST',body:new URLSearchParams({data:streetQuery(town)}),signal:timer.signal,credentials:'omit',referrerPolicy:'no-referrer'});
      const geometry=normalizeStreetData(await parseStreetResponse(response),town);
      const record={id:town.id,version:VERSION,scope:town.scope||'town',capturedAt:new Date().toISOString(),...geometry};
      // Do not claim offline availability until the transaction has committed.
      await cacheAction('readwrite',store=>store.put(record));
      return record;
    } catch(error) {
      if(signal?.aborted) throw new DOMException('Загрузка отменена','AbortError');
      last=error instanceof TypeError?new Error('Нет доступа к серверам OSM. Проверьте интернет, блокировщик запросов или попробуйте другую сеть.'):error.name==='AbortError'?new Error('Сервер OSM не ответил за 60 секунд. Повторите позже.'):error;
    } finally {
      clearTimeout(timeout);signal?.removeEventListener('abort',onAbort);
    }
  }
  throw last || new Error('Не удалось получить улицы OSM');
}

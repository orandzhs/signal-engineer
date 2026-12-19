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
export const STREET_ENDPOINTS = ['https://overpass-api.de/api/interpreter','https://overpass.kumi.systems/api/interpreter','https://overpass.private.coffee/api/interpreter'];
const VERSION=1, DB='efir_osm_streets_v1';
export function streetQuery(town) {
  const dx=town.radius/81.3,dy=town.radius/111.1;
  const box=[town.lat-dy,town.lon-dx,town.lat+dy,town.lon+dx].map(v=>v.toFixed(6)).join(',');
  return `[out:json][timeout:45];way["highway"~"^(motorway|trunk|primary|secondary|tertiary|unclassified|residential|living_street|service)(_link)?$"](${box});out geom;`;
}
// Overpass/proxies may return HTML/XML even with HTTP 200. Never show raw server pages.
export async function parseStreetResponse(response){
 if(!response.ok)throw new Error(`Сервер OSM: HTTP ${response.status}`);
 const text=(await response.text()).replace(/^\uFEFF/,'').trim();
 if(!text.startsWith('{'))throw new Error('Сервер OSM вернул не JSON (возможны перегрузка или блокировка). Попробуйте позже или через другую сеть.');
 try{return JSON.parse(text);}catch{throw new Error('Ответ OSM повреждён или обрезан. Повторите загрузку позже.');}
}
// Keep only finite, in-window WGS84 polylines; never render API HTML or tags.
export function normalizeStreets(data,town) {
  if (!Array.isArray(data?.elements)) throw new Error('OSM вернул данные неизвестного формата');
  if (data.remark) throw new Error('Сервер OSM не завершил запрос. Попробуйте позже.');
  const lines=[],seen=new Set();
  let vertices=0;
  for (const way of data.elements) {
    if (way.type!=='way' || !Array.isArray(way.geometry) || way.geometry.length<2 || way.geometry.length>10000 || seen.has(way.id)) continue;
    const valid=way.geometry.every(p=>Number.isFinite(p.lon)&&Number.isFinite(p.lat)&&Math.abs(p.lon-town.lon)<town.radius/81.3+.2&&Math.abs(p.lat-town.lat)<town.radius/111.1+.2);
    if (!valid) continue;
    vertices+=way.geometry.length;
    if(vertices>500000) throw new Error('Слишком большой ответ OSM');
    seen.add(way.id);
    lines.push(way.geometry.map(p=>[Math.round(p.lon*1e5)/1e5,Math.round(p.lat*1e5)/1e5]));
  }
  if (!lines.length) throw new Error('Улицы не получены — повторите загрузку позже');
  return lines;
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
  const validPoint = p => Array.isArray(p) && p.length === 2 && Number.isFinite(p[0]) && Number.isFinite(p[1]) && p[0] >= 130 && p[0] <= 134 && p[1] >= 42 && p[1] <= 45;
  const validLine = line => Array.isArray(line) && line.length >= 2 && line.length <= 10000 && line.every(validPoint);
  return records.filter(r => r && r.version === VERSION && STREET_TOWNS.some(t => t.id === r.id) && Array.isArray(r.lines) && r.lines.length <= 100000 && r.lines.every(validLine));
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
      const lines=normalizeStreets(await parseStreetResponse(response),town);
      const record={id:town.id,version:VERSION,capturedAt:new Date().toISOString(),lines};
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

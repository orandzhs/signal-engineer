// SPDX-License-Identifier: AGPL-3.0-or-later
// Offline route geometry shared by the editor, drawing and saved-game loader.
import { CITY_BOUNDS, REGION_PHONE_ENDPOINTS, isCityLand } from './city.js';
export function validRoutePoint(p) {
  return p && Number.isFinite(p.x) && Number.isFinite(p.y) && p.x >= CITY_BOUNDS.minX && p.x <= CITY_BOUNDS.maxX && p.y >= CITY_BOUNDS.minY && p.y <= CITY_BOUNDS.maxY;
}
export function routeSections(points) {
  const sections = [];
  for (let i = 1; i < points.length; i++) {
    const a = points[i-1], b = points[i], d = Math.hypot(b.x-a.x,b.y-a.y), n = Math.max(1, Math.ceil(d/.125));
    for (let j=0;j<n;j++) {
      const at = t => ({x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t});
      const mid=at((j+.5)/n);
      sections.push({a:at(j/n),b:at((j+1)/n),water:!isCityLand(mid.x,mid.y),km:d/n});
    }
  }
  return sections;
}
export function routeStats(points) {
  const sections=routeSections(points), km=sections.reduce((n,s)=>n+s.km,0), waterKm=sections.reduce((n,s)=>n+(s.water?s.km:0),0);
  return {sections,km,waterKm,landKm:km-waterKm};
}
export function loadTelephoneRoutes(saved, legacy=[]) {
  const routes=[];
  for(const r of Array.isArray(saved)?saved.slice(0,30):[]) {
    if (!r || !Array.isArray(r.points) || r.points.length<2 || r.points.length>128 || !r.points.every(validRoutePoint)) continue;
    if (!isCityLand(r.points[0].x,r.points[0].y) || !isCityLand(r.points.at(-1).x,r.points.at(-1).y)) continue;
    routes.push({id:`line-${routes.length+1}`,points:r.points.map(p=>({x:p.x,y:p.y}))});
  }
  if (!Array.isArray(saved)) for (const id of legacy) {
    const target=REGION_PHONE_ENDPOINTS.slice(1).find(c=>c.id===id);
    if(target) routes.push({id:`line-${routes.length+1}`,points:[REGION_PHONE_ENDPOINTS[0],target].map(({x,y})=>({x,y}))});
  }
  return routes;
}

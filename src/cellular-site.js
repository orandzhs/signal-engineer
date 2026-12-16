// SPDX-License-Identifier: AGPL-3.0-or-later
export const isCellularFormat=id=>['nmt450','damps','cdmaone','cdma450','gsm900','gsm1800','umts2100','lte450','lte800','lte1800','lte2600','nr3500'].includes(id);
export function syncCellularSites(stations){
 for(const guest of stations){
  if(!guest.cellularHostId)continue;
  const host=stations.find(s=>s.id===guest.cellularHostId);
  if(!host||host.cellularHostId||!isCellularFormat(host.formatId)||!isCellularFormat(guest.formatId)){delete guest.cellularHostId;continue;}
  guest.x=host.x;guest.y=host.y;guest.mastH=host.mastH;
 }
}
export function cellularSiteEdges(stations){
 return stations.filter(g=>g.cellularHostId&&isCellularFormat(g.formatId)&&stations.some(h=>h.id===g.cellularHostId&&!h.cellularHostId&&isCellularFormat(h.formatId))).map(g=>[g.cellularHostId,g.id]);
}

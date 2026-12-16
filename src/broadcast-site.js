// SPDX-License-Identifier: AGPL-3.0-or-later
const family=id=>id?.startsWith('bc-lw-')?'lw':/^bc-(mw|sw)-/.test(id)?'wire':id==='bc-fm'||id==='bc-drmplus'||id==='bc-dabplus'||['bc-pal','bc-secam','bc-ntsc','bc-dvbt','bc-dvbt2','bc-dtmb','bc-atsc','bc-isdbt'].includes(id)?'tower':'other';
export function canShareBroadcastSite(hostId,guestId){
 const h=family(hostId),g=family(guestId);
 return (h==='tower'||h==='wire')&&g==='tower';
}
export function siteFormatAllowed(stations,station,newId){
 const host=station.siteHostId?stations.find(s=>s.id===station.siteHostId):null;
 return (!station.siteHostId||!!host&&canShareBroadcastSite(host.formatId,newId))&&stations.filter(s=>s.siteHostId===station.id).every(s=>canShareBroadcastSite(newId,s.formatId));
}
export function normalizeRds(value={}){
 const pi=String(value.pi||'1234').toUpperCase();
 const pty=Number(value.pty??0);
 if(!/^[0-9A-F]{4}$/.test(pi)||!Number.isInteger(pty)||pty<0||pty>31)throw Error('PI: четыре HEX-символа; PTY: целое 0–31');
 return {enabled:!!value.enabled,ps:String(value.ps||'').slice(0,8),text:String(value.text||'').slice(0,64),pi,pty};
}
export function rdsDescription(station){
 if(station?.formatId!=='bc-fm'||!station.rds?.enabled)return '';
 const r=station.rds;
 return ` · RDS: ${r.ps||'—'} · PI ${r.pi} · PTY ${r.pty} · ${r.text||''}`;
}

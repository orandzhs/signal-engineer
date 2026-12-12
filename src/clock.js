// SPDX-License-Identifier: AGPL-3.0-or-later
// Calendar time for the two regional modes; all timestamps are local-display instants.
export const HOUR_MS = 3600000;
export const CLOCK_RATES = [0, .5, 2, 5, 10]; // game hours per real second
export const CLOCK_SPEED_TEXT = ['','2 с / час','0,5 с / час','0,2 с / час','0,1 с / час','Макс · час / кадр'];
const LIMIT = new Date(9999,11,31,23,59,59).getTime();
export const clockKey = retro => retro ? 'efir_retro_clock_v1' : 'efir_city_clock_v1';
export function createClock(retro=false,saved=null,now=new Date()) {
  const origin = retro ? new Date(2000,0,1,0,0,0).getTime() : now.getTime();
  const valid = saved?.version===1 && Number.isFinite(saved.timeMs) && saved.timeMs>=new Date(1900,0,1).getTime() && saved.timeMs<=LIMIT;
  return {version:1,timeMs:valid?saved.timeMs:origin,speed:valid&&Number.isInteger(saved.speed)&&saved.speed>=1&&saved.speed<=5?saved.speed:1,paused:valid&&saved.paused===true};
}
export function advanceClock(clock,dt,blocked=false) {
  if (!clock || clock.paused || blocked || !Number.isFinite(dt) || dt<=0) return 0;
  // Never simulate time spent suspended in a hidden tab. Speed 5 removes the
  // artificial hour delay but yields every animation frame instead of busy-looping.
  dt=Math.min(dt,.1);
  const hours=clock.speed===5?Math.max(1,Math.ceil(dt*10)):dt*CLOCK_RATES[clock.speed];
  const next=Math.min(LIMIT,clock.timeMs+hours*HOUR_MS), elapsed=(next-clock.timeMs)/HOUR_MS;
  clock.timeMs=next;
  if(next===LIMIT)clock.paused=true;
  return elapsed;
}
export function formatClock(clock) {
  const d=new Date(clock.timeMs),pad=n=>String(n).padStart(2,'0');
  return `${pad(d.getDate())}.${pad(d.getMonth()+1)}.${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

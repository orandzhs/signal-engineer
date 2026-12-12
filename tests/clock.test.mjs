import assert from 'node:assert/strict';
import {HOUR_MS,createClock,advanceClock,formatClock,clockKey} from '../src/clock.js';
const now=new Date(2026,11,12,15,30,0);
assert.equal(createClock(false,null,now).timeMs,now.getTime());
assert.equal(createClock(true,null,now).timeMs,new Date(2000,0,1).getTime());
assert.equal(formatClock(createClock(true)),'01.01.2000 00:00');
for(const [speed,seconds] of [[1,2],[2,.5],[3,.2],[4,.1]]) {
 const c=createClock(true);c.speed=speed;const start=c.timeMs;
 for(let i=0;i<Math.round(seconds*100);i++)advanceClock(c,.01);
 assert.ok(Math.abs(c.timeMs-start-HOUR_MS)<1,`speed ${speed}`);
}
const c=createClock(true);c.speed=5;
assert.equal(advanceClock(c,1/60),1);
assert.equal(advanceClock(c,10),1); // capped/yielded, never a huge catch-up loop
c.paused=true;const t=c.timeMs;
assert.equal(advanceClock(c,.1),0);assert.equal(c.timeMs,t);
c.paused=false;assert.equal(advanceClock(c,.1,true),0);assert.equal(c.timeMs,t);
for(const invalid of [-1,0,NaN,Infinity])assert.equal(advanceClock(c,invalid),0);
assert.deepEqual(createClock(true,JSON.parse(JSON.stringify(c))),c);
assert.equal(createClock(true,{version:1,timeMs:NaN}).timeMs,new Date(2000,0,1).getTime());
assert.equal(createClock(false,{version:1,timeMs:now.getTime(),speed:0,paused:true},now).speed,1);
assert.notEqual(clockKey(true),clockKey(false));
const leap=createClock(true,{version:1,timeMs:new Date(2000,1,28,23).getTime(),speed:4});
advanceClock(leap,.1);assert.equal(formatClock(leap),'29.02.2000 00:00');
console.log('Calendar origins, five speeds, pauses, persistence, invalid saves and leap years passed');

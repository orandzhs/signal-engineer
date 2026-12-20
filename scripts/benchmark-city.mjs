// Run: node scripts/benchmark-city.mjs [station-count]
// Wall-clock measurements, not pass/fail thresholds; includes RF cache warmup.
import {CityTerrain,cityCoord} from '../src/city.js';
const count=Math.max(1,Math.min(32,Number(process.argv[2])||4));
const terrain=new CityTerrain(),p=cityCoord(131.91,43.13);
const stations=Array.from({length:count},(_,i)=>({...p,x:p.x+i*3,id:`bench-${i}`,formatId:'bc-mw-drm',freqMHz:.999+i*.009,powerDbm:60,mastH:60,azimuth:0}));
for(const [name,env] of [['cold',{broadcastNight:false}],['unchanged',{broadcastNight:false}],['night',{broadcastNight:true}],['night-repeat',{broadcastNight:true}]]){
 const start=performance.now(),result=terrain.evaluate(stations,env);
 console.log(JSON.stringify({name,stations:count,ms:+(performance.now()-start).toFixed(2),cells:result.indices.length,covered:result.coveredKm2,revision:result.revision}));
}

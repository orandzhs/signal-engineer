import assert from 'node:assert/strict';
import { CityTerrain, cityCoord, isCityLand, CITY_BOUNDS, CITY_STEP, REGION_PHONE_ENDPOINTS, REGION_STAGES, regionFormats, regionFunding, regionGoalDone, cityCostTotal } from '../src/city.js';
import { SDR_BANDS, sdrBandAt } from '../src/data.js';
import { regionalHeatColor } from '../src/mapview.js';
globalThis.document = { addEventListener() {} };
const { Game } = await import('../src/game.js');
for (const [name, lon, lat] of [['Уссурийск', 131.951, 43.797], ['Хасан',130.638,42.431], ['Находка',132.893,42.823], ['Владивосток',131.91,43.13]]) {
  const p = cityCoord(lon, lat);
  assert.ok(p.x >= CITY_BOUNDS.minX && p.x <= CITY_BOUNDS.maxX && p.y >= CITY_BOUNDS.minY && p.y <= CITY_BOUNDS.maxY, name);
  assert.ok(isCityLand(p.x,p.y), name);
}
assert.equal(CITY_STEP, 0.25);
assert.equal(REGION_PHONE_ENDPOINTS.length, 4);
assert.equal(sdrBandAt(463.5), '450');
assert.equal(sdrBandAt(875), '850');
assert.ok(SDR_BANDS.some(b => b.id === '450' && b.fmtId === 'nmt450'));
assert.ok(SDR_BANDS.some(b => b.id === '850' && b.fmtId === 'cdmaone'));
const weak = regionalHeatColor({ rsrp: -112, sinr: 5, link: { minRsrp: -108 } }, 'coverage');
const strong = regionalHeatColor({ rsrp: -85, sinr: 20, link: { minRsrp: -108 } }, 'coverage');
assert.notDeepEqual(weak, strong);
const terrain = new CityTerrain();
const position = cityCoord(131.91,43.13);
const stations = [
  { id:'n',name:'NMT',x:position.x,y:position.y,mastH:30,formatId:'nmt450',online:true,azimuth:0,powerDbm:46 },
  { id:'c',name:'CDMA',x:position.x+.2,y:position.y,mastH:30,formatId:'cdmaone',online:true,azimuth:0,powerDbm:46 },
];
const game = { state: { city:true, retro:true, stations, env:{weather:'clear'}, measurePoint:null }, terrain, spectrum:{centerMHz:463.5} };
assert.equal(Game.prototype.getRadioScenario.call(game).signals.length,0);
game.state.measurePoint = {x:position.x+.1,y:position.y};
const near = Game.prototype.getRadioScenario.call(game).signals;
assert.equal(near.find(s=>s.id==='n').kind,'nmt');
assert.equal(near.find(s=>s.id==='c').kind,'cdma');
assert.equal(near.find(s=>s.id==='n').fcMHz,463.5);
assert.ok(near.find(s=>s.id==='c').fcMHz >= 869 && near.find(s=>s.id==='c').fcMHz <= 894);
game.state.measurePoint = {x:position.x+10,y:position.y};
const far = Game.prototype.getRadioScenario.call(game).signals;
assert.ok(far.find(s=>s.id==='n').levelDbm < near.find(s=>s.id==='n').levelDbm);
console.log('Regional geometry, gradients and point-dependent retro spectrum checks passed');

assert.equal(REGION_STAGES.length, 12);
for (let i = 1; i < REGION_STAGES.length; i++) assert.ok(REGION_STAGES[i].grant < REGION_STAGES[i-1].grant);
assert.deepEqual(regionFormats(0), ['umts2100', 'gsm900', 'gsm1800', 'lte800', 'wifi868', 'wifi2400', 'wifi5000']);
assert.deepEqual(regionFormats(3), ['umts2100', 'gsm900', 'gsm1800', 'lte800', 'wifi868', 'wifi2400', 'wifi5000', 'lte1800']);
assert.ok(regionFormats(7).includes('lte2600'));
assert.ok(regionFormats(9).includes('nr3500'));
assert.equal(regionFunding(1) - regionFunding(0), REGION_STAGES[1].grant);
assert.equal(sdrBandAt(1900), '1900');
assert.ok(SDR_BANDS.find(b => b.id === '1900').archive);
const town = REGION_PHONE_ENDPOINTS[0];
const site = { id:'site', x:town.x, y:town.y, formatId:'umts2100', mastH:30, online:true };
assert.equal(regionGoalDone(0, [], {}, null, terrain, {}), false);
assert.equal(regionGoalDone(0, [site], {}, null, terrain, {}), true);
assert.equal(regionGoalDone(1, [site], {}, town, terrain, {}), true);
assert.equal(regionGoalDone(1, [site], {}, {x:town.x+4,y:town.y}, terrain, {}), false);
assert.equal(regionGoalDone(2, [site], {covPct:0.01}, null, terrain, {}), false);
assert.equal(regionGoalDone(2, [site], {covPct:1}, null, terrain, {}), true);
const allowed = Game.prototype._sdrBandAllowed;
for (const id of ['450','800','850','1900']) {
  const band = SDR_BANDS.find(b=>b.id === id);
  assert.equal(allowed.call({state:{city:false,retro:false}}, band), false);
  assert.equal(allowed.call({state:{city:true,retro:false,regionStage:11}}, band), false);
  assert.equal(allowed.call({state:{city:true,retro:true}}, band), true);
}
assert.equal(allowed.call({state:{city:true,retro:false,regionStage:0}}, SDR_BANDS.find(b=>b.id === '1800')), false);
console.log('Regional stages, funding, tasks and mode-specific SDR presets passed');

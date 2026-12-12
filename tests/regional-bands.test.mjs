import assert from 'node:assert/strict';
import { BS_FORMATS, RETRO_FORMAT_IDS, SDR_BANDS, retroFormats, formatById } from '../src/data.js';
import { regionFormats, isCityLand, cityCoord, CityTerrain } from '../src/city.js';
globalThis.document = { addEventListener() {} };
const { Game } = await import('../src/game.js');
const allowed = (fmtId, retro, regionStage = 0) => Game.prototype._sdrBandAllowed.call(
  { state: { city: true, retro, regionStage } }, SDR_BANDS.find(b => b.fmtId === fmtId));
for (let stage = 0; stage < 12; stage++) {
  const ids = regionFormats(stage);
  for (const id of ['gsm900', 'gsm1800', 'lte800']) {
    assert.ok(ids.includes(id));
    assert.equal(allowed(id, false, stage), true);
  }
  assert.equal(ids.includes('lte450'), stage >= 6);
  assert.equal(allowed('lte450', false, stage), stage >= 6);
  assert.equal(new Set(ids).size, ids.length);
}
assert.equal(RETRO_FORMAT_IDS.length, 11);
for (const id of retroFormats(0)) {
  assert.equal(formatById(id).id, id);
  assert.equal(allowed(id, true), true);
}
for (const id of ['lte800', 'lte450']) assert.equal(allowed(id, true), false);
assert.equal(new Set(BS_FORMATS.map(f => f.id)).size, BS_FORMATS.length);
assert.equal(new Set(SDR_BANDS.map(f => f.id)).size, SDR_BANDS.length);
for (const [lon, lat, land] of [
  [131.91, 43.13, true], [131.912, 43.109, false], // station / Golden Horn
  [131.86, 42.99, true], [131.887, 43.063, false], // Russky / Bosphorus
  [131.727, 42.965, true], [131.727, 42.916, true], // Popov / Reineke
]) {
  const p = cityCoord(lon, lat);
  assert.equal(isCityLand(p.x, p.y), land, `${lon}, ${lat}`);
}
const terrain = new CityTerrain(), p = cityCoord(131.91, 43.13);
for (const id of ['lte800', 'lte450', 'cdma450', 'gsm900', 'gsm1800']) {
  const s = {id, ...p, formatId:id, mastH:30, azimuth:0};
  const link = terrain.linkAt(s, {...p, y:p.y-.1});
  assert.equal(link.formatId, id);
  assert.ok(Number.isFinite(link.rsrp));
  const game = {state:{city:true,retro:!!formatById(id).retro,stations:[{...s,online:true}],measurePoint:{...p,y:p.y-.1},env:{}},terrain,spectrum:{centerMHz:formatById(id).rxMHz}};
  const signal = Game.prototype.getRadioScenario.call(game).signals[0];
  assert.equal(signal.kind, id.startsWith('gsm') ? 'gsm' : id.startsWith('cdma') ? 'cdma' : 'lte');
}
console.log('New regional standards, halfway lock, SDR and detailed shoreline checks passed');

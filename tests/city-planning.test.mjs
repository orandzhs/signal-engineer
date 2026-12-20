import {approveStationTemplate,templateDraft,TEMPLATE_PARTS,TEMPLATE_CABLES} from '../src/station-template.js';
import assert from 'node:assert/strict';
import { CityTerrain, cityCoord, cityGeo, cityCost, cityCostTotal, isCityLand } from '../src/city.js';
globalThis.document = { addEventListener() {} };
const { Game } = await import('../src/game.js');

const spots = [
  cityCoord(131.885, 43.115), // centre
  cityCoord(131.91, 43.13), // Pervaya Rechka
  cityCoord(131.94, 43.16), // Vtoraya Rechka
  cityCoord(131.86, 42.99), // Russky Island
];
for (const pt of spots) assert.equal(isCityLand(pt.x, pt.y), true);
const sea = cityCoord(131.78, 43.15);
assert.equal(isCityLand(sea.x, sea.y), false);
const geo = cityGeo(spots[1].x, spots[1].y);
assert.ok(Math.abs(geo.lon - 131.91) < 1e-8 && Math.abs(geo.lat - 43.13) < 1e-8);
const terrain = new CityTerrain();
const station = { id: 'bs1', name: 'БС-1', ...spots[1], mastH: 30, formatId: 'lte1800', freqMHz: 1800, powerDbm: 46, azimuth: 0 };
assert.equal(cityCostTotal(station), 355000);
assert.equal(cityCost({ ...station, mastH: 40 }).tower - cityCost(station).tower, 30000);
assert.equal(cityCostTotal({ ...station, formatId: 'nr3500' }), 385000);
const empty = terrain.evaluate([], { weather: 'clear' });
const ev = terrain.evaluate([station], { weather: 'clear' });
assert.equal(empty.covPct, 0);
assert.ok(ev.covPct > 0);
// With the stricter quality reserve, a single site may round to 0.00%
// high-quality area on the whole-region denominator.
assert.ok(ev.qualPct >= 0 && ev.qualPct <= ev.covPct);
assert.ok(terrain.linkAt(station, spots[1], {}).rsrp > terrain.linkAt(station, spots[3], {}).rsrp);
assert.equal(station.backhaul.ok, true);
const assembled=templateDraft();assembled.parts=TEMPLATE_PARTS.map(p=>p.id);assembled.cables=TEMPLATE_CABLES.map(p=>p.id);
const model = {
  state: { stationTemplate:approveStationTemplate(assembled),city: true, regionStage: 3, regionLegacyCredit: 0, mapTool: 'place', stations: [], maxStations: 40, nextFormatId: 'lte1800' },
  terrain,
  mapView: { pick: (x, y) => ({ type: 'ground', wx: x, wy: y }) },
  makeStation(x, y, opts) { return { id: `bs${this.state.stations.length + 1}`, name: 'test', x, y, formatId: opts.formatId, mastH: opts.mastH }; },
  recompute() { this.state.evalRes = terrain.evaluate(this.state.stations); },
  spent() { return this.state.stations.reduce((sum, s) => sum + cityCostTotal(s), 0); },
  log() {}, say() {}, renderTools() {},
};
Game.prototype._handleCityClick.call(model, spots[3].x, spots[3].y);
assert.equal(model.state.stations.length, 1);
assert.equal(model.state.stations[0].x, spots[3].x);
model.state.mapTool = 'measure';
Game.prototype._handleCityClick.call(model, spots[2].x, spots[2].y);
assert.equal(model.state.stations.length, 1);
assert.equal(model.state.measurePoint.x, spots[2].x);
console.log('City planning, estimates, and placement checks passed');

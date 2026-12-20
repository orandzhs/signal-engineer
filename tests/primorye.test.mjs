import assert from 'node:assert/strict';
import test from 'node:test';
import { CITY_BOUNDS, CITY_NX, CITY_STEP, CityTerrain, cityCoord } from '../src/city.js';
import { MapView, regionalHeatColor } from '../src/mapview.js';
import { sectorGain } from '../src/terrain.js';

const terrain = new CityTerrain();
const site = () => ({ id: 'a', ...cityCoord(131.91, 43.13), mastH: 30, formatId: 'umts2100', powerDbm:49, azimuth: 0 });
const altitude = (lon, lat) => {
  const { x, y } = cityCoord(lon, lat);
  return terrain.height(x, y);
};
const cell = (ev, { x, y }) => ev.grid[Math.floor((y - CITY_BOUNDS.minY) / CITY_STEP) * CITY_NX
  + Math.floor((x - CITY_BOUNDS.minX) / CITY_STEP)];

// Actual centres of two 250 m OSM land cells at similar distances from the site.
const clear = { x: 5.225, y: 2.925 };
const shadow = { x: 2.475, y: -0.075 };

test('SRTM heights align with the existing Primorye projection and shoreline', () => {
  assert.ok(terrain.landCount*CITY_STEP**2>160000 && terrain.landCount*CITY_STEP**2<180000);
  assert.equal(altitude(131.78, 43.15), 0); // Amur Bay
  assert.ok(Math.abs(altitude(131.91, 43.13) - 36) < 2); // Pervaya Rechka
  assert.ok(Math.abs(altitude(131.86, 42.99) - 100) < 2); // Russky Island
  assert.ok(Math.abs(altitude(131.951, 43.797) - 28) < 2); // Ussuriysk
  assert.ok(Math.abs(altitude(132.97, 43.08) - 924) < 2); // eastern hills
  assert.equal(terrain.height(CITY_BOUNDS.maxX + 1, 0), 0);
});

test('a ridge breaks reception: heatmap, exact measurement and profile agree', () => {
  const bs = site(), ev = terrain.evaluate([bs]);
  const a = cell(ev, clear), b = cell(ev, shadow);
  assert.ok(Math.abs(a.link.dKm - b.link.dKm) < 0.5);
  assert.ok(a.link.los && !b.link.los);
  assert.equal(a.link.diffLoss, 0);
  assert.ok(b.link.diffLoss > 20 && b.rsrp + b.link.diffLoss > b.link.minRsrp);
  assert.equal(a.status, 'good');
  assert.equal(b.status, 'weak');
  assert.ok(regionalHeatColor(a, 'coverage'));
  assert.equal(regionalHeatColor(b, 'coverage'), null);
  const measured = terrain.measureAt([bs], shadow);
  assert.ok(Math.abs(b.rsrp - measured.rsrp) < 1e-8);
  const p = terrain.profile(bs, shadow.x, shadow.y);
  assert.equal(p.blocked, true);
  assert.equal(p.tr.diffLoss, measured.link.diffLoss);
  assert.equal(p.ha, p.pts[0].h + bs.mastH);
  assert.equal(p.hb, p.pts.at(-1).h + 1.6);
  assert.equal(p.maxObs, Math.max(...p.pts.map(pt => pt.h - pt.ray)));
  assert.ok(p.obsKm > 0 && p.obsKm < p.dKm);
});

test('mast, frequency and Fresnel clearance change the path, including on long baselines', () => {
  const bs = site(), rx = { x: 2.475, y: -1.575 };
  const low = cell(terrain.evaluate([bs]), rx).link;
  bs.mastH = 40;
  const high = cell(terrain.evaluate([bs]), rx).link;
  assert.ok(!low.los && high.los);
  assert.ok(high.diffLoss > 0 && high.diffLoss < low.diffLoss);
  assert.ok(high.rsrp > low.rsrp);
  bs.formatId = 'nr3500';
  const nr = cell(terrain.evaluate([bs]), rx).link;
  assert.ok(nr.fspl > high.fspl);
  assert.equal(nr.formatId, bs.formatId);
  const far = cityCoord(131.951, 43.797);
  const p = terrain.profile(bs, far.x, far.y);
  assert.ok(p.pts[Math.floor(p.pts.length / 2)].ray < (p.ha + p.hb) / 2 - 70);
  assert.equal(p.tr.diffLoss, terrain.linkAt(bs, far).diffLoss);
});

test('a full turn restores coverage; changing azimuth affects only the antenna gain', () => {
  const bs = site();
  const initial = terrain.evaluate([bs]);
  bs.azimuth = 45;
  const turned = terrain.evaluate([bs]);
  assert.equal(cell(initial, clear).status, 'good');
  assert.equal(cell(turned, clear).status, 'weak');
  assert.equal(cell(turned, shadow).link.diffLoss, cell(initial, shadow).link.diffLoss);
  assert.notEqual(cell(turned, clear).link.gh, cell(initial, clear).link.gh);
  bs.azimuth = 360;
  const restored = terrain.evaluate([bs]);
  assert.equal(restored.coveredKm2, initial.coveredKm2);
  for (const i of initial.indices) assert.ok(Math.abs(restored.grid[i].rsrp - initial.grid[i].rsrp) < 1e-9);
  // Identical panels, offset by 120°, rotate as a single array about north.
  for (const bearing of [0, 120, 240, 360]) assert.equal(Math.abs(sectorGain(bearing, 0)), 0);
  assert.ok(sectorGain(60, 0) < -10);
});

test('cached rotation and weather updates match a fresh same-band network calculation', () => {
  const a = site(), b = { ...site(), id: 'b', x: 2.55 };
  terrain.evaluate([a, b]);
  a.azimuth = 315;
  const rotated = terrain.evaluate([a, b]);
  assert.ok(cell(rotated, clear).sinr < terrain.measureAt([a], clear).sinr);
  assert.ok(Math.abs(cell(rotated, clear).sinr - terrain.measureAt([a, b], clear).sinr) < 1e-8);
  const rainy = terrain.evaluate([a, b], { weather: 'rain' });
  assert.ok(cell(rainy, clear).rsrp < cell(rotated, clear).rsrp);
  const fresh = terrain.evaluate([{ ...a }, { ...b }], { weather: 'rain' });
  assert.equal(rainy.coveredKm2, fresh.coveredKm2);
  assert.equal(rainy.qualPct, fresh.qualPct);
  for (const i of fresh.indices) assert.equal(rainy.grid[i].sinr, fresh.grid[i].sinr);
});

test('regional sector handles remain selectable through north and across zoom levels', () => {
  const bs = { ...site(), azimuth: 359 };
  const state = { city: true, stations: [bs], selectedBsId: bs.id };
  const view = Object.create(MapView.prototype);
  view.center = { x: bs.x, y: bs.y };
  for (const zoom of [0.025, 1, 4]) {
    view.zoom = zoom;
    view.layout(900, 640);
    const knobs = view.sectorHandles(bs);
    assert.deepEqual(knobs.map(k => k.az), [359, 119, 239]);
    for (const k of knobs) {
      const hit = view.pick(k.x, k.y, state);
      assert.equal(hit.type, 'sector');
      assert.equal(hit.i, k.i);
      assert.equal(hit.station, bs);
    }
  }
});

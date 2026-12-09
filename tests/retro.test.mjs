import assert from 'node:assert/strict';
import { BS_FORMATS, formatById } from '../src/data.js';
import { TerrainModel, WORLD } from '../src/terrain.js';

assert.equal(WORLD.w, 8);
assert.equal(WORLD.h, 6);
assert.equal(WORLD.w / WORLD.nx, WORLD.h / WORLD.ny);
for (const id of ['damps', 'nmt450', 'dect', 'cdmaone']) {
  const f = formatById(id);
  assert.equal(f.id, id);
  assert.equal(f.retro, true);
  assert.equal(f.voiceOnly, true);
}
assert.equal(BS_FORMATS.filter(f => f.retro).length, 4);
const terrain = new TerrainModel();
const station = { id: 'test', x: 2, y: 2, mastH: 30, azimuth: 0, tilt: 4, powerDbm: 46, formatId: 'dect', freqMHz: 1900 };
const near = terrain.linkAt(station, { x: 2.1, y: 2, indoor: 0 }, { weather: 'clear' });
const far = terrain.linkAt(station, { x: 3.5, y: 2, indoor: 0 }, { weather: 'clear' });
assert.ok(far.rsrp < near.rsrp - 40, 'DECT must have short range');
console.log('Retro formats and map checks passed');

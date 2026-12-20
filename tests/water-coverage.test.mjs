import test from 'node:test';
import assert from 'node:assert/strict';
import {MapView} from '../src/mapview.js';
import {readFileSync} from 'node:fs';
test('water visibility filters display only, with separate cached masks for both RF grids',()=>{
 let calls=0;
 const view=Object.assign(Object.create(MapView.prototype),{terrain:{isWater(x){calls++;return x>0;}}});
 assert.equal(view._coverageCellVisible(1,10,0),true);assert.equal(calls,0);
 view.showWaterCoverage=false;
 assert.equal(view._coverageCellVisible(1,10,0),false);
 assert.equal(view._coverageCellVisible(2,-10,0),true);
 assert.equal(view._coverageCellVisible(1,10,0),false);assert.equal(calls,2);
 assert.equal(view._coverageCellVisible(1,-10,0,true),true);assert.equal(calls,3);
 view.showWaterCoverage=true;assert.equal(view._coverageCellVisible(1,10,0),true);
 view.showWaterCoverage=false;assert.equal(view._coverageCellVisible(1,10,0),false);assert.equal(calls,3);
});
test('water display preference is available in settings and restored across launches',()=>{
 const game=readFileSync(new URL('../src/game.js',import.meta.url),'utf8');
 const menu=readFileSync(new URL('../src/start-screen.js',import.meta.url),'utf8');
 assert.ok(game.includes("storage.get('efir_show_water_coverage',true)"));
 assert.ok(menu.includes("storage.set('efir_show_water_coverage'"));
 assert.ok(menu.includes('Показывать покрытие на воде'));
});

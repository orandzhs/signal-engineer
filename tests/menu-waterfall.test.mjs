import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
test('menu waterfall seeds history and streams from one continuous local clock',()=>{
 const source=readFileSync(new URL('../src/start-screen.js',import.meta.url),'utf8');
 assert.ok(source.includes('this.waterfallTime = 0;'));
 assert.ok(source.includes('this._writeRow(r, -r / 12, true)'));
 assert.ok(source.includes('this.waterfallTime += step;'));
 assert.ok(source.includes('this._writeRow(0, this.waterfallTime, false)'));
 assert.ok(!source.includes('fill ? row * 0.'));
 assert.ok(!source.includes('this.rowIndex++ % 30'));
});

test('backdrop uses higher resolution samples and high-quality scaling',()=>{
 const source=readFileSync(new URL('../src/start-screen.js',import.meta.url),'utf8');
 assert.ok(source.includes('this.bw = 768; this.bh = 240;'));
 assert.ok(source.includes("ctx.imageSmoothingQuality = 'high'"));
 assert.ok(source.includes('c.w * sampleScale'));
});

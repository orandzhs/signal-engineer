import {test} from 'node:test';
import assert from 'node:assert/strict';
import {SpectrumEngine} from '../src/spectrum.js';
import {readFileSync} from 'node:fs';
test('SPAN supports narrow high-frequency channels without altering RX bandwidth',()=>{
 const s=new SpectrumEngine(()=>({signals:[],noiseDbm:-110}));
 const bw=s.bwMHz;
 s.setSpan(.025);assert.equal(s.spanMHz,.025);assert.equal(s.bwMHz,bw);
 s.zoom(.72);assert.ok(s.spanMHz<.025);
 s.setSpan(.0001);assert.equal(s.spanMHz,.01);
 s.setSpan(200);assert.equal(s.spanMHz,100);
 s.setSpan(NaN);assert.equal(s.spanMHz,100);
 assert.ok(Number.isFinite(s.centerMHz));
});
test('CRT has a single global click-through overlay and persisted toggle',()=>{
 const css=readFileSync(new URL('../src/styles.css',import.meta.url),'utf8');
 const js=readFileSync(new URL('../src/start-screen.js',import.meta.url),'utf8');
 assert.match(css,/body\.crt-enabled::after\s*\{[^}]*pointer-events:none/);
 assert.ok(!css.includes('.start-screen::after {'));
 assert.ok(js.includes("document.body.classList.toggle('crt-enabled',this.crt)"));
 assert.ok(js.includes("storage.set('efir_crt', this.crt)"));
});

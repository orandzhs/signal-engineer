import {test} from 'node:test';
import assert from 'node:assert/strict';
import {reliefContours,ReliefLayer} from '../src/relief.js';
import {CONTEXT_DEM,contextElevation,hasContextElevation} from '../src/context-elevation.js';
import {CONTEXT_GEO_BOUNDS} from '../src/region-geography.js';
class TestPath {constructor(){this.segments=[];}moveTo(x,y){this.segments.push([x,y]);}lineTo(x,y){this.segments.push([x,y]);}rect(){}}
globalThis.Path2D=TestPath;
test('context contours use context raster width, not the southern SRTM stride',()=>{
 const grid=new Uint16Array([0,100,200,0,100,200,0,100,200]);
 const lines=reliefContours(grid,50,0,0,2,2,3);
 assert.ok(lines.minor.segments.length>0);
 for(const p of [...lines.minor.segments,...lines.major.segments]){
  assert.ok(p.every(Number.isFinite));assert.ok(p[0]>=0&&p[0]<=2&&p[1]>=0&&p[1]<=2);
 }
});
test('real regional elevation grid spans every corner of the overview',()=>{
 for(const lon of [CONTEXT_GEO_BOUNDS.west,CONTEXT_GEO_BOUNDS.east])for(const lat of [CONTEXT_GEO_BOUNDS.south,CONTEXT_GEO_BOUNDS.north])assert.ok(hasContextElevation(lon,lat));
 assert.equal(contextElevation(137,47),1237);
 assert.equal(contextElevation(142.5,47),470);
 assert.equal(CONTEXT_DEM.stepDeg,1/6);
});
test('regional detail draws contours for neighbours and caches them across map redraws',()=>{
 const layer={contextShade:{},contextContours:new Map()};let strokes=0,clips=0;
 const ctx={save(){},restore(){},drawImage(){},translate(){},scale(){},clip(){clips++;},stroke(path){assert.ok(path instanceof TestPath);strokes++;}};
 const view={box:{s:1}};
 ReliefLayer.prototype.drawContext.call(layer,ctx,view,true);
 assert.equal(strokes,2);assert.equal(clips,0);assert.equal(layer.contextInterval,500);
 const lines=layer.contextContours.get(500);assert.ok(lines.minor.segments.length>0);
 ReliefLayer.prototype.drawContext.call(layer,ctx,view,true,true);
 assert.equal(clips,1);assert.equal(layer.contextContours.get(500),lines);
});

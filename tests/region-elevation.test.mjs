import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {REGION_DEM,REGION_DEM_TILES,regionalTile,regionalElevation,regionalElevationGrid} from '../src/region-elevation.js';
import {cityCoord,isPrimorye} from '../src/region-geography.js';
import {CityTerrain} from '../src/city.js';
import {ReliefLayer} from '../src/relief.js';

test('detailed SRTM tiles cover all Primorye, including the northernmost part',()=>{
 assert.equal(REGION_DEM_TILES.length,38);assert.equal(REGION_DEM.n,721);
 assert.equal(REGION_DEM.stepDeg,1/720);
 for(let lon=130.35;lon<139.3;lon+=.09)for(let lat=42.2;lat<48.7;lat+=.09){
  const p=cityCoord(lon,lat);
  if(isPrimorye(p.x,p.y))assert.ok(regionalTile(lon,lat),`${lon}, ${lat}`);
 }
 assert.equal(regionalElevation(142.5,47),null); // neighbouring Sakhalin keeps ETOPO
});
test('decoded northern heights match original SRTM nodes, not interpolated ETOPO',()=>{
 for(const [lon,lat,metres] of [[135.5,46.5,342],[138.5,47.5,526],[138.25,48.25,715],[136.5,45.5,600]]){
  assert.ok(Math.abs(regionalElevation(lon,lat)-metres)<=1);
  const tile=regionalTile(lon,lat);
  assert.equal(regionalElevationGrid(tile),regionalElevationGrid(tile));
 }
 const t=new CityTerrain(),p=cityCoord(135.5,46.5);
 assert.ok(t.hasDetailedElevation(p.x,p.y));assert.match(t.elevationSource(p.x,p.y),/SRTM/);
 assert.equal(t.height(p.x,p.y),regionalElevation(135.5,46.5));
 const edgeA=regionalElevation(135-1e-8,46.5),edgeB=regionalElevation(135+1e-8,46.5);
 assert.ok(Math.abs(edgeA-edgeB)<.1);
});
test('northern relief renders cached real tiles and viewport-limited contour paths',()=>{
 const previousDocument=globalThis.document,previousPath=globalThis.Path2D;
 class Path{moveTo(){}lineTo(){}rect(){}}
 let allocations=0,images=0,strokes=0;
 globalThis.Path2D=Path;
 globalThis.document={createElement(){allocations++;return {getContext(){return {createImageData(w,h){return {data:new Uint8ClampedArray(w*h*4)};},putImageData(){}};}};}};
 try{
  const layer={},origin=cityCoord(135.49,46.51),view={box:{s:25},viewport:{w:100,h:100},toWorld(x,y){return {x:origin.x+x/25,y:origin.y+y/25};}};
  const ctx={save(){},restore(){},translate(){},scale(){},clip(){},drawImage(){images++;},stroke(){strokes++;}};
  ReliefLayer.prototype.drawRegional.call(layer,ctx,view,true);
  assert.equal(images,1);assert.equal(strokes,2);assert.equal(allocations,1);
  assert.ok(layer.regionalPeaks.size>0);
  const firstLines=[...layer.regionalLines.values()][0];
  ReliefLayer.prototype.drawRegional.call(layer,ctx,view,true);
  assert.equal(allocations,1);assert.equal([...layer.regionalLines.values()][0],firstLines);
 }finally{globalThis.document=previousDocument;globalThis.Path2D=previousPath;}
});
test('title panels share a neutral background and registered bottom-anchored photo crop',()=>{
 const css=readFileSync(new URL('../src/styles.css',import.meta.url),'utf8');
 assert.match(css,/\.start-screen \.st-analyzer\s*\{\s*background:var\(--bg-0\)/);
 assert.match(css,/\.start-screen \.start-main\s*\{\s*align-items:end/);
 assert.match(css,/\.start-screen \.start-landscape,\s*\.start-screen \.start-foreground\s*\{ object-position:center bottom/);
});

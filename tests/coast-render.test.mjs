import test from 'node:test';
import assert from 'node:assert/strict';
import {MapView,drawDetailedCoast} from '../src/mapview.js';
import {CITY_LAND} from '../src/city-map-data.js';
import {cityCoord,isCityLand} from '../src/city.js';
test('map builds a separate detailed OSM coast instead of using political land outlines',()=>{
 const old=globalThis.Path2D;
 globalThis.Path2D=class{constructor(){this.rings=0;this.segments=[];}moveTo(x,y){this.rings++;this.last=[x,y];}lineTo(x,y){this.segments.push([this.last,[x,y]]);this.last=[x,y];}closePath(){}};
 try{
  const view=Object.create(MapView.prototype);view._buildCityPaths();
  assert.notEqual(view.cityLandPath,view.cityCoastPath);
  const bounds=view.cityCoastBounds;
  for(const [a,b] of view.cityCoastOutline.segments){
   for(const [axis,value] of [[0,bounds.minX],[0,bounds.maxX],[1,bounds.minY],[1,bounds.maxY]])
    assert.ok(!(Math.abs(a[axis]-value)<.0001&&Math.abs(b[axis]-value)<.0001));
  }
  assert.equal(view.cityCoastPath.rings,CITY_LAND.flat().length);
  const p=cityCoord(131.89,43.07),b=view.cityCoastBounds;
  assert.ok(p.x>b.minX&&p.x<b.maxX&&p.y>b.minY&&p.y<b.maxY);
 }finally{globalThis.Path2D=old;}
});
test('detailed coast clears coarse land before painting and clipping the OSM islands',()=>{
 const calls=[],ctx=new Proxy({}, {get:(_,key)=>(...args)=>calls.push([key,...args])});
 const path={},outline={},view={cityLandPath:{},cityCoastOutline:outline,cityCoastBounds:{minX:1,minY:2,maxX:30,maxY:40},cityCoastPath:path,box:{s:2},relief:{drawContext(){calls.push(['relief']);},drawRegional(){},draw(){}}};
 drawDetailedCoast(ctx,view,false);
 assert.ok(calls.findIndex(c=>c[0]==='fillRect')<calls.findIndex(c=>c[0]==='fill'));
 assert.ok(calls.some(c=>c[0]==='clip'&&c[1]===path&&c[2]==='evenodd'));
 assert.ok(calls.some(c=>c[0]==='stroke'&&c[1]===outline));
});
test('detailed shore keeps the Eastern Bosphorus and Golden Horn separate from land',()=>{
 for(const [lon,lat] of [[131.875,43.061],[131.886,43.104],[131.78,43.15]]){
  const p=cityCoord(lon,lat);assert.equal(isCityLand(p.x,p.y),false,`${lon},${lat}`);
 }
 for(const [lon,lat] of [[131.86,42.99],[131.91,43.13]]){
  const p=cityCoord(lon,lat);assert.equal(isCityLand(p.x,p.y),true);
 }
});

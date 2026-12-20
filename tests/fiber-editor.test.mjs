import {test} from 'node:test';
import assert from 'node:assert/strict';
import {appendFiberPoint,finishFiberDraft,undoFiberPoint,beginTrainingFiber,trainingFiberDone,fiberNodes,fiberRouteStats,beginFiberRoute} from '../src/fiber-editor.js';
import {cityCoord,CityTerrain} from '../src/city.js';
import {transportStatus} from '../src/infrastructure.js';
import {readFileSync} from 'node:fs';
const makeState=()=>{
 const a=cityCoord(131.885,43.115),b=cityCoord(131.91,43.13);
 return {city:true,stations:[{id:'target',name:'БС',...b,mastH:30,formatId:'lte1800'}],
 infrastructure:{terminals:[],houses:[],links:[],enforce:true},
 infraDraft:{id:'fiber1',type:'fiber',from:'core',to:'target',points:[a]}};
};
test('fiber draft supports bends, undo keeps origin and completion connects exact endpoint',()=>{
 const st=makeState(),origin={...st.infraDraft.points[0]};
 appendFiberPoint(st,cityCoord(131.9,43.125));assert.equal(st.infraDraft.points.length,2);
 undoFiberPoint(st);undoFiberPoint(st);assert.deepEqual(st.infraDraft.points,[origin]);
 appendFiberPoint(st,cityCoord(131.9,43.12));
 const link=finishFiberDraft(st);
 assert.equal(st.infraDraft,null);assert.equal(st.infrastructure.links.length,1);
 assert.deepEqual(link.points.at(-1),{x:st.stations[0].x,y:st.stations[0].y});
 assert.equal(link.points.length,3);
 assert.ok(transportStatus(st,{}).reached.has('target'));
});
test('invalid endpoint does not discard or partially commit fiber project',()=>{
 const st=makeState();st.stations=[];
 assert.throws(()=>finishFiberDraft(st),/узел удалён/);
 assert.ok(st.infraDraft);assert.equal(st.infrastructure.links.length,0);
 assert.throws(()=>appendFiberPoint(st,{x:NaN,y:0}));
});
test('existing radio/TV radiate without cellular backhaul but still need power',()=>{
 const terrain=new CityTerrain(),p=cityCoord(131.91,43.13);
 const fm={id:'fm',...p,formatId:'bc-fm',powerDbm:60,mastH:60,azimuth:0,tilt:0};
 const cell={id:'cell',...p,formatId:'lte1800',mastH:30,azimuth:0};
 terrain.evaluate([fm,cell],{transportIds:[]});
 assert.equal(fm.online,true);assert.equal(cell.online,false);
 assert.equal(fm.backhaul.type,'local-programme');
 assert.ok(terrain.measureAt([fm],{x:p.x+.5,y:p.y},{}).link);
 terrain.evaluate([fm],{transportIds:[],powerOutageIds:['fm']});assert.equal(fm.online,false);
 terrain.evaluate([fm],{transportIds:[],thermalOutageIds:['fm']});assert.equal(fm.online,false);
});
test('fiber editor exposes map controls and shares completion with the infrastructure dialog',()=>{
 const game=readFileSync(new URL('../src/game.js',import.meta.url),'utf8');
 const ui=readFileSync(new URL('../src/infrastructure-ui.js',import.meta.url),'utf8');
 for(const control of ['data-fiber-finish','data-fiber-undo','data-fiber-cancel'])assert.ok(game.includes(control));
 assert.ok(game.includes('appendFiberPoint(st,point)'));
 assert.ok(game.includes('finishFiberDraft(st,this.terrain)'));
 assert.ok(ui.includes('finishFiberDraft(st,game.terrain)'));
 const map=readFileSync(new URL('../src/mapview.js',import.meta.url),'utf8');
 assert.ok(map.includes('this.fiberGeometry'));
 assert.ok(map.includes('До узла · всего ≈'));
});

test('second-stage fiber practice requires a bend and connects the selected station',()=>{
 const st={missionId:'m2',stations:[{id:'bs1',name:'БС 1',x:3,y:2}]};
 assert.equal(trainingFiberDone(st),false);
 assert.throws(()=>beginTrainingFiber(st,'missing'),/БС/);
 const draft=beginTrainingFiber(st,'bs1');
 assert.equal(fiberNodes(st)[0].id,'core');
 assert.deepEqual(draft.points,[{x:.52,y:2.52}]);
 assert.throws(()=>finishFiberDraft(st),/изгиб/);
 appendFiberPoint(st,{x:2,y:3});
 const link=finishFiberDraft(st);
 assert.equal(trainingFiberDone(st),true);
 assert.deepEqual(link.points.at(-1),{x:3,y:2});
 assert.equal(st.stations[0].forceType,'fiber');
 assert.deepEqual(st.stations[0].trainingFiberPath,link.points);
 assert.equal(trainingFiberDone(JSON.parse(JSON.stringify(st))),true);
 beginTrainingFiber(st,'bs1');appendFiberPoint(st,{x:1,y:1});finishFiberDraft(st);
 assert.equal(st.infrastructure.links.length,1);
 st.stations=[];assert.equal(trainingFiberDone(st),false);
});
test('local fiber preview samples the training terrain instead of the regional coastline',()=>{
 const stats=fiberRouteStats([{x:0,y:0},{x:2,y:0}],{isWater:x=>x>1});
 assert.equal(stats.km,2);assert.equal(stats.waterKm,1);assert.equal(stats.landKm,1);
});

test('direct fiber drawing works in modern, retro, broadcast and full sandbox modes',()=>{
 for(const mode of [{},{retro:true},{broadcast:true},{fullSandbox:true}]){
  const st={...makeState(),...mode,infraDraft:null};
  const draft=beginFiberRoute(st,'core','target',{deployment:'underground'});
  assert.equal(draft.deployment,'underground');assert.equal(draft.points.length,1);
  assert.throws(()=>beginFiberRoute(st,'core','target'),/текущую/);
  const origin={...draft.points[0]};
  appendFiberPoint(st,cityCoord(131.9,43.125));undoFiberPoint(st);
  assert.deepEqual(st.infraDraft.points,[origin]);
  const link=finishFiberDraft(st);assert.equal(link.points.length,2);
  const transport=transportStatus(st,new CityTerrain());
  assert.equal(transport.reached.has('target'),true);
  assert.equal(st.infraDraft,null);
 }
});
test('quick routing validates endpoints and supports station-to-station and house connections',()=>{
 const st={...makeState(),infraDraft:null};
 assert.throws(()=>beginFiberRoute(st,'core','core'),/разные/);
 assert.throws(()=>beginFiberRoute(st,'core','deleted'),/существующие/);
 st.infrastructure.houses.push({id:'house1',name:'Дом',...cityCoord(131.905,43.12)});
 beginFiberRoute(st,'target','house1');const link=finishFiberDraft(st);
 assert.equal(link.from,'target');assert.equal(link.to,'house1');
 assert.equal(transportStatus(st,new CityTerrain()).reached.has('house1'),false);
 beginFiberRoute(st,'core','target');finishFiberDraft(st);
 assert.equal(transportStatus(st,new CityTerrain()).reached.has('house1'),true);
 beginFiberRoute(st,'target','house1');st.stations=[];
 assert.throws(()=>finishFiberDraft(st),/Начальный узел/);
 assert.ok(st.infraDraft);
});
test('regular local sandbox routes also become the actual station backhaul',()=>{
 const st={missionId:'sandbox',stations:[{id:'local',x:3,y:2}]};
 beginFiberRoute(st,'core','local');appendFiberPoint(st,{x:2,y:1});
 const link=finishFiberDraft(st);
 assert.equal(st.stations[0].forceType,'fiber');
 assert.deepEqual(st.stations[0].trainingFiberPath,link.points);
});
test('quick fiber tool frames both endpoints instead of leaving tiny targets on the overview',async()=>{
 const {MapView}=await import('../src/mapview.js');
 const view=Object.create(MapView.prototype);view.viewport={w:1000,h:600};view.minZoom=.001;
 const points=[{x:.3,y:4.5},{x:2.3,y:2.9}];
 view.frameFiberRoute(points);
 for(const point of points){const p=view.toScreen(point.x,point.y);assert.ok(p.x>50&&p.x<950);assert.ok(p.y>100&&p.y<550);}
 const a=view.toScreen(points[0].x,points[0].y),b=view.toScreen(points[1].x,points[1].y);
 assert.ok(Math.hypot(a.x-b.x,a.y-b.y)>100);
});

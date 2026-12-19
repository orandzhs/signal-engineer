import {test} from 'node:test';
import assert from 'node:assert/strict';
import {appendFiberPoint,finishFiberDraft,undoFiberPoint} from '../src/fiber-editor.js';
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
 assert.ok(game.includes('finishFiberDraft(st)'));
 assert.ok(ui.includes('finishFiberDraft(st)'));
 const map=readFileSync(new URL('../src/mapview.js',import.meta.url),'utf8');
 assert.ok(map.includes('this.fiberGeometry'));
 assert.ok(map.includes('До узла · всего ≈'));
});

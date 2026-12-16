import {test} from 'node:test';
import assert from 'node:assert/strict';
import {syncCellularSites,isCellularFormat,cellularSiteEdges} from '../src/cellular-site.js';
import {cityCost,cityCostTotal} from '../src/city.js';
import {transportStatus,emptyInfrastructure} from '../src/infrastructure.js';
test('co-sited cellular equipment pays radio and installation but not site construction',()=>{
 for(const id of ['gsm900','gsm1800','nmt450','cdma450','umts2100','lte450','lte800','lte1800','nr3500']){
 const station={formatId:id,mastH:40},hosted={...station,cellularHostId:'host'};
 const cost=cityCost(hosted);assert.equal(cost.tower,0);assert.equal(cost.power,0);assert.equal(cost.backhaul,0);
 assert.ok(cost.radio>0&&cost.commissioning>0);assert.ok(cityCostTotal(hosted)<cityCostTotal(station));
 assert.equal(cityCostTotal(station)-cityCostTotal(hosted),305000);
 }
 assert.ok(!isCellularFormat('bc-fm'));assert.ok(!isCellularFormat('wifi2400'));assert.ok(!isCellularFormat('dect'));
});
test('shared geometry follows host but preserves individual azimuth and modulation',()=>{
 const h={id:'h',formatId:'lte800',x:2,y:3,mastH:40},g={id:'g',formatId:'gsm900',cellularHostId:'h',x:0,y:0,mastH:30,azimuth:120,modulation:'auto'};
 syncCellularSites([h,g]);assert.equal(g.x,2);assert.equal(g.y,3);assert.equal(g.mastH,40);assert.equal(g.azimuth,120);
 assert.deepEqual(cellularSiteEdges([h,g]),[['h','g']]);
 syncCellularSites([g]);assert.equal(g.cellularHostId,undefined);
});
test('shared transport reaches every module, only when a real core path exists',()=>{
 const host={id:'h',formatId:'lte800',x:2,y:3,mastH:40},guest={id:'g',formatId:'gsm900',cellularHostId:'h',x:2,y:3};
 const st={stations:[host,guest],env:{},infrastructure:emptyInfrastructure()};
 const terrain={};
 assert.ok(!transportStatus(st,terrain).reached.has('g'));
 st.infrastructure.links=[{id:'f',type:'fiber',from:'core',to:'h',points:[]}];
 let status=transportStatus(st,terrain);assert.ok(status.reached.has('g')&&status.reached.has('h'));
 st.infrastructure.links[0].to='g';status=transportStatus(st,terrain);assert.ok(status.reached.has('g')&&status.reached.has('h'));
 const restored=JSON.parse(JSON.stringify(st));assert.deepEqual(cellularSiteEdges(restored.stations),[['h','g']]);
});

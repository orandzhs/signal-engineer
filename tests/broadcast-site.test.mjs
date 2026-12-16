import {test} from 'node:test';
import assert from 'node:assert/strict';
import {canShareBroadcastSite,siteFormatAllowed,normalizeRds,rdsDescription} from '../src/broadcast-site.js';
test('shared-site directional compatibility and isolated longwave',()=>{
 for(const host of ['bc-fm','bc-dabplus','bc-pal','bc-dvbt2','bc-mw-am','bc-sw-drm'])for(const guest of ['bc-fm','bc-dabplus','bc-secam','bc-dvbt2'])assert.ok(canShareBroadcastSite(host,guest));
 for(const host of ['bc-fm','bc-dabplus','bc-pal'])for(const guest of ['bc-mw-am','bc-sw-am','bc-lw-am'])assert.ok(!canShareBroadcastSite(host,guest));
 for(const other of ['bc-fm','bc-mw-am','bc-sw-am','bc-lw-am']){
 assert.ok(!canShareBroadcastSite('bc-lw-am',other));assert.ok(!canShareBroadcastSite(other,'bc-lw-am'));
 }
});
test('format changes cannot invalidate a shared site',()=>{
 const host={id:'h',formatId:'bc-sw-am'},guest={id:'g',siteHostId:'h',formatId:'bc-fm'},all=[host,guest];
 assert.ok(!siteFormatAllowed(all,host,'bc-lw-am'));
 assert.ok(!siteFormatAllowed(all,guest,'bc-sw-am'));
 assert.ok(siteFormatAllowed(all,guest,'bc-pal'));
 assert.ok(!siteFormatAllowed([guest],guest,'bc-fm'));
});
test('RDS fields are bounded, validated and FM-only',()=>{
 const r=normalizeRds({enabled:true,ps:'LONG NAME 123',text:'x'.repeat(80),pi:'abcd',pty:31});
 assert.equal(r.ps.length,8);assert.equal(r.text.length,64);assert.equal(r.pi,'ABCD');
 assert.throws(()=>normalizeRds({pi:'bad!'}));assert.throws(()=>normalizeRds({pty:32}));
 assert.match(rdsDescription({formatId:'bc-fm',rds:r}),/PI ABCD/);
 assert.equal(rdsDescription({formatId:'bc-pal',rds:r}),'');
 assert.equal(rdsDescription({formatId:'bc-fm',rds:{enabled:false}}),'');
 const restored=JSON.parse(JSON.stringify({id:'g',siteHostId:'h',rds:r}));assert.deepEqual(restored.rds,r);assert.equal(restored.siteHostId,'h');
});

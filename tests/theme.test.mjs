import {test} from 'node:test';
import assert from 'node:assert/strict';
import {ACCENTS,accentById,applyAccentTokens} from '../src/theme.js';
test('Gruvbox accents have unique identifiers and safe fallback for old preferences',()=>{
 assert.equal(new Set(ACCENTS.map(a=>a.id)).size,8);
 assert.equal(accentById('bad').id,'orange');
 assert.equal(accentById('white').color,'#e8edf2');
 assert.equal(accentById('orange').color,'#fe8019');
 assert.equal(accentById('yellow').color,'#fabd2f');
 for(const a of ACCENTS)assert.match(a.color,/^#[a-f0-9]{6}$/);
});
test('accent tokens are updated together without changing semantic status colors',()=>{
 const props={};applyAccentTokens({style:{setProperty:(k,v)=>props[k]=v}},'aqua');
 assert.equal(props['--accent'],'#8ec07c');
 assert.equal(props['--accent-soft'],'#8ec07c1f');
 assert.equal(props['--ok'],undefined);
});

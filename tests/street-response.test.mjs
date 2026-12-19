import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parseStreetResponse,downloadTownStreets,STREET_TOWNS,STREET_ENDPOINTS} from '../src/streets.js';
test('OSM parser accepts JSON with BOM, rejects HTTP errors, HTML/XML and truncated JSON clearly',async()=>{
 assert.deepEqual(await parseStreetResponse({ok:true,text:async()=> '\uFEFF {"elements":[]}'}),{elements:[]});
 for(const text of ['<html>Overloaded</html>','<?xml version="1.0"?>',''])await assert.rejects(parseStreetResponse({ok:true,text:async()=>text}),/не JSON/);
 await assert.rejects(parseStreetResponse({ok:true,text:async()=>'{"elements":['}),/обрезан/);
 await assert.rejects(parseStreetResponse({ok:false,status:429}),/HTTP 429/);
});
test('OSM downloader retries every endpoint on non-JSON replies',async()=>{
 const previous=globalThis.fetch,calls=[];
 globalThis.fetch=async url=>{calls.push(url);return {ok:true,text:async()=>'<html>Busy</html>'};};
 try{await assert.rejects(downloadTownStreets(STREET_TOWNS[0]),/не JSON/);assert.deepEqual(calls,STREET_ENDPOINTS);}finally{globalThis.fetch=previous;}
});

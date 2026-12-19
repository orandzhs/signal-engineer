import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
test('transport is live, regular dialogs pause, and shortcut blocking remains independent',async()=>{
 const previous=globalThis.document;let child=null;
 const root={get firstElementChild(){return child;},set innerHTML(value){child=null;},appendChild(value){child=value;},querySelector(){return child&&child.dataset.livePanel!=='true'?child:null;}};
 globalThis.document={addEventListener(){},getElementById(){return root;},createElement(){return {dataset:{},addEventListener(){},querySelectorAll(){return [];}};}};
 try{
 const {openModal,closeModal,isModalOpen,doesModalPauseGame}=await import('../src/ui.js');
 openModal({title:'Regular'});assert.ok(isModalOpen());assert.ok(doesModalPauseGame());
 openModal({title:'Transport',pausesGame:false,panelClass:'infrastructure-panel'});assert.ok(isModalOpen());assert.equal(doesModalPauseGame(),false);
 assert.equal(child.dataset.livePanel,'true');assert.match(child.innerHTML,/infrastructure-panel/);
 closeModal();assert.equal(isModalOpen(),false);assert.equal(doesModalPauseGame(),false);
 }finally{globalThis.document=previous;}
});
test('CRT refraction is optional and restrained; regional controls share training palette',()=>{
 const css=readFileSync(new URL('../src/styles.css',import.meta.url),'utf8');
 const html=readFileSync(new URL('../template.html',import.meta.url),'utf8');
 const game=readFileSync(new URL('../src/game.js',import.meta.url),'utf8');
 assert.match(css,/body\.crt-enabled \.app\s*\{ filter:url\(#crt-refraction\)/);
 assert.match(html,/<feDisplacementMap[^>]*scale="7"/);
 assert.match(css,/--control-bg:#191c20/);
 assert.ok(game.includes('const blocked = doesModalPauseGame() || st.finished || startOpen || document.hidden;'));
 assert.ok(game.includes('paused:paused||isModalOpen()'));
});
test('title menu has exactly four ordered entries; existing modes are nested under Play',()=>{
 const html=readFileSync(new URL('../template.html',import.meta.url),'utf8');
 const menu=html.match(/<nav id="start-main-menu"[\s\S]*?<\/nav>/)[0];
 const ids=[...menu.matchAll(/<button[^>]+id="([^"]+)"/g)].map(m=>m[1]);
 assert.deepEqual(ids,['start-main-play','start-settings-btn','start-pitch','start-exit']);
 for(const id of ids)assert.equal([...html.matchAll(new RegExp(`id="${id}"`,'g'))].length,1);
 assert.match(html,/id="start-play-options" class="st-main-menu st-play-menu hidden"/);
 assert.ok(html.indexOf('id="start-play-options"')<html.indexOf('id="start-city"'));
 const js=readFileSync(new URL('../src/start-screen.js',import.meta.url),'utf8');
 assert.ok(js.includes('this.game.saveSession(autoSlot(this.game.state))'));
 assert.ok(js.includes('window.close()'));assert.ok(js.includes('вкладку можно закрыть вручную'));
});
test('Play submenu has five reference entries, isolated mode selector and load-only action',()=>{
 const html=readFileSync(new URL('../template.html',import.meta.url),'utf8');
 const menu=html.match(/<nav id="start-play-options"[\s\S]*?<\/nav>/)[0];
 assert.deepEqual([...menu.matchAll(/<button[^>]+id="([^"]+)"/g)].map(m=>m[1]),['start-continue','start-new-game','start-load-game','start-training','start-play-back']);
 assert.match(html,/id="start-new-options" class="st-play-options hidden"/);
 const js=readFileSync(new URL('../src/start-screen.js',import.meta.url),'utf8');
 assert.ok(js.includes('this.game.openSaves({loadOnly:true})'));
 assert.ok(js.includes('cont.disabled=!st||!!st.finished'));
 assert.ok(js.includes("document.getElementById('start-main-menu').classList.toggle('hidden',show)"));
});
test('in-game hamburger opens shared menu; settings controls are preserved across modal replacement',()=>{
 const html=readFileSync(new URL('../template.html',import.meta.url),'utf8');
 const game=readFileSync(new URL('../src/game.js',import.meta.url),'utf8');
 const ui=readFileSync(new URL('../src/ui.js',import.meta.url),'utf8');
 const start=readFileSync(new URL('../src/start-screen.js',import.meta.url),'utf8');
 assert.match(html,/id="game-menu-btn"/);
 assert.match(html,/id="game-settings-home" class="hidden"/);
 assert.ok(game.includes("getElementById('game-menu-btn').addEventListener('click', () => this.showStartScreen())"));
 assert.ok(game.includes("if(e.key==='Escape'&&!isModalOpen()){e.preventDefault();this.showStartScreen();return;}"));
 assert.ok(ui.includes('if(controls&&home)home.appendChild(controls)'));
 assert.ok(start.includes("back.querySelector('[data-game-settings-mount]').appendChild(controls)"));
});

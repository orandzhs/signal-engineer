import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
test('transport is live, regular dialogs pause, and shortcut blocking remains independent',async()=>{
 const previous=globalThis.document;let child=null;
 const root={get firstElementChild(){return child;},set innerHTML(value){child=null;},appendChild(value){child=value;},querySelector(){return child&&child.dataset.livePanel!=='true'?child:null;}};
 globalThis.document={addEventListener(){},getElementById(id){return id==='modal-root'?root:null;},createElement(){return {dataset:{},addEventListener(){},querySelectorAll(){return [];}};}};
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
 assert.match(css,/--control-bg:#282828/);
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
 assert.ok(js.includes("panelClass:'play-menu-dialog'"));
});
test('in-game hamburger opens shared menu; settings controls are preserved across modal replacement',()=>{
 const html=readFileSync(new URL('../template.html',import.meta.url),'utf8');
 const game=readFileSync(new URL('../src/game.js',import.meta.url),'utf8');
 const ui=readFileSync(new URL('../src/ui.js',import.meta.url),'utf8');
 const start=readFileSync(new URL('../src/start-screen.js',import.meta.url),'utf8');
 assert.match(html,/id="game-menu-btn"/);
 assert.match(html,/id="game-settings-home" class="hidden"/);
 assert.ok(game.includes("getElementById('game-menu-btn').addEventListener('click', () => this.openGameMenu())"));
 assert.ok(game.includes("if(e.key==='Escape'&&!isModalOpen()){e.preventDefault();this.openGameMenu();return;}"));
 assert.ok(ui.includes('if(controls&&home)home.appendChild(controls)'));
 assert.ok(start.includes("back.querySelector('[data-game-settings-mount]').appendChild(controls)"));
});

test('no redundant title shortcuts; in-game menu has settings, help and exit without levels',()=>{
 const html=readFileSync(new URL('../template.html',import.meta.url),'utf8');
 for(const id of ['start-sound','start-crt'])assert.ok(!html.includes(`id="${id}"`));
 assert.ok(html.includes('id="start-close-link"'));assert.ok(!html.includes('class="menu-items"'));
 const game=readFileSync(new URL('../src/game.js',import.meta.url),'utf8');
 const menu=game.slice(game.indexOf('  openGameMenu(){'),game.indexOf('  showStartScreen()'));
 assert.deepEqual([...menu.matchAll(/data-game-menu="([^"]+)"/g)].map(m=>m[1]),['settings','help','career','about','exit']);
});
test('broadcast cards cover every standard exactly once in service/analog-digital groups',async()=>{
 const {BROADCAST_FORMATS}=await import('../src/broadcast.js');
 const source=readFileSync(new URL('../src/broadcast-ui.js',import.meta.url),'utf8');
 const fn=source.slice(source.indexOf('export function broadcastFormatCards'),source.indexOf('export function renderBroadcastTools')).replace('export ','');
 const render=new Function('BROADCAST_FORMATS','esc',fn+';return broadcastFormatCards;')(BROADCAST_FORMATS,s=>s);
 for(const format of BROADCAST_FORMATS){
  const html=render(format.id);
  const ids=[...html.matchAll(/data-broadcast-format="([^"]+)"/g)].map(m=>m[1]);
  assert.deepEqual([...ids].sort(),BROADCAST_FORMATS.map(b=>b.id).sort());
  assert.equal((html.match(/aria-pressed="true"/g)||[]).length,1);
  assert.equal((html.match(/<h4>Аналог<\/h4>/g)||[]).length,2);
  assert.equal((html.match(/<h4>Цифра<\/h4>/g)||[]).length,2);
  assert.match(html,/<summary>Телевидение<\/summary>/);assert.match(html,/<summary>Радио<\/summary>/);
 }
});
test('title age label and traffic info blocks removed, receiver controls remain available',()=>{
 const html=readFileSync(new URL('../template.html',import.meta.url),'utf8');
 assert.ok(!html.includes('9–11 КЛАССЫ'));
 const game=readFileSync(new URL('../src/game.js',import.meta.url),'utf8');
 assert.ok(!game.includes('Гражданская авиация · учебные полёты'));
 assert.ok(!game.includes('Гражданские порты · движение'));
 assert.ok(game.includes('flightsAt('));assert.ok(game.includes('shipsAt('));
 for(const id of ['sdr-bandwidth','sdr-span','sdr-demodulation','sdr-audio-btn','tune-left','tune-right'])assert.ok(html.includes(`id="${id}"`));
});
test('New Game excludes redundant links and title keyboard hint; Play dialog is compact',()=>{
 const html=readFileSync(new URL('../template.html',import.meta.url),'utf8');
 for(const id of ['start-levels','start-career','start-help'])assert.ok(!html.includes(`id="${id}"`));
 assert.ok(!html.includes('class="st-keyhint mono"'));
 const css=readFileSync(new URL('../src/styles.css',import.meta.url),'utf8');
 assert.match(css,/\.modal\.play-menu-dialog\s*\{[^}]*max-width:360px/);
 assert.match(css,/#game-clock\s*\{[^}]*isolation:isolate/);
});
test('minimal title screen has no promotional hero, location badge, hint or progress cards',()=>{
 const html=readFileSync(new URL('../template.html',import.meta.url),'utf8');
 for(const marker of ['class="st-live mono"','class="st-eyebrow mono"','class="st-gametitle"','class="st-title"','class="st-lead"','id="start-progress"','class="st-keyhint mono"'])assert.ok(!html.includes(marker),marker);
 for(const id of ['start-city','start-broadcast','start-retro','start-training','start-main-menu'])assert.ok(html.includes(`id="${id}"`));
 const css=readFileSync(new URL('../src/styles.css',import.meta.url),'utf8');
 assert.match(css,/#start-new-options \.st-subactions\s*\{[^}]*flex-direction:column/);
});

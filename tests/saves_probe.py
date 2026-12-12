"""Manual slots, per-mode autosaves and full state round-trip."""
from playwright.sync_api import sync_playwright
from smoke import URL,find_chrome,click_pad
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=find_chrome(pw),args=['--no-sandbox'])
    page=browser.new_page(viewport={'width':1440,'height':900},offline=True)
    errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
    page.add_init_script("localStorage.setItem('efir_progress_v1',JSON.stringify({m1:{stars:1},m2:{stars:1},m3:{stars:1}}))")
    page.goto(URL);page.click('#start-city');page.click('[data-clock=pause]')
    page.click('[data-map-zoom=reset]');click_pad(page,2.3,2.9)
    page.evaluate("window.__EFIR__.state.stations[0].azimuth=123;window.__EFIR__.state.clock.speed=4;window.__EFIR__.state.elapsed=1234")
    clock=page.evaluate('window.__EFIR__.state.clock')
    page.click('[data-action=open-saves]:visible')
    page.click('[data-session-save=slot-1]')
    assert page.locator('[data-session-load=slot-1]').is_enabled()
    page.click('[data-close]')
    page.evaluate("window.__EFIR__.state.stations[0].azimuth=0;window.__EFIR__.state.elapsed=1")
    page.click('[data-action=open-saves]:visible');page.click('[data-session-load=slot-1]')
    page.get_by_role('button',name='Загрузить',exact=True).click()
    assert page.evaluate('window.__EFIR__.state.stations[0].azimuth')==123
    assert page.evaluate('window.__EFIR__.state.clock')==clock
    assert page.evaluate('window.__EFIR__.state.elapsed')==1234
    assert page.evaluate('window.__EFIR__.state.build.placed instanceof Set')
    # Periodic autosave is separate and does not alter manual snapshots.
    page.evaluate('window.__EFIR__.sessionSaveTimer=180')
    page.wait_for_function("JSON.parse(localStorage.getItem('efir_sessions_v1'))['auto-city'].state.elapsed===1234")
    page.click('#brand-btn');page.click('#start-retro');page.click('[data-clock=pause]')
    page.click('#brand-btn')
    assert page.evaluate("!!JSON.parse(localStorage.getItem('efir_sessions_v1'))['auto-retro']")
    page.reload();page.click('#start-screen [data-action=open-saves]')
    page.click('[data-session-load=slot-1]');page.get_by_role('button',name='Загрузить',exact=True).click()
    assert page.evaluate('window.__EFIR__.state.city && !window.__EFIR__.state.retro')
    assert page.evaluate('window.__EFIR__.state.stations[0].azimuth')==123
    # Training Sets and partial build survive too.
    page.evaluate("""() => {const g=window.__EFIR__;g.startMission('m1');g.state.build.placed.add('mast');g.saveSession('slot-2',{silent:true});g.state.build.placed.clear();g.loadSession('slot-2');}""")
    assert page.evaluate("window.__EFIR__.state.build.placed.has('mast')")
    assert page.evaluate('window.__EFIR__.state.build.placed instanceof Set')
    assert not errors,errors
    assert not page.evaluate('window.__EFIR_FRAME_ERR__')
    browser.close()
print('Manual saves, per-mode periodic/menu autosaves, reload, clock/network and training round-trips passed')

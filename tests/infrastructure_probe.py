"""Retro terminals, transport editing, strict backhaul and persistence."""
from playwright.sync_api import sync_playwright
from smoke import URL,find_chrome,click_pad
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=find_chrome(pw),args=['--no-sandbox'])
    page=browser.new_page(viewport={'width':1440,'height':1000},offline=True)
    page.set_default_timeout(6000)
    errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
    page.add_init_script("localStorage.setItem('efir_progress_v1',JSON.stringify({m1:{stars:1},m2:{stars:1},m3:{stars:1}}))")
    def editor():page.click('#canvas-toolbar [data-infrastructure]')
    page.goto(URL);page.click('#start-retro');page.click('[data-clock=pause]');page.click('[data-map-zoom=reset]')
    click_pad(page,2.3,2.9)
    editor()
    assert page.locator('[data-terminal-model] option[value=utek]').get_attribute('disabled') is not None
    page.select_option('[data-terminal-model]','amt69');page.fill('[data-terminal-count]','3');page.click('[data-terminal-place]');click_pad(page,2.4,2.9)
    assert page.evaluate('window.__EFIR__.state.infrastructure.terminals.length')==3
    assert page.evaluate('window.__EFIR__.state.stations.length')==1
    editor();assert page.locator('[data-terminal-edit]').count()==3
    assert 'Нет медной линии' in page.locator('#modal-root').inner_text()
    page.click('[data-close]')
    page.evaluate("window.__EFIR__.state.telephoneRoutes=[{id:'line-test',points:[{x:2.3,y:2.9},{x:2.6,y:2.9}]}];window.__EFIR__.recompute()")
    editor();assert 'Подключён к line-test' in page.locator('#modal-root').inner_text()
    page.click('[data-house-place]');click_pad(page,3.1,2.9)
    assert page.evaluate('window.__EFIR__.state.infrastructure.houses.length')==1
    editor();page.select_option('[data-link-to]','bs1');page.click('[data-link-add]')
    click_pad(page,2.2,3.0)
    editor();page.click('[data-link-finish]')
    assert page.evaluate('window.__EFIR__.state.infrastructure.links.length')==1
    page.check('[data-transport-enforce]')
    assert page.evaluate('window.__EFIR__.state.stations[0].online')
    house=page.evaluate('window.__EFIR__.state.infrastructure.houses[0].id')
    page.select_option('[data-link-from]','bs1');page.select_option('[data-link-to]',house);page.click('[data-link-add]')
    editor();page.click('[data-link-finish]')
    assert '✓ Подключён к узлу' in page.locator('#modal-root').inner_text()
    # Add/edit microwave relay without claiming that this actual terrain path is clear.
    page.select_option('[data-link-to]','bs1');page.select_option('[data-link-type]','rrl');page.click('[data-link-add]')
    assert page.locator('[data-link-edit]').count()==1
    page.click('[data-link-edit]');page.select_option('[data-link-ghz]','18');page.click('[data-link-add]')
    assert page.evaluate("window.__EFIR__.state.infrastructure.links.find(l=>l.type==='rrl').ghz")==18
    assert page.evaluate('window.__EFIR__.state.infrastructure.links.length')==3
    # Disconnect the entire network, then reconnect by disabling strict mode.
    page.evaluate("window.__EFIR__.state.infrastructure.links=[];window.__EFIR__.recompute()")
    assert not page.evaluate('window.__EFIR__.state.stations[0].online')
    assert page.evaluate('window.__EFIR__.state.evalRes.coveredKm2')==0
    page.click('[data-close]');editor();page.uncheck('[data-transport-enforce]')
    assert page.evaluate('window.__EFIR__.state.stations[0].online')
    page.click('[data-close]')
    page.evaluate('window.__EFIR__.state.retroStage=7;window.__EFIR__.recompute()')
    editor();page.select_option('[data-terminal-model]','ist002');page.select_option('[data-terminal-connection]','cdma');page.click('[data-terminal-place]');click_pad(page,2.6,2.9)
    page.evaluate("window.__EFIR__.saveSession('slot-1',{silent:true})")
    page.reload();page.click('#start-retro')
    assert page.evaluate('window.__EFIR__.state.infrastructure.terminals.length')==4
    assert page.evaluate('window.__EFIR__.state.infrastructure.houses.length')==1
    page.evaluate("window.__EFIR__.loadSession('slot-1')")
    assert page.evaluate('window.__EFIR__.state.infrastructure.terminals[3].connection')=='cdma'
    page.set_viewport_size({'width':390,'height':844})
    editor()
    b=page.locator('[data-terminal-model]').bounding_box()
    assert b and b['x']>=0 and b['x']+b['width']<=390,b
    assert not errors,errors
    assert not page.evaluate('window.__EFIR_FRAME_ERR__')
    browser.close()
print('Terminal row/matrix, copper status, house/fiber editor, RRL edit, enforced transport and persistence passed')

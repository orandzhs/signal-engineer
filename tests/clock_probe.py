"""Regional calendar controls, persistence, menu suspension and narrow layout."""
from playwright.sync_api import sync_playwright
from smoke import URL, find_chrome

with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=find_chrome(pw),args=['--no-sandbox'])
    page=browser.new_page(viewport={'width':1440,'height':900},offline=True)
    errors=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.add_init_script("localStorage.setItem('efir_progress_v1',JSON.stringify({m1:{stars:1},m2:{stars:1},m3:{stars:1}}))")
    page.goto(URL);page.click('#start-city')
    assert page.evaluate('Math.abs(window.__EFIR__.state.clock.timeMs-Date.now())<3600000')
    page.click('[data-clock=pause]')
    t=page.evaluate('window.__EFIR__.state.clock.timeMs')
    elapsed=page.evaluate('window.__EFIR__.state.elapsed')
    page.wait_for_timeout(250)
    assert page.evaluate('window.__EFIR__.state.clock.timeMs')==t
    assert page.evaluate('window.__EFIR__.state.elapsed')==elapsed
    page.keyboard.press('+');assert page.evaluate('window.__EFIR__.state.clock.speed')==2
    page.keyboard.press('-');assert page.evaluate('window.__EFIR__.state.clock.speed')==1
    # Space works even while a toolbar button retains focus, without native double-toggle.
    page.keyboard.press('Space');assert not page.evaluate('window.__EFIR__.state.clock.paused')
    page.wait_for_timeout(150)
    assert page.evaluate('window.__EFIR__.state.clock.timeMs')>t
    page.keyboard.press('Space')
    t=page.evaluate('window.__EFIR__.state.clock.timeMs')
    page.reload();page.click('#start-city')
    assert page.evaluate('window.__EFIR__.state.clock.paused')
    assert page.evaluate('window.__EFIR__.state.clock.timeMs')==t
    page.click('#brand-btn');page.click('#start-retro')
    page.click('[data-clock=pause]')
    assert page.locator('#clock-label').inner_text().startswith('01.01.2000')
    page.click('#brand-btn');page.click('#start-city')
    assert page.evaluate('window.__EFIR__.state.clock.timeMs')==t
    page.keyboard.press('Space');page.click('#brand-btn')
    t=page.evaluate('window.__EFIR__.state.clock.timeMs');page.wait_for_timeout(200)
    assert page.evaluate('window.__EFIR__.state.clock.timeMs')==t
    page.click('#start-city');page.click('[data-clock=pause]')
    for width in [390,320]:
        page.set_viewport_size({'width':width,'height':844})
        for selector in ['#clock-label','[data-clock=pause]','[data-clock=faster]','[data-clock=slower]']:
            b=page.locator(selector).bounding_box()
            assert b and b['x']>=0 and b['x']+b['width']<=width,(width,selector,b)
    assert not errors,errors
    assert not page.evaluate('window.__EFIR_FRAME_ERR__')
    browser.close()
print('Calendar origins, pause, hotkeys, mode saves, menu suspension and 320/390px controls passed')

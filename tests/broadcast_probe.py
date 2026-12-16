"""Broadcast mode, analog/digital selection, RF controls and save isolation."""
from playwright.sync_api import sync_playwright
from smoke import URL,find_chrome,click_pad
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=find_chrome(pw),args=['--no-sandbox'])
    page=browser.new_page(viewport={'width':1440,'height':1000},offline=True)
    page.set_default_timeout(12000)
    errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
    page.add_init_script("localStorage.setItem('efir_progress_v1',JSON.stringify({m1:{stars:1},m2:{stars:1},m3:{stars:1}}))")
    page.goto(URL);page.click('#start-broadcast');page.click('[data-clock=pause]');page.click('[data-map-zoom=reset]')
    assert page.evaluate('window.__EFIR__.state.broadcast')
    assert page.locator('[data-broadcast-format] option').count()==17
    click_pad(page,2.3,2.9)
    assert page.evaluate('window.__EFIR__.state.stations[0].formatId')=='bc-fm'
    page.fill('[data-broadcast-frequency]','101.5');page.fill('[data-broadcast-power]','5');page.fill('[data-broadcast-height]','120');page.click('[data-broadcast-apply]')
    assert page.evaluate('window.__EFIR__.state.stations[0].freqMHz')==101.5
    page.click('[data-t=measure]');click_pad(page,2.4,2.9)
    assert page.evaluate('!!window.__EFIR__.state.cityMeasurement.broadcast')
    assert page.evaluate('window.__EFIR__.getRadioScenario().signals[0].fcMHz')==101.5
    page.select_option('[data-broadcast-pattern]','directional')
    page.fill('[data-broadcast-azimuth]','135');page.fill('[data-broadcast-tilt]','-2.5');page.fill('[data-broadcast-height]','500');page.click('[data-broadcast-apply]')
    assert page.evaluate('window.__EFIR__.state.stations[0].azimuth')==135
    assert page.evaluate('window.__EFIR__.state.stations[0].tilt')==-2.5
    assert page.evaluate('window.__EFIR__.state.stations[0].mastH')==500
    assert page.evaluate('window.__EFIR__.mapView.sectorHandles(window.__EFIR__.state.stations[0]).length')==1
    page.select_option('[data-broadcast-format]','bc-dvbt2')
    assert page.evaluate('window.__EFIR__.state.cityMeasurement.broadcast.digital')
    assert 'DVB-T2' in page.locator('#sdr-band-label').inner_text()
    assert not page.locator('#mark-peak-btn').is_visible()
    page.select_option('[data-broadcast-tv-band]','vhf1')
    assert page.locator('[data-broadcast-frequency]').input_value()=='59.25'
    assert page.evaluate('window.__EFIR__.spectrum.centerMHz')==59.25
    page.fill('[data-broadcast-frequency]','60');page.click('[data-broadcast-apply]')
    page.select_option('[data-broadcast-tv-band]','vhf3')
    assert page.evaluate('window.__EFIR__.state.stations[0].freqMHz')==200
    page.select_option('[data-broadcast-tv-band]','vhf1')
    page.fill('[data-broadcast-frequency]','60');page.click('[data-broadcast-apply]')
    page.click('[data-broadcast-tune]')
    assert page.evaluate('window.__EFIR__.state.stage')=='sdr'
    page.click('[data-tab=map]')
    page.evaluate("window.__EFIR__.saveSession('slot-1',{silent:true})")
    page.reload();page.click('#start-broadcast')
    assert page.evaluate('window.__EFIR__.state.stations[0].formatId')=='bc-dvbt2'
    assert page.evaluate('window.__EFIR__.state.stations[0].freqMHz')==60
    assert page.locator('[data-broadcast-tv-band]').input_value()=='vhf1'
    assert page.locator('[data-broadcast-format]').evaluate("e=>getComputedStyle(e).colorScheme.includes('dark')")
    assert page.evaluate('window.__EFIR__.state.stations[0].mastH')==500
    assert page.evaluate('window.__EFIR__.state.stations[0].azimuth')==135
    assert page.evaluate('window.__EFIR__.state.stations[0].tilt')==-2.5
    assert page.locator('[data-broadcast-pattern]').input_value()=='directional'
    page.evaluate("window.__EFIR__.loadSession('slot-1')")
    assert page.evaluate('window.__EFIR__.state.broadcast')
    assert page.locator('[data-broadcast-format]').input_value()=='bc-dvbt2'
    page.select_option('[data-broadcast-format]','bc-lw-drm')
    assert page.evaluate('window.__EFIR__.spectrum.centerMHz')==.225
    page.evaluate('window.__EFIR__.spectrum.setVfo(.225);window.__EFIR__.spectrum.zoom(.5)')
    assert page.evaluate('Math.abs(window.__EFIR__.spectrum.vfoMHz-.225)<.01')
    page.click('#brand-btn');page.click('#start-city')
    assert not page.evaluate('window.__EFIR__.state.broadcast')
    assert page.evaluate('window.__EFIR__.state.stations.length')==0
    page.click('#brand-btn');page.click('#start-broadcast')
    assert page.evaluate('window.__EFIR__.state.stations[0].formatId')=='bc-lw-drm'
    page.set_viewport_size({'width':390,'height':844})
    page.click('#mobile-nav [data-dock=right]')
    page.wait_for_function("getComputedStyle(document.getElementById('right-dock')).transform==='matrix(1, 0, 0, 1, 0, 0)'")
    b=page.locator('[data-broadcast-format]').bounding_box();assert b and b['x']>=0 and b['x']+b['width']<=390,b
    assert not errors,errors
    assert not page.evaluate('window.__EFIR_FRAME_ERR__')
    browser.close()
print('Broadcast entry, 17 standards, tuning, reception, SDR, saves/mode isolation and mobile UI passed')

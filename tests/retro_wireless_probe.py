"""Offline late retro stages: unlock, place APs, SDR, finish and reload."""
from playwright.sync_api import sync_playwright
from smoke import URL, click_pad, find_chrome

with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=find_chrome(pw),args=['--no-sandbox'])
    page=browser.new_page(viewport={'width':1440,'height':900},offline=True)
    page.set_default_timeout(5000)
    errors=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.add_init_script("localStorage.setItem('efir_progress_v1',JSON.stringify({m1:{stars:1},m2:{stars:1},m3:{stars:1}}))")
    page.goto(URL)
    page.click('#start-retro')
    assert page.locator('[data-city-format=wifi2400]').is_disabled()
    assert page.locator('[data-sdr-band=wifi2400]').count()==0
    page.evaluate("localStorage.setItem('efir_retro_region_v1',JSON.stringify({retroStage:8,stations:[{x:2.3,y:2.9,formatId:'nmt450',mastH:30,azimuth:0}]}))")
    page.reload();page.click('#start-retro');page.click('[data-map-zoom=reset]')
    page.click('[data-t=measure]');click_pad(page,2.3,2.85)
    page.click('[data-retro-next]')
    assert page.evaluate('window.__EFIR__.state.retroStage')==9
    page.click('[data-city-format=wifi868]')
    assert page.evaluate('window.__EFIR__.state.stations[0].mastH')==6
    assert page.evaluate('window.__EFIR__.mapView.sectorHandles(window.__EFIR__.state.stations[0]).length')==0
    assert page.locator('[data-city-format=wifi5000]').count()==0
    assert page.locator('[data-city-azimuth]').is_hidden()
    page.click('[data-city-new]');page.click('[data-city-format=wifi2400]');click_pad(page,2.55,2.9)
    assert page.evaluate('window.__EFIR__.state.stations[1].formatId')=='wifi2400'
    assert page.evaluate('window.__EFIR__.state.stations[1].powerDbm')==20
    page.click('[data-t=measure]');click_pad(page,2.55,2.85)
    assert page.evaluate('window.__EFIR__.getRadioScenario().signals.some(s=>s.fcMHz>2400&&s.bwMHz===20)')
    page.click('[data-retro-next]')
    assert page.evaluate('window.__EFIR__.state.retroStage')==10
    assert page.locator('[data-city-format=wifi5000]').count()==0
    assert page.locator('[data-sdr-band=wifi5000]').count()==0
    page.click('[data-city-select=bs1]');page.click('[data-city-format=wibro2300]')
    page.click('[data-retro-next]')
    assert page.evaluate('window.__EFIR__.state.retroStage')==11
    page.click('[data-city-format=wimax3500]');page.click('[data-retro-next]')
    assert page.evaluate('window.__EFIR__.state.retroComplete')
    page.reload();page.click('#start-retro')
    assert page.evaluate('window.__EFIR__.state.retroComplete')
    assert page.evaluate('window.__EFIR__.state.stations[1].mastH')==6
    assert page.locator('[data-sdr-band=wimax3500]').count()==1
    page.click('#brand-btn');page.click('#start-city');page.click('[data-map-zoom=reset]')
    assert page.locator('[data-city-format=wimax3500]').count()==0
    assert page.locator('[data-city-format=wibro2300]').count()==0
    assert page.locator('[data-sdr-band=wimax3500]').count()==0
    for fmt in ['wifi868','wifi2400','wifi5000']:
        page.click('[data-city-format='+fmt+']')
        if page.evaluate('window.__EFIR__.state.stations.length')==0:
            click_pad(page,2.3,2.9)
        assert page.evaluate('window.__EFIR__.state.stations[0].formatId')==fmt
        assert page.locator('[data-sdr-band='+fmt+']').get_attribute('aria-pressed')=='true'
        page.reload();page.click('#start-city')
        assert page.evaluate('window.__EFIR__.state.stations[0].formatId')==fmt
    # Migrate saved experimental 800 MHz and now-forbidden retro 5 GHz APs.
    page.evaluate("localStorage.setItem('efir_retro_region_v1',JSON.stringify({retroStage:10,stations:[{x:2.3,y:2.9,formatId:'wifi800',mastH:6},{x:2.55,y:2.9,formatId:'wifi5000',mastH:6}]}))")
    page.reload();page.click('#start-retro')
    assert page.evaluate('window.__EFIR__.state.stations.map(s=>s.formatId)')==['wifi868','wifi2400']
    assert page.evaluate('window.__EFIR__.state.stations[0].freqMHz')==868
    assert not page.evaluate('window.__EFIR_FRAME_ERR__')
    assert not errors,errors
    browser.close()
    print('Late retro Wi-Fi/WiBro/WiMAX unlock, placement, low power, SDR, completion and persistence passed')

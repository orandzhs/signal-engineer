"""Band layers, modulation persistence, retro stage-6 migration."""
from playwright.sync_api import sync_playwright
from smoke import URL,find_chrome,click_pad
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=find_chrome(pw),args=['--no-sandbox'])
    page=browser.new_page(viewport={'width':1440,'height':900},offline=True)
    errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
    page.add_init_script("localStorage.setItem('efir_progress_v1',JSON.stringify({m1:{stars:1},m2:{stars:1},m3:{stars:1}}))")
    page.goto(URL);page.click('#start-city');page.click('[data-clock=pause]');page.click('[data-map-zoom=reset]')
    page.click('[data-city-format=umts2100]');click_pad(page,2.3,2.9)
    page.select_option('[data-city-modulation]','16QAM')
    assert page.evaluate('window.__EFIR__.state.stations[0].modulation')=='16QAM'
    page.click('[data-city-new]');page.click('[data-city-format=lte800]');click_pad(page,3.1,2.9)
    full=page.evaluate('window.__EFIR__.state.evalRes.covPct')
    page.select_option('[data-map-band]','2100')
    assert page.evaluate('window.__EFIR__.state.mapEval.stations.length')==1
    assert page.evaluate('window.__EFIR__.state.mapEval.stations[0].formatId')=='umts2100'
    assert page.evaluate('window.__EFIR__.state.evalRes.covPct')==full
    assert 'км²' in page.locator('[data-band-summary]').inner_text()
    page.evaluate("window.__EFIR__.saveSession('slot-1',{silent:true})")
    page.select_option('[data-map-band]','800')
    page.evaluate("window.__EFIR__.loadSession('slot-1')")
    assert page.locator('[data-map-band]').input_value()=='2100'
    assert page.evaluate('window.__EFIR__.state.stations[0].modulation')=='16QAM'
    # Legacy regional saves migrate on load at the sixth stage, not one stage later.
    page.evaluate("localStorage.setItem('efir_retro_region_v1',JSON.stringify({retroStage:5,stations:[{x:2.3,y:2.9,formatId:'nmt450',mastH:30,azimuth:123}]}))")
    page.click('#brand-btn');page.click('#start-retro')
    assert page.evaluate('window.__EFIR__.state.stations[0].formatId')=='cdma450'
    assert page.evaluate('window.__EFIR__.state.stations[0].azimuth')==123
    assert page.locator('[data-city-format=nmt450]').count()==0
    # Actual transition into stage 6 also upgrades an existing live node.
    page.evaluate("""() => {const g=window.__EFIR__;g.state.retroStage=4;g.state.stations[0].formatId='nmt450';const s=g.makeStation(3.1,2.9,{formatId:'cdmaone'});g.state.stations.push(s);g.recompute();}""")
    page.click('[data-retro-next]')
    assert page.evaluate('window.__EFIR__.state.retroStage')==5
    assert page.evaluate('window.__EFIR__.state.stations[0].formatId')=='cdma450'
    assert page.locator('[data-retro-next]').is_enabled()
    for width in [390,320]:
        page.set_viewport_size({'width':width,'height':844})
        b=page.locator('[data-map-band]').bounding_box()
        assert b and b['x']>=0 and b['x']+b['width']<=width,(width,b)
    assert not errors,errors
    assert not page.evaluate('window.__EFIR_FRAME_ERR__')
    browser.close()
print('Band coverage isolation, modulation/save round-trip, legacy/live stage-6 migration and mobile UI passed')

"""Calendar-driven weather, automatic-only weather and radio measurement refresh."""
from playwright.sync_api import sync_playwright
from smoke import URL, find_chrome, click_pad
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=find_chrome(pw),args=['--no-sandbox'])
    page=browser.new_page(viewport={'width':1440,'height':900},offline=True)
    errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
    page.add_init_script("localStorage.setItem('efir_progress_v1',JSON.stringify({m1:{stars:1},m2:{stars:1},m3:{stars:1}}))")
    page.goto(URL);page.click('#start-retro');page.click('[data-clock=pause]')
    assert page.evaluate('window.__EFIR__.state.env.climate.tempC')<0
    assert 'RH' in page.locator('#weather-label').inner_text()
    page.click('[data-map-zoom=reset]');click_pad(page,2.3,2.9)
    page.click('[data-t=measure]');click_pad(page,2.4,2.9)
    # Advance civil date directly, just as calendar advancement does, while paused.
    page.evaluate('''() => {const g=window.__EFIR__;g.state.clock.timeMs=new Date(2000,6,15,0).getTime();g._updateWeather(true);g._saveGameClock();}''')
    assert page.evaluate('window.__EFIR__.state.env.climate.humidity')>=80
    assert page.evaluate('window.__EFIR__.state.cityMeasurement.link.weatherLoss')>0
    assert len(page.evaluate('window.__EFIR__.getRadioScenario().signals'))==1
    weather=page.evaluate('window.__EFIR__.state.env.climate')
    page.wait_for_timeout(200)
    assert page.evaluate('window.__EFIR__.state.env.climate')==weather
    assert page.locator('[data-wx]').count()==0
    assert page.locator('[data-weather-auto]').count()==0
    # An older session with manual weather must return to calendar weather on load.
    page.evaluate("""() => {const g=window.__EFIR__;g.state.weatherManual=true;delete g.state.env.climate;g.state.env.weather='clear';g.saveSession('slot-3',{silent:true});g.loadSession('slot-3');}""")
    assert page.evaluate('window.__EFIR__.state.env.climate')==weather
    assert not page.evaluate('!!window.__EFIR__.state.weatherManual')
    page.reload();page.click('#start-retro')
    assert page.evaluate('window.__EFIR__.state.env.climate')==weather
    for width in [390,320]:
        page.set_viewport_size({'width':width,'height':844})
        b=page.locator('#weather-label').bounding_box()
        assert b and b['x']>=0 and b['x']+b['width']<=width,(width,b)
    page.evaluate('''() => {
      const g=window.__EFIR__;
      for(let d=1;d<=28;d++) {
        g.state.clock.timeMs=new Date(2000,6,d).getTime();g._updateWeather(true);
        if(g.state.env.climate.tropo.active)break;
      }
    }''')
    assert page.evaluate('window.__EFIR__.state.env.climate.tropo.active')
    assert 'Тропо' in page.locator('#weather-label').inner_text()
    page.set_viewport_size({'width':1440,'height':900})
    page.click('#brand-btn');page.click('#start-city')
    assert page.locator('[data-wx]').count()==0
    assert page.locator('[data-weather-auto]').count()==0
    assert page.evaluate('!!window.__EFIR__.state.env.climate')
    page.evaluate("window.__EFIR__.openSandbox()")
    assert page.locator('#canvas-toolbar [data-wx=rain]').count()==1
    page.click('#canvas-toolbar [data-wx=rain]')
    assert page.evaluate('window.__EFIR__.state.env.weather')=='rain'
    assert not page.evaluate('window.__EFIR_FRAME_ERR__')
    assert not errors,errors
    browser.close()
print('Seasonal weather UI, pause, legacy-save migration, reload, SDR/measurement mobile layout and training weather controls passed')

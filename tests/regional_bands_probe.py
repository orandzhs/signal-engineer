"""Offline browser checks for regional standards, halfway unlock and persistence."""
from smoke import URL, click_pad, find_chrome
from playwright.sync_api import sync_playwright
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path=find_chrome(pw),args=['--no-sandbox']);p=b.new_page(viewport={'width':1440,'height':900},offline=True);p.set_default_timeout(5000);errors=[];p.on('pageerror',lambda e:errors.append(str(e)))
 p.add_init_script("localStorage.setItem('efir_progress_v1',JSON.stringify({m1:{stars:1},m2:{stars:1},m3:{stars:1}}))")
 p.goto(URL);p.click('#start-city');assert p.locator('[data-city-format=lte450]').count()==0
 for id in ['lte800','gsm900','gsm1800']:
  p.click('[data-city-format='+id+']');assert p.locator('[data-sdr-band="'+id.replace('gsm900','900')+'"]').get_attribute('aria-pressed')=='true'
 p.evaluate("localStorage.setItem('efir_city_v1',JSON.stringify({stage:6,stations:[]}))");p.reload();p.click('#start-city');p.click('[data-city-format=lte450]');p.click('[data-map-zoom=reset]');click_pad(p,2.3,2.9)
 assert p.evaluate('window.__EFIR__.state.stations[0].formatId')=='lte450'
 p.reload();p.click('#start-city');assert p.evaluate('window.__EFIR__.state.stations[0].formatId')=='lte450'
 p.click('[data-ov=terrain]')
 p.click('#brand-btn');p.click('#start-retro');p.click('[data-map-zoom=reset]');click_pad(p,2.3,2.9)
 for id in ['cdma450','gsm900','gsm1800']:
  p.click('[data-city-format='+id+']');assert p.evaluate('window.__EFIR__.state.stations[0].formatId')==id
  assert p.locator('[data-sdr-band="'+id.replace('gsm900','900')+'"]').get_attribute('aria-pressed')=='true'
  p.reload();p.click('#start-retro');assert p.evaluate('window.__EFIR__.state.stations[0].formatId')==id
 assert not errors,errors;assert not p.evaluate('window.__EFIR_FRAME_ERR__');print('New formats, halfway lock, SDR and retro GSM reload passed');b.close()

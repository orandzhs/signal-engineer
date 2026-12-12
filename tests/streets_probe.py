"""Mock Overpass transport; verify opt-in, error/retry and IndexedDB offline restore."""
import json
import re
from urllib.parse import parse_qs
from playwright.sync_api import sync_playwright
from smoke import URL, find_chrome

with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=find_chrome(pw), args=['--no-sandbox'])
    page = browser.new_page(viewport={'width': 1440, 'height': 900})
    page.set_default_timeout(6000)
    errors, calls = [], []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.add_init_script("localStorage.setItem('efir_progress_v1',JSON.stringify({m1:{stars:1},m2:{stars:1},m3:{stars:1}}))")
    failure = [True]

    def overpass(route):
        calls.append(route.request.url)
        if failure[0]:
            route.fulfill(status=503, body='Unavailable')
            return
        query = parse_qs(route.request.post_data)['data'][0]
        bounds = [float(x) for x in re.search(r'\]\(([^)]+)\)', query)[1].split(',')]
        lat, lon = (bounds[0]+bounds[2])/2, (bounds[1]+bounds[3])/2
        route.fulfill(status=200, content_type='application/json', body=json.dumps({'elements': [
            {'type':'way','id':1,'geometry':[{'lon':lon,'lat':lat},{'lon':lon+.005,'lat':lat+.005}]}
        ]}))

    page.route('**/api/interpreter', overpass)
    page.goto(URL)
    page.click('#start-city')
    page.wait_for_function('!!window.__EFIR__.streetRecords')
    assert not calls, 'No external street requests before explicit consent'
    page.click('[data-streets-download]')
    page.wait_for_function('!window.__EFIR__.streetAbort && window.__EFIR__.streetStatus.includes("повторить")')
    assert len(calls) == 2
    assert not page.evaluate('window.__EFIR__.streetRecords.length')
    failure[0] = False
    page.click('[data-streets-download]')
    page.wait_for_function('window.__EFIR__.streetRecords.length === 12 && !window.__EFIR__.streetAbort')
    assert page.evaluate('window.__EFIR__.mapView.extraStreets.length') == 12
    assert page.locator('[data-streets-download]').is_disabled()
    before = len(calls)
    page.context.set_offline(True)
    page.reload()
    page.click('#start-city')
    page.wait_for_function('window.__EFIR__.mapView.extraStreets?.length === 12')
    assert len(calls) == before
    assert page.evaluate('window.__EFIR__.state.maxStations') == 512
    assert not page.evaluate('window.__EFIR_FRAME_ERR__')
    assert not errors, errors
    browser.close()
    print('Mock OSM opt-in, failure/retry, 12 towns, offline cache and regional site limit passed')

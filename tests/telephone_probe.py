"""Offline retro cable editor and sea-path browser regression."""
from playwright.sync_api import sync_playwright
from smoke import URL, click_pad, find_chrome


def point(page, lon, lat):
    click_pad(page, 2.3 + (lon - 131.91) * 81.3, 2.9 + (43.13 - lat) * 111.1)


with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=find_chrome(pw), args=['--no-sandbox'])
    page = browser.new_page(viewport={'width': 1440, 'height': 900}, offline=True)
    page.set_default_timeout(5000)
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.add_init_script("localStorage.setItem('efir_progress_v1', JSON.stringify({m1:{stars:1},m2:{stars:1},m3:{stars:1}}))")
    page.goto(URL)
    page.click('#start-retro')
    page.click('[data-map-zoom=reset]')
    page.click('[data-map-zoom=out]')
    page.click('[data-phone-start]')
    assert page.evaluate('window.__EFIR__.state.mapTool') == 'phone'
    point(page, 131.912, 43.109)  # Cannot start in Golden Horn
    assert page.evaluate('window.__EFIR__.state.phoneDraft.length') == 0
    point(page, 131.885, 43.115)
    point(page, 131.912, 43.109)
    page.click('[data-phone-finish]')  # Cannot finish in water
    assert page.evaluate('window.__EFIR__.state.telephoneRoutes.length') == 0
    page.click('[data-phone-undo]')
    assert page.evaluate('window.__EFIR__.state.phoneDraft.length') == 1
    point(page, 131.912, 43.109)
    point(page, 131.935, 43.10)
    page.click('[data-phone-finish]')
    assert page.evaluate('window.__EFIR__.state.telephoneRoutes[0].points.length') == 3
    assert page.evaluate('window.__EFIR__.state.stations.length') == 0
    page.reload()
    page.click('#start-retro')
    assert page.locator('[data-phone-delete]').count() == 1
    page.click('[data-map-zoom=reset]')
    page.click('[data-map-zoom=out]')
    page.click('[data-phone-start]')
    point(page, 131.885, 43.115)
    page.click('[data-phone-cancel]')
    assert page.evaluate('window.__EFIR__.state.phoneDraft') is None
    point(page, 131.91, 43.13)  # Radio station
    page.click('[data-t=measure]')
    point(page, 131.912, 43.109)
    assert page.evaluate('window.__EFIR__.state.cityMeasurement.link.waterKm') > 0
    page.click('[data-city-profile]')
    page.wait_for_function('window.__EFIR__.terrain.lastProfile.pts.some(p=>p.water)')
    page.click('[data-p=back]')
    page.click('[data-phone-delete]')
    page.reload()
    page.click('#start-retro')
    assert page.locator('[data-phone-delete]').count() == 0
    assert not page.evaluate('window.__EFIR_FRAME_ERR__')
    assert not errors, errors
    browser.close()
    print('Retro route editor, water endpoints, undo/cancel, persistence, delete and sea radio profile passed')

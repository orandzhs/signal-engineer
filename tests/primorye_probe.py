"""Offline regional map: gestures, propagation, live SDR and separate saves."""
from playwright.sync_api import sync_playwright
from smoke import URL, click_pad, find_chrome


def drag_b_east(page):
    box = page.locator('#main-canvas').bounding_box()
    knob, site = page.evaluate('''() => {
        const g = window.__EFIR__, s = g.state.stations[0];
        return [g.mapView.sectorHandles(s)[1], g.mapView.toScreen(s.x, s.y)];
    }''')
    mouse = page.mouse
    mouse.move(box['x'] + knob['x'], box['y'] + knob['y'])
    mouse.down()
    mouse.move(box['x'] + site['x'] + knob['radius'], box['y'] + site['y'], steps=5)
    mouse.up()
    assert page.evaluate('window.__EFIR__.state.stations[0].azimuth') == 330
    assert page.evaluate('window.__EFIR__.state.stations.length') == 1
    assert page.evaluate('window.__EFIR__.mapView.center') == {'x': 4, 'y': 3}


def run():
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=find_chrome(pw), args=['--no-sandbox'])
        page = browser.new_page(viewport={'width': 1440, 'height': 900}, offline=True)
        errors = []
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.add_init_script('''localStorage.setItem('efir_progress_v1', JSON.stringify({
            m1: {stars: 1}, m2: {stars: 1}, m3: {stars: 1}
        }))''')
        page.goto(URL)
        page.click('#start-city')
        page.click('[data-map-zoom=reset]')
        page.click('[data-ov=terrain]')
        page.wait_for_function('window.__EFIR__.mapView.relief?.interval > 0')
        click_pad(page, 2.3, 2.9)
        page.click('[data-ov=coverage]')
        drag_b_east(page)
        page.click('[data-rot="15"]')
        assert page.locator('[data-city-angle]').inner_text() == '345°'
        slider = page.locator('[data-city-azimuth]')
        slider.press('End')
        assert page.locator('[data-city-angle]').inner_text() == '0°'
        slider.press('ArrowLeft')
        assert page.locator('[data-city-angle]').inner_text() == '359°'

        page.click('[data-t=measure]')
        click_pad(page, 0.2675, 4.5665)  # Vladivostok, behind a ridge
        assert 'Радиотень' in page.locator('.city-reading').inner_text()
        before = page.evaluate('window.__EFIR__.getRadioScenario().signals[0].levelDbm')
        page.click('[data-city-aim]')
        assert page.evaluate('window.__EFIR__.state.stations[0].azimuth') == 231
        after = page.evaluate('window.__EFIR__.getRadioScenario().signals[0].levelDbm')
        assert before < after == page.evaluate('window.__EFIR__.state.cityMeasurement.rsrp')
        page.click('[data-city-profile]')
        page.wait_for_function('window.__EFIR__.terrain.lastProfile?.blocked')
        page.click('[data-p=back]')
        click_pad(page, 2.7065, 1.789)
        assert 'Прямая видимость' in page.locator('.city-reading').inner_text()
        assert not page.evaluate('window.__EFIR_FRAME_ERR__')

        page.reload()
        page.click('#start-city')
        assert page.locator('[data-city-angle]').inner_text() == '231°'
        page.click('#brand-btn')
        page.click('#start-retro')
        page.click('[data-map-zoom=reset]')
        click_pad(page, 2.3, 2.9)
        drag_b_east(page)
        assert page.evaluate('JSON.parse(localStorage.efir_retro_region_v1).stations[0].azimuth') == 330
        assert page.evaluate('JSON.parse(localStorage.efir_city_v1).stations[0].azimuth') == 231
        assert not page.evaluate('window.__EFIR_FRAME_ERR__')
        assert not errors, errors
        browser.close()
        print('Primorye offline UI checks passed')


if __name__ == '__main__':
    run()

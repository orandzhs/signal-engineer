"""Focused browser checks for the Signal Engineer sandbox constructor (file://, headless)."""
import json
import sys
from pathlib import Path
from playwright.sync_api import sync_playwright

sys.path.insert(0, str(Path(__file__).resolve().parent))
from smoke import find_chrome, URL, OUT, shot, click_pad  # noqa: E402


def click_world(page, x, y):
    pt = page.evaluate(f"""() => {{
      const g = window.__EFIR__;
      const r = document.getElementById('main-canvas').getBoundingClientRect();
      g.mapView.layout(r.width, r.height);
      const s = g.mapView.toScreen({x}, {y});
      return {{ x: r.left + s.x, y: r.top + s.y }};
    }}""")
    page.mouse.click(pt["x"], pt["y"])


def run():
    audit = {}
    summary = {}
    with sync_playwright() as p:
        kw = {"headless": True, "args": ["--no-sandbox", "--allow-file-access-from-files"]}
        exe = find_chrome(p)
        if exe:
            kw["executable_path"] = exe
        b = p.chromium.launch(**kw)
        pg = b.new_page(viewport={"width": 1440, "height": 900})
        errs = []
        pg.on("pageerror", lambda e: errs.append(f"pageerror: {e}"))
        pg.on("console", lambda m: errs.append(f"console.{m.type}: {m.text}") if m.type == "error" else None)

        # 1. Direct #sandbox boot
        pg.goto(URL + "#sandbox", wait_until="load")
        pg.wait_for_timeout(350)
        st0 = pg.evaluate("""({
          hidden: document.getElementById('start-screen').classList.contains('hidden'),
          mid: window.__EFIR__.state.missionId,
          n: window.__EFIR__.state.stations.length,
          max: window.__EFIR__.state.maxStations,
          budK: document.getElementById('hud-budget-k').textContent,
          active: document.querySelector('[data-action="open-sandbox"]').classList.contains('active'),
        })""")
        assert st0 == {"hidden": True, "mid": "sandbox", "n": 2, "max": 6, "budK": "Смета", "active": True}, st0
        shot(pg, "16_sandbox_entry.png", audit)

        # Menubar fit across widths
        for w in [1440, 1240, 1060, 900, 560, 390]:
            pg.set_viewport_size({"width": w, "height": 860})
            pg.wait_for_timeout(120)
            fit = pg.evaluate("(() => { const m = document.getElementById('menubar'); return { sw: m.scrollWidth, cw: m.clientWidth }; })()")
            assert fit["sw"] <= fit["cw"] + 1, f"menubar overflow at {w}: {fit}"
        pg.set_viewport_size({"width": 1440, "height": 900})
        pg.wait_for_timeout(150)

        # 2. Start screen button
        pg.locator("#brand-btn").click()
        pg.wait_for_timeout(150)
        assert pg.locator("#start-sandbox").count() == 0 and pg.locator("#start-levels").is_visible()
        pg.evaluate("window.__EFIR__.startMission('m2', { silent: true })")
        pg.evaluate("window.__EFIR__.showStartScreen()")
        pg.wait_for_timeout(150)
        pg.locator("#start-levels").click()
        pg.locator('[data-sub="sandbox"]').click()
        pg.wait_for_timeout(200)
        assert pg.evaluate("window.__EFIR__.state.missionId") == "sandbox" and not pg.locator("#start-screen").is_visible()

        # 3. Presets
        for pid, n in [("empty", 0), ("city", 4), ("pair", 2)]:
            pg.locator(f'#tools-body [data-sb-preset="{pid}"]').click()
            pg.wait_for_timeout(180)
            got = pg.evaluate("window.__EFIR__.state.stations.length")
            assert got == n, (pid, got)

        # 4. Free budget up to 6 BS via real clicks (selected BS -> «3 · Диапазон» also sets nextFormatId)
        pg.locator('#tools-body [data-antcat="band"]').first.click()
        pg.locator('#tools-body [data-fmt="nr3500"]').first.click()
        pg.wait_for_timeout(120)
        assert pg.evaluate("window.__EFIR__.state.nextFormatId") == "nr3500"
        pg.evaluate("window.__EFIR__.state.mapCardOpen = false; window.__EFIR__.renderMapCard()")
        click_pad(pg, 2.42, 3.48)  # p4
        pg.wait_for_timeout(100)
        click_pad(pg, 4.52, 2.16)  # p3
        pg.wait_for_timeout(100)
        click_world(pg, 1.02, 2.42)
        pg.wait_for_timeout(100)
        click_world(pg, 3.98, 2.92)
        pg.wait_for_timeout(150)
        six = pg.evaluate("""(() => {
          const g = window.__EFIR__;
          return { n: g.state.stations.length, spent: g.spent(),
            bad: document.getElementById('hud-budget').parentElement.parentElement.classList.contains('bad'),
            hud: document.getElementById('hud-budget').textContent };
        })()""")
        assert six["n"] == 6 and six["spent"] > 160 and not six["bad"], six
        pg.evaluate("window.__EFIR__.placeStationAt(5.30, 2.50, null)")
        assert pg.evaluate("window.__EFIR__.state.stations.length") == 6, "7th BS must be refused"
        summary["six"] = six

        # 5. Traffic slider: «2 БС» pair (2 x 190 = 380 Mbps) goes from capOk at 100% to overloaded at 200%,
        #    and the range <input> itself is NOT recreated during 'input'.
        pg.locator('#tools-body [data-sb-preset="pair"]').click()
        pg.wait_for_timeout(150)
        pg.locator('#tools-body [data-sbtab="scenarios"]').click()
        pg.wait_for_timeout(120)
        before = pg.evaluate("""(() => {
          const ev = window.__EFIR__.state.evalRes;
          window.__sbEl = document.getElementById('sb-load-range');
          return { demand: ev.demandMbps, cap: ev.capacityMbps, capOk: ev.capOk };
        })()""")
        assert before["capOk"], before
        pg.locator("#sb-load-range").evaluate("el => { el.value = '200'; el.dispatchEvent(new Event('input', { bubbles: true })); }")
        pg.wait_for_timeout(120)
        during = pg.evaluate("""(() => {
          const g = window.__EFIR__, ev = g.state.evalRes;
          return { sameEl: window.__sbEl === document.getElementById('sb-load-range'), scale: g.state.env.trafficScale,
            label: document.getElementById('sb-load-val').textContent, demand: ev.demandMbps, cap: ev.capacityMbps, capOk: ev.capOk,
            sum: document.getElementById('sb-load-sum').textContent };
        })()""")
        pg.locator("#sb-load-range").evaluate("el => el.dispatchEvent(new Event('change', { bubbles: true }))")
        pg.wait_for_timeout(120)
        assert during["sameEl"] and during["scale"] == 2 and during["label"] == "200%" and during["demand"] > before["demand"] and not during["capOk"], (before, during)
        summary["traffic"] = {"from": before, "at200": during}
        pg.locator('#tools-body [data-sb-load="100"]').click()
        pg.wait_for_timeout(120)
        assert pg.evaluate("window.__EFIR__.state.env.trafficScale") == 1

        # 6. Repeater move by real map click + band + power + snap
        pg.locator('#tools-body [data-sb-preset="pair"]').click()
        pg.wait_for_timeout(150)
        pg.locator('#tools-body [data-sbtab="scenarios"]').click()
        pg.locator('#tools-body [data-scen="repeater"]').click()
        pg.wait_for_timeout(150)
        dacha_before = pg.evaluate("(() => { const c = window.__EFIR__.state.evalRes.clusters.find(c => c.id === 'dacha'); return { rsrp: c.centerRes.rsrp, sinr: c.centerRes.sinr, status: c.centerRes.status }; })()")
        pg.locator('#tools-body [data-sb-rp-pick]').click()
        pg.wait_for_timeout(100)
        assert pg.evaluate("window.__EFIR__.state.mapTool") == "repeater"
        click_world(pg, 1.36, 2.05)
        pg.wait_for_timeout(200)
        moved = pg.evaluate("""(() => {
          const g = window.__EFIR__, rp = g.state.env.repeater, c = g.state.evalRes.clusters.find(c => c.id === 'dacha');
          return { x: rp.x, y: rp.y, active: rp.active, tool: g.state.mapTool, ov: g.state.overlay,
            rsrp: c.centerRes.rsrp, sinr: c.centerRes.sinr, status: c.centerRes.status };
        })()""")
        assert abs(moved["x"] - 1.36) < 0.02 and abs(moved["y"] - 2.05) < 0.02 and moved["active"] and moved["sinr"] < dacha_before["sinr"] - 6, (dacha_before, moved)
        summary["repeater_dacha"] = {"before": dacha_before, "after": moved}
        shot(pg, "17_sandbox_repeater_dacha.png", audit)
        pg.keyboard.press("Escape")
        pg.wait_for_timeout(100)
        assert pg.evaluate("window.__EFIR__.state.mapTool") == "place"

        pg.locator('#tools-body [data-sb-rp-band="2600"]').click()
        pg.wait_for_timeout(180)
        b7 = pg.evaluate("(() => { const g = window.__EFIR__, sc = g.getRadioScenario(), r = sc.signals.find(s => s.kind === 'rogue'); return { band: g.state.env.repeater.bandId, center: g.spectrum.centerMHz, rogue: r && r.fcMHz }; })()")
        assert b7 == {"band": "2600", "center": 2648, "rogue": 2649}, b7
        pg.locator('#tools-body [data-sb-rp-pwr="38"]').click()
        pg.wait_for_timeout(120)
        lvl = pg.evaluate("window.__EFIR__.getRadioScenario().signals.find(s => s.kind === 'rogue').levelDbm")
        assert lvl == -60, lvl
        pg.locator("#snap-signal-btn").click()
        pg.wait_for_timeout(200)
        sn = pg.evaluate("({ vfo: window.__EFIR__.spectrum.vfoMHz, onRogue: window.__EFIR__.spectrum.inspectVfo().onRogue })")
        assert abs(sn["vfo"] - 2649) < 0.05 and sn["onRogue"], sn

        # 7. Save / load / export / import
        pg.locator('#tools-body [data-sb-rp-band="1800"]').click()
        pg.locator('#tools-body [data-sb-load="150"]').click()
        pg.wait_for_timeout(120)
        pg.locator('#tools-body [data-sb-io="save"]').click()
        pg.wait_for_timeout(150)
        assert pg.locator('#tools-body [data-sb-preset="saved"]').count() == 1
        with pg.expect_download() as dl:
            pg.locator('#tools-body [data-sb-io="export"]').click()
        exp_path = OUT / "sandbox_export_test.json"
        dl.value.save_as(str(exp_path))
        exported = json.loads(exp_path.read_text())
        exp_path.unlink(missing_ok=True)
        assert exported["kind"] == "sandbox-layout" and len(exported["stations"]) == 2 and exported["trafficScale"] == 1.5

        pg.locator('#tools-body [data-sb-preset="city"]').click()
        pg.wait_for_timeout(150)
        assert pg.evaluate("window.__EFIR__.state.stations.length") == 4
        pg.locator('#tools-body [data-sb-io="load"]').click()
        pg.wait_for_timeout(200)
        restored = pg.evaluate("(() => { const g = window.__EFIR__, rp = g.state.env.repeater; return { n: g.state.stations.length, tr: g.state.env.trafficScale, rx: rp && rp.x, preset: g.state.sandbox.preset }; })()")
        assert restored["n"] == 2 and restored["tr"] == 1.5 and abs(restored["rx"] - 1.36) < 0.01 and restored["preset"] == "saved", restored
        summary["restored"] = restored
        shot(pg, "18_sandbox_loaded_bench.png", audit)

        pg.locator('#tools-body [data-sb-preset="empty"]').click()
        pg.locator('#tools-body [data-sb-io="import"]').click()
        pg.wait_for_timeout(120)
        pg.locator("#sb-import-text").fill("{broken json")
        pg.get_by_text("⇪ Загрузить раскладку", exact=True).click()
        pg.wait_for_timeout(100)
        assert pg.locator("#sb-import-err").is_visible() and pg.locator(".modal-backdrop").count() == 1
        pg.locator("#sb-import-text").fill(json.dumps(exported))
        pg.get_by_text("⇪ Загрузить раскладку", exact=True).click()
        pg.wait_for_timeout(200)
        assert pg.locator(".modal-backdrop").count() == 0 and pg.evaluate("window.__EFIR__.state.stations.length") == 2

        # 8. Reset incidents (keeps traffic & stations)
        pg.locator('#tools-body [data-sbtab="scenarios"]').click()
        pg.locator('#tools-body [data-wx="rain"]').click()
        pg.locator('#tools-body [data-scen="mains"]').click()
        pg.wait_for_timeout(150)
        pg.locator('#tools-body [data-sb-reset]').first.click()
        pg.wait_for_timeout(150)
        rst = pg.evaluate("(() => { const g = window.__EFIR__, e = g.state.env; return { rp: e.repeater, wx: e.weather, mf: e.mainsFail, tr: e.trafficScale, batts: g.state.stations.map(s => s.batteryPct) }; })()")
        assert rst["rp"] is None and rst["wx"] == "clear" and rst["mf"] is None and rst["tr"] == 1.5 and all(v == 100 for v in rst["batts"]), rst

        # 9. D-AMPS lock enforced on crafted import after progress reset
        pg.evaluate("localStorage.removeItem('efir_progress_v1'); window.__EFIR__.progress = {};")
        crafted = json.loads(json.dumps(exported))
        crafted["stations"][0]["formatId"] = "damps"
        pg.locator('#tools-body [data-sb-io="import"]').click()
        pg.locator("#sb-import-text").fill(json.dumps(crafted))
        pg.get_by_text("⇪ Загрузить раскладку", exact=True).click()
        pg.wait_for_timeout(200)
        lock_res = pg.evaluate("({ fmts: window.__EFIR__.state.stations.map(s => s.formatId), ls: localStorage.getItem('efir_progress_v1') })")
        assert lock_res["fmts"][0] == "lte1800" and lock_res["ls"] is None, lock_res
        summary["lock_import_fmts"] = lock_res["fmts"]

        # 10. Mobile sandbox screenshot + saved deep link (#sandbox=saved)
        pg.evaluate("""() => {
          localStorage.setItem('efir_progress_v1', JSON.stringify({ m1: { stars: 2 }, m2: { stars: 3 }, m3: { stars: 2 } }));
        }""")
        pg.goto(URL + "#sandbox=saved", wait_until="load")
        pg.wait_for_timeout(350)
        deep = pg.evaluate("({ mid: window.__EFIR__.state.missionId, n: window.__EFIR__.state.stations.length, tr: window.__EFIR__.state.env.trafficScale, hidden: document.getElementById('start-screen').classList.contains('hidden') })")
        assert deep["mid"] == "sandbox" and deep["n"] == 2 and deep["tr"] == 1.5 and deep["hidden"], deep
        pg.set_viewport_size({"width": 390, "height": 844})
        pg.wait_for_timeout(250)
        shot(pg, "19_sandbox_mobile.png", audit)
        b.close()

    print("Sandbox summary:", json.dumps(summary, ensure_ascii=False))
    print("Magenta pixels per sandbox shot:", audit)
    print("Errors:", errs)
    if any(audit.values()) or errs:
        raise SystemExit(1)


if __name__ == "__main__":
    run()

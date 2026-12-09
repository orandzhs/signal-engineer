import glob
import io
import json
import os
from pathlib import Path
from PIL import Image
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "tests"
URL = (ROOT / "index.html").as_uri()


def find_chrome(p):
    cand = p.chromium.executable_path
    if os.path.exists(cand):
        return cand
    for pat in [
        "/opt/playwright/browsers/chromium-*/chrome-linux64/chrome",
        "/home/user/.cache/ms-playwright/chromium-*/chrome-linux64/chrome",
        "/opt/playwright/browsers/chromium_headless_shell-*/chrome-headless-shell-linux64/chrome-headless-shell",
    ]:
        hits = sorted(glob.glob(pat), reverse=True)
        if hits:
            return hits[0]
    return None


def magenta_pixels(path):
    """Count unmistakably pink/magenta pixels: both red and blue clearly above green."""
    im = Image.open(path).convert("RGB")
    im.thumbnail((960, 960))
    n = 0
    pixels = im.get_flattened_data() if hasattr(im, 'get_flattened_data') else im.getdata()
    for r, g, b in pixels:
        if r > 118 and r > g + 28 and b > g + 16:
            n += 1
    return n


def shot(page, name, audit):
    path = OUT / name
    page.screenshot(path=str(path))
    bad = magenta_pixels(path)
    audit[name] = bad
    return path


def click_pad(page, x, y):
    pt = page.evaluate(f"""() => {{
      const g = window.__EFIR__;
      const r = document.getElementById('main-canvas').getBoundingClientRect();
      g.mapView.layout(r.width, r.height);
      const s = g.mapView.toScreen({x}, {y});
      return {{ x: r.left + s.x, y: r.top + s.y }};
    }}""")
    page.mouse.click(pt["x"], pt["y"])


def main():
    errors = []
    audit = {}
    with sync_playwright() as p:
        kw = {"headless": True, "args": ["--no-sandbox", "--allow-file-access-from-files"]}
        exe = find_chrome(p)
        if exe:
            kw["executable_path"] = exe
        browser = p.chromium.launch(**kw)
        page = browser.new_page(viewport={"width": 1440, "height": 900}, device_scale_factor=1)
        page.on("pageerror", lambda e: errors.append(f"pageerror: {e}"))
        page.on("console", lambda m: errors.append(f"console.{m.type}: {m.text}") if m.type == "error" else None)

        # ---- Boot: calm start screen, full CSS parsed, D-AMPS locked at 0/3 ----
        page.goto(URL, wait_until="load")
        page.wait_for_timeout(800)
        assert page.locator("#start-screen").is_visible(), "start screen missing on boot"
        assert page.locator(".modal-backdrop").count() == 0, "unexpected blocking modal over start screen"
        n_rules = page.evaluate("document.styleSheets[0].cssRules.length")
        assert n_rules > 400, f"CSS silently truncated: {n_rules} rules"
        assert "0/3" in page.locator("#start-damps-pill").inner_text()
        assert page.locator("#start-sandbox").count() == 0 and page.locator("#start-levels").is_visible(), "sandbox should be accessed through levels"
        shot(page, "01_start.png", audit)

        # Static backdrop should NOT redraw every frame by default; framed monitor stays live.
        bg_a = page.evaluate("document.getElementById('start-waterfall').toDataURL()")
        page.wait_for_timeout(450)
        bg_b = page.evaluate("document.getElementById('start-waterfall').toDataURL()")
        assert bg_a == bg_b, "start backdrop is animating by default (sensory noise)"

        # Locked D-AMPS on start -> archive explainer, never enters console as unlocked.
        page.locator('[data-mon-fmt="damps"]').click()
        page.locator("#start-try-format").click()
        page.wait_for_timeout(200)
        assert page.locator(".modal-backdrop").count() == 1, "archive/lock modal missing for locked D-AMPS"
        assert page.locator("#start-screen").is_visible()
        shot(page, "01b_start_archive_lock.png", audit)
        page.keyboard.press("Escape")
        page.wait_for_timeout(150)

        # ---- Level 1 ----
        page.locator("#start-primary").click()
        page.wait_for_timeout(450)
        assert not page.locator("#start-screen").is_visible()
        assert page.evaluate("window.__EFIR__.state.missionId") == "m1"
        sdr_init = page.evaluate("""({
          muted: window.__EFIR__.audio.rxMuted, enabled: window.__EFIR__.audio.enabled, hasCtx: !!window.__EFIR__.audio.ctx,
          pressed: document.getElementById('sdr-audio-btn').getAttribute('aria-pressed'),
          chips: document.querySelectorAll('#sdr-bands [data-sdr-band]').length,
          locked: document.querySelector('#sdr-bands [data-sdr-band="800"]').classList.contains('locked'),
          rows: document.querySelectorAll('#sdr-signals [data-sig-fc]').length,
        })""")
        assert sdr_init["muted"] and not sdr_init["enabled"] and not sdr_init["hasCtx"] and sdr_init["pressed"] == "false" and sdr_init["chips"] == 6 and sdr_init["locked"] and sdr_init["rows"] >= 1, sdr_init
        shot(page, "02_m1_mast.png", audit)

        for sid in ["mast", "panels", "rrh", "bbu", "battery", "backhaul"]:
            page.locator(f'#tools-body [data-build="{sid}"]').click()
            page.wait_for_timeout(80)
        placed = page.evaluate("window.__EFIR__.state.build.placed.size")
        assert placed == 6, f"expected 6 placed, got {placed}"
        for i in range(4):
            page.locator(f'#tools-body [data-cable="{i}"]').click()
            page.wait_for_timeout(80)
        page.locator('[data-a="commission"]').click()
        page.wait_for_timeout(3800)
        assert page.locator(".debrief-score").count() == 1, "M1 debrief missing"
        m1 = page.evaluate("({pts: window.__EFIR__.state.evalRes.covPct, power: window.__EFIR__.state.build.powerOn})")
        shot(page, "03_m1_debrief.png", audit)

        # ---- Level 2: next-format picker, multi-format cost/capacity, D-AMPS lock ----
        page.locator(".modal-foot .btn-accent").click()
        page.wait_for_timeout(350)
        assert page.evaluate("window.__EFIR__.state.missionId") == "m2"

        # Next BS format in right dock -> LTE 2600 costs +2 over LTE 1800.
        page.locator('#tools-body [data-next-fmt="lte2600"]').click()
        page.wait_for_timeout(120)
        click_pad(page, 1.50, 1.42)
        page.wait_for_timeout(250)
        bs1 = page.evaluate("(() => { const g = window.__EFIR__; const s = g.state.stations[0]; return { fmt: s.formatId, cost: g.stationCost(s), spent: g.spent() }; })()")
        assert bs1["fmt"] == "lte2600" and bs1["spent"] == 40, bs1
        # Return next format to LTE 1800 and place P2.
        page.evaluate("window.__EFIR__.setNextFormat('lte1800')")
        click_pad(page, 3.42, 2.08)
        page.wait_for_timeout(250)
        # Switch BS-1 back to LTE 1800 via right dock category 3.
        page.evaluate("window.__EFIR__.selectStation('bs1')") if page.evaluate("!!window.__EFIR__.selectStation") else page.evaluate("() => { const g = window.__EFIR__; g.state.selectedBsId = 'bs1'; g.state.antennaCat = 'band'; g.state.mapCardOpen = false; g.renderTools(); }")
        page.wait_for_timeout(150)
        page.locator('#tools-body [data-antcat="band"]').click()
        page.wait_for_timeout(100)
        page.locator('#tools-body [data-fmt="lte1800"]').click()
        page.wait_for_timeout(150)
        m2 = page.evaluate("({cov: window.__EFIR__.state.evalRes.covPct, qual: window.__EFIR__.state.evalRes.qualPct, n: window.__EFIR__.state.stations.length, spent: window.__EFIR__.spent()})")
        assert m2["n"] == 2 and m2["spent"] == 76 and m2["cov"] >= 90 and m2["qual"] >= 85, m2
        shot(page, "04_m2_map.png", audit)

        # Open BS-2 on-map card by real map click.
        click_pad(page, 3.42, 2.08)
        page.wait_for_timeout(250)
        pop = page.locator("#map-bs-popover")
        assert pop.is_visible(), "on-map station card missing after clicking BS-2"
        for cid in ["mount", "aim", "band", "link"]:
            pop.locator(f'[data-antcat="{cid}"]').click()
            page.wait_for_timeout(100)
            assert pop.locator(".map-card-body").inner_text().strip(), f"empty category {cid}"
        pop.locator('[data-antcat="aim"]').click()
        page.wait_for_timeout(100)
        az0 = page.evaluate("window.__EFIR__.state.stations.find(s => s.id === window.__EFIR__.state.selectedBsId).azimuth")
        pop.locator('[data-tilt="8"]').click()
        page.wait_for_timeout(100)
        pop.locator('[data-rot="15"]').click()
        page.wait_for_timeout(120)
        aim_st = page.evaluate("(() => { const s = window.__EFIR__.state.stations.find(o => o.id === window.__EFIR__.state.selectedBsId); return { az: s.azimuth, tilt: s.tilt }; })()")
        assert aim_st["tilt"] == 8 and aim_st["az"] == (az0 + 15) % 360, aim_st
        pop.locator('[data-autoaim]').click()
        page.wait_for_timeout(120)
        shot(page, "04b_m2_map_popover_aim.png", audit)

        pop.locator('[data-antcat="band"]').click()
        page.wait_for_timeout(120)
        assert pop.locator(".fmt-card").count() == 6, "expected 6 BS formats"
        # D-AMPS still locked after 2/3 shifts.
        pop.locator('[data-fmt="damps"]').click()
        page.wait_for_timeout(150)
        assert page.evaluate("window.__EFIR__.state.stations.find(s => s.id === window.__EFIR__.state.selectedBsId).formatId") == "lte1800"
        if page.locator(".modal-backdrop").count():
            page.keyboard.press("Escape")
            page.wait_for_timeout(120)
        # 5G NR 3500: +4 cost, ~450 Mbps.
        pop.locator('[data-fmt="nr3500"]').click()
        page.wait_for_timeout(180)
        nr = page.evaluate("(() => { const g = window.__EFIR__; const s = g.state.evalRes.stations.find(o => o.id === g.state.selectedBsId); return { fmt: s.formatId, cap: s.capMbps, spent: g.spent(), band: document.getElementById('sdr-band-label').textContent }; })()")
        assert nr["fmt"] == "nr3500" and nr["cap"] == 450 and nr["spent"] == 80 and "3500" in nr["band"], nr
        shot(page, "04c_m2_popover_5g.png", audit)
        # Voice-only 2G: -3 cost, voice/SMS load note; then restore LTE 1800.
        pop.locator('[data-fmt="gsm900"]').click()
        page.wait_for_timeout(150)
        assert "голос" in pop.locator(".map-card-body").inner_text().lower()
        pop.locator('[data-fmt="lte1800"]').click()
        page.wait_for_timeout(150)
        cost0 = page.evaluate("window.__EFIR__.spent()")
        pop.locator('[data-pwr="49"]').click()
        page.wait_for_timeout(120)
        cost1 = page.evaluate("window.__EFIR__.spent()")
        assert (cost0, cost1) == (76, 78), (cost0, cost1)
        pop.locator('[data-pwr="46"]').click()
        page.wait_for_timeout(120)
        page.locator('[data-a="submit"]').click()
        page.wait_for_timeout(400)
        assert page.locator(".debrief-score").count() == 1, f"M2 debrief missing: {m2}"
        shot(page, "05_m2_debrief.png", audit)

        # ---- Level 3: repaired SDR + waterfall ----
        page.locator(".modal-foot .btn-accent").click()
        page.wait_for_timeout(400)
        shot(page, "06_m3_case1_map.png", audit)
        page.locator('[data-inspect="spectrum"]').click()
        page.wait_for_timeout(1200)
        wf0 = page.evaluate("""() => {
          const g = window.__EFIR__;
          const v = g.spectrum.views.get(document.getElementById('main-canvas'));
          const c = v.wf, ctx = c.getContext('2d');
          const band = (y0, y1) => {
            const d = ctx.getImageData(0, y0, c.width, Math.max(1, y1 - y0)).data;
            let sum = 0, mx = 0, n = 0;
            const lum = [];
            for (let i = 0; i < d.length; i += 4) { const l = (d[i] + d[i+1] + d[i+2]) / 3; sum += l; if (l > mx) mx = l; lum.push(l); n++; }
            lum.sort((a, b) => a - b);
            return { mean: sum / n, median: lum[Math.floor(n / 2)] || 0, max: mx };
          };
          return { h: c.height, w: c.width, top: band(0, 12), bot: band(c.height - 12, c.height), binsMax: Math.max(...g.spectrum.bins), url: c.toDataURL() };
        }""")
        assert wf0["binsMax"] > -70, f"carriers missing from FFT: {wf0['binsMax']}"
        assert wf0["top"]["max"] > 90 and wf0["bot"]["max"] > 90, f"waterfall not fully prefilled top/bottom: {wf0}"
        # Median tracks the dark noise background itself; mean also includes the bright rogue column (random phase/wobble).
        assert wf0["bot"]["median"] < 45 and wf0["top"]["median"] < 45, f"noise floor too bright / overstimulating: {wf0}"
        assert wf0["bot"]["mean"] < 62, f"waterfall overall too bright: {wf0['bot']}"
        page.wait_for_timeout(550)
        wf1 = page.evaluate("window.__EFIR__.spectrum.views.get(document.getElementById('main-canvas')).wf.toDataURL()")
        assert wf0["url"] != wf1, "waterfall is not scrolling"
        shot(page, "07_m3_sdr.png", audit)

        page.locator("#snap-signal-btn").click()
        page.wait_for_timeout(450)
        snap = page.evaluate("""() => {
          const g = window.__EFIR__;
          const c = g.spectrum.views.get(document.getElementById('main-canvas')).wf;
          const ctx = c.getContext('2d');
          const peakX = y0 => {
            const d = ctx.getImageData(0, y0, c.width, 6).data;
            let best = -1, bx = 0;
            for (let x = 0; x < c.width; x++) {
              let l = 0;
              for (let r = 0; r < 6; r++) { const i = (r * c.width + x) * 4; l += d[i] + d[i+1] + d[i+2]; }
              if (l > best) { best = l; bx = x; }
            }
            return bx;
          };
          return { vfo: g.spectrum.vfoMHz, onRogue: g.spectrum.inspectVfo().onRogue, sub: document.getElementById('case-mark-vfo-sub').textContent, xTop: peakX(1), xBot: peakX(c.height - 7) };
        }""")
        assert abs(snap["vfo"] - 1809.4) < 0.05 and snap["onRogue"], snap
        assert "можно фиксировать" in snap["sub"], snap["sub"]
        assert abs(snap["xTop"] - snap["xBot"]) <= 8, f"waterfall sheared after recenter: {snap}"
        shot(page, "07b_m3_sdr_snapped.png", audit)
        page.locator("#mark-peak-btn").click()
        page.wait_for_timeout(200)
        assert page.evaluate("window.__EFIR__.state.caseState.markerOk"), "marker on rogue peak failed"
        page.locator('[data-case-act="reboot"]').click()
        page.wait_for_timeout(180)
        page.locator('[data-case-act="suppress"]').click()
        page.wait_for_timeout(300)
        page.locator(".modal-foot .btn-accent").click()
        page.wait_for_timeout(3600)

        # Case 2: crane in RRL corridor
        idx = page.evaluate("window.__EFIR__.state.caseState.index")
        assert idx == 1, f"expected case 2, got {idx}"
        page.locator('[data-inspect="rrl"]').click()
        page.wait_for_timeout(350)
        shot(page, "08_m3_rrl_profile.png", audit)
        page.locator('[data-case-act="clearpath"]').click()
        page.wait_for_timeout(300)
        page.locator(".modal-foot .btn-accent").click()
        page.wait_for_timeout(3600)

        # Case 3: storm (OTDR + battery + dispatch)
        idx = page.evaluate("window.__EFIR__.state.caseState.index")
        assert idx == 2, f"expected case 3, got {idx}"
        page.locator('[data-inspect="otdr"]').click()
        page.wait_for_timeout(300)
        shot(page, "09_m3_otdr.png", audit)
        page.locator('[data-inspect="cabinet"]').click()
        page.wait_for_timeout(250)
        page.locator('[data-case-act="dispatch"]').click()
        page.wait_for_timeout(300)
        page.locator(".modal-foot .btn-accent").click()
        page.wait_for_timeout(3800)
        assert page.locator(".debrief-score").count() == 1, "M3 final debrief missing"
        assert page.locator(".unlock-banner").count() == 1, "D-AMPS unlock banner missing after 3/3 shifts"
        shot(page, "10_m3_debrief.png", audit)
        with page.expect_download() as dl_info:
            page.get_by_text("▣ Карточка PNG", exact=True).click()
        png_path = OUT / "scorecard_test.png"
        dl_info.value.save_as(str(png_path))
        audit["scorecard_test.png"] = magenta_pixels(png_path)

        # ---- Unlocked D-AMPS: sandbox handoff + placing D-AMPS in M2 ----
        page.get_by_text("D-AMPS в песочнице", exact=True).click()
        page.wait_for_timeout(400)
        da = page.evaluate("(() => { const g = window.__EFIR__; const s = g.state.stations.find(o => o.id === g.state.selectedBsId); return { mid: g.state.missionId, fmt: s.formatId, next: g.state.nextFormatId, cost: g.stationCost(s), band: document.getElementById('sdr-band-label').textContent }; })()")
        assert da["mid"] == "sandbox" and da["fmt"] == "damps" and da["next"] == "damps" and "800" in da["band"], da
        shot(page, "10b_damps_sandbox.png", audit)

        # Sandbox scenarios still work.
        page.locator('[data-sbtab="scenarios"]').click()
        page.wait_for_timeout(120)
        page.locator('[data-scen="repeater"]').click()
        page.wait_for_timeout(250)
        shot(page, "11_sandbox_repeater.png", audit)

        # ---- Sandbox constructor: free smeta up to 6 BS, presets, traffic slider, movable repeater, save/load/JSON ----
        sb_limits = page.evaluate("({ max: window.__EFIR__.state.maxStations, budK: document.getElementById('hud-budget-k').textContent })")
        assert sb_limits == {"max": 6, "budK": "Смета"}, sb_limits
        for pid, want_n in [("empty", 0), ("city", 4), ("pair", 2)]:
            page.locator(f'#tools-body [data-sb-preset="{pid}"]').click()
            page.wait_for_timeout(140)
            assert page.evaluate("window.__EFIR__.state.stations.length") == want_n, pid

        page.locator('#tools-body [data-sbtab="scenarios"]').click()
        page.wait_for_timeout(100)
        tr_before = page.evaluate("(() => { const ev = window.__EFIR__.state.evalRes; window.__sbEl = document.getElementById('sb-load-range'); return { d: ev.demandMbps, cap: ev.capacityMbps, ok: ev.capOk }; })()")
        assert tr_before["ok"], tr_before
        page.locator("#sb-load-range").evaluate("el => { el.value = '200'; el.dispatchEvent(new Event('input', { bubbles: true })); }")
        page.wait_for_timeout(100)
        tr_200 = page.evaluate("(() => { const g = window.__EFIR__, ev = g.state.evalRes; return { sameEl: window.__sbEl === document.getElementById('sb-load-range'), scale: g.state.env.trafficScale, d: ev.demandMbps, ok: ev.capOk, label: document.getElementById('sb-load-val').textContent }; })()")
        assert tr_200["sameEl"] and tr_200["scale"] == 2 and tr_200["d"] > tr_before["d"] and not tr_200["ok"] and tr_200["label"] == "200%", tr_200
        page.locator("#sb-load-range").evaluate("el => el.dispatchEvent(new Event('change', { bubbles: true }))")
        page.locator('#tools-body [data-sb-load="100"]').click()
        page.wait_for_timeout(100)

        # Move rogue repeater by a real map click near dachas: RSRP unchanged, SINR collapses.
        page.locator('#tools-body [data-scen="repeater"]').click()
        page.wait_for_timeout(120)
        d0 = page.evaluate("(() => { const c = window.__EFIR__.state.evalRes.clusters.find(c => c.id === 'dacha').centerRes; return { rsrp: c.rsrp, sinr: c.sinr }; })()")
        page.locator('#tools-body [data-sb-rp-pick]').click()
        click_pad(page, 1.36, 2.05)
        page.wait_for_timeout(180)
        d1 = page.evaluate("(() => { const g = window.__EFIR__, rp = g.state.env.repeater, c = g.state.evalRes.clusters.find(c => c.id === 'dacha').centerRes; return { x: rp.x, y: rp.y, rsrp: c.rsrp, sinr: c.sinr, tool: g.state.mapTool }; })()")
        assert abs(d1["x"] - 1.36) < 0.02 and abs(d1["y"] - 2.05) < 0.02 and abs(d1["rsrp"] - d0["rsrp"]) < 0.01 and d1["sinr"] < d0["sinr"] - 6, (d0, d1)
        shot(page, "11b_sandbox_repeater_moved.png", audit)
        page.keyboard.press("Escape")
        page.wait_for_timeout(80)
        assert page.evaluate("window.__EFIR__.state.mapTool") == "place"

        page.locator('#tools-body [data-sb-rp-band="2600"]').click()
        page.wait_for_timeout(150)
        page.locator("#snap-signal-btn").click()
        page.wait_for_timeout(150)
        b7 = page.evaluate("({ vfo: window.__EFIR__.spectrum.vfoMHz, onRogue: window.__EFIR__.spectrum.inspectVfo().onRogue, center: window.__EFIR__.spectrum.centerMHz })")
        assert abs(b7["vfo"] - 2649) < 0.05 and b7["onRogue"] and b7["center"] > 2400, b7
        page.locator('#tools-body [data-sb-rp-band="1800"]').click()
        page.locator('#tools-body [data-sb-load="150"]').click()
        page.wait_for_timeout(100)

        # Save -> switch preset -> load; export JSON; import invalid + valid; reset incidents.
        page.locator('#tools-body [data-sb-io="save"]').click()
        page.wait_for_timeout(120)
        assert page.locator('#tools-body [data-sb-preset="saved"]').count() == 1
        with page.expect_download() as sb_dl:
            page.locator('#tools-body [data-sb-io="export"]').click()
        sb_json_path = OUT / "sandbox_export_test.json"
        sb_dl.value.save_as(str(sb_json_path))
        sb_exported = json.loads(sb_json_path.read_text())
        sb_json_path.unlink(missing_ok=True)
        assert sb_exported["kind"] == "sandbox-layout" and sb_exported["trafficScale"] == 1.5 and len(sb_exported["stations"]) == 2

        page.locator('#tools-body [data-sb-preset="city"]').click()
        page.wait_for_timeout(120)
        page.locator('#tools-body [data-sb-io="load"]').click()
        page.wait_for_timeout(180)
        sb_back = page.evaluate("(() => { const g = window.__EFIR__, rp = g.state.env.repeater; return { n: g.state.stations.length, tr: g.state.env.trafficScale, rx: rp && rp.x, preset: g.state.sandbox.preset }; })()")
        assert sb_back["n"] == 2 and sb_back["tr"] == 1.5 and abs(sb_back["rx"] - 1.36) < 0.01 and sb_back["preset"] == "saved", sb_back
        shot(page, "11c_sandbox_saved_loaded.png", audit)

        page.locator('#tools-body [data-sb-io="import"]').click()
        page.locator("#sb-import-text").fill("{broken")
        page.get_by_text("⇪ Загрузить раскладку", exact=True).click()
        page.wait_for_timeout(80)
        assert page.locator("#sb-import-err").is_visible() and page.locator(".modal-backdrop").count() == 1
        page.locator("#sb-import-text").fill(json.dumps(sb_exported))
        page.get_by_text("⇪ Загрузить раскладку", exact=True).click()
        page.wait_for_timeout(160)
        assert page.locator(".modal-backdrop").count() == 0
        page.locator('#tools-body [data-sbtab="scenarios"]').click()
        page.locator('#tools-body [data-wx="rain"]').click()
        page.locator('#tools-body [data-scen="mains"]').click()
        page.wait_for_timeout(100)
        page.locator('#tools-body [data-sb-reset]').first.click()
        page.wait_for_timeout(120)
        sb_rst = page.evaluate("(() => { const g = window.__EFIR__, e = g.state.env; return { rp: e.repeater, wx: e.weather, mf: e.mainsFail, tr: e.trafficScale, batts: g.state.stations.map(s => s.batteryPct) }; })()")
        assert sb_rst["rp"] is None and sb_rst["wx"] == "clear" and sb_rst["mf"] is None and sb_rst["tr"] == 1.5 and all(v == 100 for v in sb_rst["batts"]), sb_rst
        sb_summary = {"traffic100": tr_before, "traffic200": tr_200, "dachaBefore": d0, "dachaAfter": d1, "restored": sb_back}

        # Place a new D-AMPS BS through the real next-format picker in M2.
        page.evaluate("window.__EFIR__.startMission('m2')")
        page.wait_for_timeout(250)
        page.locator('#tools-body [data-next-fmt="damps"]').click()
        page.wait_for_timeout(100)
        click_pad(page, 1.50, 1.42)
        page.wait_for_timeout(250)
        da_new = page.evaluate("(() => { const g = window.__EFIR__; const s = g.state.stations[0]; return { fmt: s.formatId, cost: g.stationCost(s), spent: g.spent() }; })()")
        assert da_new["fmt"] == "damps" and da_new["spent"] == 34, da_new

        # ---- Pitch, training, scale, contrast toggle ----
        page.locator('[data-action="open-pitch"]').first.click()
        page.wait_for_timeout(200)
        page.locator('[data-pt="spread"]').click()
        shot(page, "12_pitch.png", audit)
        page.keyboard.press("Escape")

        page.locator('[data-action="open-training"]').first.click()
        page.wait_for_timeout(250)
        assert page.locator(".train-layout").count() == 1
        page.locator(".train-opt").nth(1).click()
        page.wait_for_timeout(200)
        shot(page, "12b_training.png", audit)
        page.locator("[data-practice]").first.click()
        page.wait_for_timeout(350)
        assert page.locator(".modal-backdrop").count() == 0, "practice did not close training modal"

        page.locator("#ui-zoom-in").click()
        page.wait_for_timeout(180)
        assert page.evaluate("document.getElementById('app').dataset.uiscale") == "130"
        shot(page, "12c_ui_130.png", audit)
        page.locator("#accent-btn").click()
        page.wait_for_timeout(120)
        chrome = page.evaluate("({ acc: document.getElementById('app').dataset.accent, con: document.getElementById('app').dataset.contrast, label: document.getElementById('accent-btn').textContent })")
        assert chrome["acc"] == "white" and chrome["con"] == "high" and "Маджент" not in chrome["label"] and "Т2" not in chrome["label"], chrome
        page.locator("#accent-btn").click()
        page.locator("#ui-zoom-out").click()
        page.wait_for_timeout(120)

        # ---- Start screen now shows 3/3 & unlocked archive ----
        page.locator("#brand-btn").click()
        page.wait_for_timeout(250)
        assert page.locator("#start-screen").is_visible()
        assert "3/3" in page.locator("#start-damps-pill").inner_text()
        shot(page, "12d_start_unlocked.png", audit)
        page.keyboard.press("Escape")
        page.wait_for_timeout(150)

        # ---- Mobile layout ----
        page.set_viewport_size({"width": 390, "height": 844})
        page.wait_for_timeout(300)
        page.evaluate("window.__EFIR__.startMission('m2')")
        page.wait_for_timeout(350)
        shot(page, "13_mobile.png", audit)
        page.locator('#mobile-nav [data-dock="right"]').click()
        page.wait_for_timeout(250)
        page.locator('#tools-body [data-next-fmt="lte1800"]').first.wait_for(state="visible")
        shot(page, "14_mobile_task.png", audit)

        # ---- Reset progress relocks D-AMPS everywhere ----
        page.set_viewport_size({"width": 1440, "height": 900})
        page.wait_for_timeout(200)
        page.evaluate("window.__EFIR__.openMissions({ canClose: true })")
        page.wait_for_timeout(200)
        page.locator("[data-reset-progress]").click()
        page.wait_for_timeout(250)
        relock = page.evaluate("({ prog: window.__EFIR__.progress, ls: localStorage.getItem('efir_progress_v1') })")
        assert relock["prog"] == {} and relock["ls"] is None, relock
        page.keyboard.press("Escape")
        page.evaluate("window.__EFIR__.showStartScreen()")
        page.wait_for_timeout(250)
        assert "0/3" in page.locator("#start-damps-pill").inner_text()
        shot(page, "15_reset_relock.png", audit)

        # Direct menubar entry into sandbox + crafted D-AMPS JSON import stays locked at 0/3.
        page.keyboard.press("Escape")
        page.wait_for_timeout(100)
        page.locator('[data-action="open-sandbox"]').click()
        page.wait_for_timeout(180)
        assert page.evaluate("window.__EFIR__.state.missionId") == "sandbox"
        crafted = json.loads(json.dumps(sb_exported))
        crafted["stations"][0]["formatId"] = "damps"
        page.locator('#tools-body [data-sb-io="import"]').click()
        page.locator("#sb-import-text").fill(json.dumps(crafted))
        page.get_by_text("⇪ Загрузить раскладку", exact=True).click()
        page.wait_for_timeout(180)
        lock_fmts = page.evaluate("window.__EFIR__.state.stations.map(s => s.formatId)")
        assert lock_fmts[0] == "lte1800" and page.evaluate("localStorage.getItem('efir_progress_v1')") is None, lock_fmts
        for w in [1440, 1240, 900, 390]:
            page.set_viewport_size({"width": w, "height": 860})
            page.wait_for_timeout(100)
            fit = page.evaluate("(() => { const m = document.getElementById('menubar'); return m.scrollWidth <= m.clientWidth + 1; })()")
            assert fit, f"menubar overflow at {w}px"
        page.set_viewport_size({"width": 1440, "height": 900})
        page.evaluate("window.__EFIR__.showStartScreen()")
        page.wait_for_timeout(150)
        page.evaluate("window.__EFIR__.startScreen.close({ silent: true })")

        # Runtime computed-style check on visible DOM: no magenta color/background/border.
        dom_mag = page.evaluate("""() => {
          const bad = [];
          const check = (v, sel, prop) => {
            const m = v && v.match(/rgba?\\(\\s*(\\d+)\\s*,\\s*(\\d+)\\s*,\\s*(\\d+)/);
            if (!m) return;
            const r = +m[1], g = +m[2], b = +m[3];
            if (r > 118 && r > g + 28 && b > g + 16) bad.push({ sel, prop, v });
          };
          for (const el of document.querySelectorAll('body *')) {
            const r = el.getBoundingClientRect();
            if (!r.width || !r.height) continue;
            const cs = getComputedStyle(el);
            if (cs.display === 'none' || cs.visibility === 'hidden') continue;
            const sel = el.id ? '#' + el.id : el.tagName.toLowerCase() + '.' + String(el.className).split(' ')[0];
            check(cs.color, sel, 'color'); check(cs.backgroundColor, sel, 'bg');
            check(cs.borderTopColor, sel, 'border'); check(cs.outlineColor, sel, 'outline');
          }
          return bad.slice(0, 10);
        }""")
        assert not dom_mag, f"magenta in computed DOM styles: {dom_mag}"

        progress = page.evaluate("JSON.parse(localStorage.getItem('efir_progress_v1') || '{}')")
        browser.close()

    bad_shots = {k: v for k, v in audit.items() if v > 0}
    print("CSS rules:", n_rules)
    print("M1:", m1)
    print("M2:", m2)
    print("Waterfall:", {k: v for k, v in wf0.items() if k != "url"})
    print("Snap:", snap)
    print("D-AMPS sandbox:", da, "new M2 D-AMPS:", da_new)
    print("Sandbox constructor:", sb_summary)
    print("Magenta pixels per shot:", audit)
    print("Errors:", errors)
    if bad_shots:
        raise SystemExit(f"magenta pixels found: {bad_shots}")
    if errors:
        raise SystemExit(1)


if __name__ == "__main__":
    main()

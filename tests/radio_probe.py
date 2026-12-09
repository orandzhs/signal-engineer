"""Focused browser checks for multi-band SDR signals & default-muted VFO audio (file://, headless)."""
import json
import sys
from pathlib import Path
from playwright.sync_api import sync_playwright

sys.path.insert(0, str(Path(__file__).resolve().parent))
from smoke import find_chrome, URL, shot  # noqa: E402


def run():
    audit = {}
    summary = {"bands": {}, "audio": {}}
    errs = []
    with sync_playwright() as p:
        kw = {"headless": True, "args": ["--no-sandbox", "--allow-file-access-from-files"]}
        exe = find_chrome(p)
        if exe:
            kw["executable_path"] = exe
        b = p.chromium.launch(**kw)
        ctx = b.new_context(viewport={"width": 1440, "height": 900}, accept_downloads=True)
        pg = ctx.new_page()
        pg.on("pageerror", lambda e: errs.append(f"pageerror: {e}"))
        pg.on("console", lambda m: errs.append(f"console.{m.type}: {m.text}") if m.type == "error" else None)

        pg.goto(URL + "#play", wait_until="load")
        pg.wait_for_timeout(400)

        # 1. Safe default: no AudioContext yet, master off, VFO monitor explicitly muted.
        init = pg.evaluate("""(() => {
          const g = window.__EFIR__, btn = document.getElementById('sdr-audio-btn');
          return {
            enabled: g.audio.enabled, rxMuted: g.audio.rxMuted, hasCtx: !!g.audio.ctx, audible: g.audio.isRxAudible(),
            pressed: btn.getAttribute('aria-pressed'), label: document.getElementById('sdr-audio-label').textContent,
            sub: document.getElementById('sdr-audio-sub').textContent,
            chips: [...document.querySelectorAll('#sdr-bands [data-sdr-band]')].map(x => x.dataset.sdrBand),
            active: document.querySelector('#sdr-bands [data-sdr-band].active')?.dataset.sdrBand,
            locked800: document.querySelector('#sdr-bands [data-sdr-band="800"]').classList.contains('locked'),
            sigRows: document.querySelectorAll('#sdr-signals [data-sig-fc]').length,
          };
        })()""")
        assert init["enabled"] is False and init["rxMuted"] is True and init["hasCtx"] is False and init["audible"] is False, init
        assert init["pressed"] == "false" and "мьют" in init["label"].lower() and init["sub"].startswith("Мьют"), init
        assert init["chips"] == ["900", "1800", "2100", "2600", "3500", "800"] and init["active"] == "1800", init
        assert init["locked800"] is True and init["sigRows"] >= 1, init
        summary["init"] = init

        # Master console sound ON must NOT unmute the receiver monitor.
        pg.locator("#audio-btn").click()
        pg.wait_for_timeout(250)
        master_only = pg.evaluate("({ en: window.__EFIR__.audio.enabled, muted: window.__EFIR__.audio.rxMuted, target: window.__EFIR__.audio.lastRxTarget, pressed: document.getElementById('sdr-audio-btn').getAttribute('aria-pressed') })")
        assert master_only == {"en": True, "muted": True, "target": 0, "pressed": "false"}, master_only
        pg.locator("#audio-btn").click()  # back to fully off; rxMuted stays true
        pg.wait_for_timeout(150)

        # Locked D-AMPS chip opens archive explanation instead of tuning archive carriers.
        c_before = pg.evaluate("window.__EFIR__.spectrum.centerMHz")
        pg.locator('#sdr-bands [data-sdr-band="800"]').click()
        pg.wait_for_timeout(200)
        lock_click = pg.evaluate("({ center: window.__EFIR__.spectrum.centerMHz, modal: document.querySelector('.modal-backdrop')?.innerText || '', sigKinds: window.__EFIR__.getRadioScenario().signals.map(s => s.kind) })")
        assert lock_click["center"] == c_before and "Архив частот" in lock_click["modal"] and "0 из 3" in lock_click["modal"], lock_click
        assert "damps" not in lock_click["sigKinds"], lock_click
        shot(pg, "20_sdr_damps_locked.png", audit)
        pg.keyboard.press("Escape")
        pg.wait_for_timeout(150)

        # 2. Real-click every open band on an active bench: visible carriers above noise, prefilled waterfall, clickable rows.
        pg.evaluate("window.__EFIR__.openSandbox({ preset: 'pair', silent: true })")
        pg.wait_for_timeout(220)
        for band, needle in [("900", "900"), ("2100", "2100"), ("2600", "2600"), ("3500", "3500"), ("1800", "1800")]:
            pg.locator(f'#sdr-bands [data-sdr-band="{band}"]').click()
            pg.wait_for_timeout(260)
            info = pg.evaluate("""(() => {
              const g = window.__EFIR__, sc = g.getRadioScenario();
              const v = g.spectrum.views.get(document.getElementById('spectrum-mini'));
              const wctx = v.wf.getContext('2d');
              const rowStat = y => { const d = wctx.getImageData(0, y, v.wf.width, 1).data; const arr = []; for (let i = 0; i < d.length; i += 4) arr.push(Math.max(d[i], d[i+1], d[i+2])); arr.sort((a, b) => a - b); return { max: arr[arr.length - 1] || 0, med: arr[Math.floor(arr.length / 2)] || 0 }; };
              const rowMax = y => rowStat(y).max;
              const rowContrast = y => { const st = rowStat(y); return st.max - st.med; };
              return {
                active: document.querySelector('#sdr-bands [data-sdr-band].active')?.dataset.sdrBand,
                label: document.getElementById('sdr-band-label').textContent,
                center: g.spectrum.centerMHz, vfo: g.spectrum.vfoMHz,
                n: sc.signals.length, noise: sc.noiseDbm,
                loud: sc.signals.filter(s => s.levelDbm > sc.noiseDbm + 10).length,
                binsMax: Math.max(...g.spectrum.bins),
                wfTop: rowMax(2), wfBot: rowMax(v.wf.height - 3), wfTopC: rowContrast(2), wfBotC: rowContrast(v.wf.height - 3),
                rows: [...document.querySelectorAll('#sdr-signals [data-sig-fc]')].map(x => ({ fc: Number(x.dataset.sigFc), txt: x.innerText })),
                note: document.getElementById('sdr-note').innerText,
                muted: g.audio.rxMuted,
              };
            })()""")
            assert info["active"] == band and needle in info["label"], (band, info)
            assert info["n"] >= 2 and info["loud"] >= 2 and info["binsMax"] > -95, (band, info)
            # 8-bit max-minus-median over the calm Graphite LUT: a visible ~25 dB SNR LTE block lands at ~30 (±2 LSB).
            assert info["wfTop"] > 55 and info["wfBot"] > 55 and info["wfTopC"] >= 28 and info["wfBotC"] >= 28, (band, info)
            assert len(info["rows"]) >= 2 and info["muted"] is True, (band, info)
            # Click last listed carrier -> VFO moves onto it without re-rendering band chips.
            last_fc = info["rows"][-1]["fc"]
            pg.locator("#sdr-signals [data-sig-fc]").last.click()
            pg.wait_for_timeout(160)
            tuned = pg.evaluate("({ vfo: window.__EFIR__.spectrum.vfoMHz, hit: window.__EFIR__.spectrum.inspectVfo().hit?.id, tunedRow: document.querySelectorAll('#sdr-signals .sdr-sig.tuned').length })")
            assert abs(tuned["vfo"] - last_fc) < 0.02 and tuned["hit"] and tuned["tunedRow"] == 1, (band, last_fc, tuned)
            info["tunedLast"] = tuned
            summary["bands"][band] = info
            if band == "900":
                shot(pg, "21_sdr_gsm900_comb.png", audit)

        # 3. Unmute from 5G NR -> distinct synthesized profiles per band & signal under VFO.
        pg.locator('#sdr-bands [data-sdr-band="3500"]').click()
        pg.wait_for_timeout(200)
        pg.locator("#sdr-audio-btn").click()
        pg.wait_for_timeout(400)
        on5 = pg.evaluate("""(() => { const a = window.__EFIR__.audio; return {
          en: a.enabled, muted: a.rxMuted, audible: a.isRxAudible(), state: a.ctx && a.ctx.state,
          target: a.lastRxTarget, prof: a.lastProfile, nf: a.noiseFilter.frequency.value,
          pressed: document.getElementById('sdr-audio-btn').getAttribute('aria-pressed'),
          label: document.getElementById('sdr-audio-label').textContent, sub: document.getElementById('sdr-audio-sub').textContent,
          masterBtn: document.getElementById('audio-btn').textContent,
        }; })()""")
        assert on5["en"] and not on5["muted"] and on5["audible"] and on5["target"] > 0 and on5["prof"] == "nr", on5
        assert on5["pressed"] == "true" and "вкл" in on5["label"].lower() and on5["sub"].startswith("Слышно:"), on5
        summary["audio"]["nr"] = on5
        shot(pg, "22_sdr_5g_audio_on.png", audit)

        # GSM traffic channel -> 216.7 Hz TDMA AM; between carriers -> band hiss.
        pg.locator('#sdr-bands [data-sdr-band="900"]').click()
        pg.wait_for_timeout(180)
        pg.locator('#sdr-signals [data-sig-fc="944"]').click()
        pg.wait_for_timeout(250)
        gsm = pg.evaluate("({ prof: window.__EFIR__.audio.lastProfile, lfo: window.__EFIR__.audio.lastLfoHz, am: window.__EFIR__.audio.lfoDepth.gain.value, sub: document.getElementById('sdr-audio-sub').textContent })")
        assert gsm["prof"] == "gsm" and abs(gsm["lfo"] - 216.7) < 0.5 and gsm["am"] > 0.2 and "217" in gsm["sub"], gsm
        summary["audio"]["gsm"] = gsm
        pg.evaluate("window.__EFIR__.spectrum.setVfo(934)")
        pg.wait_for_timeout(250)
        assert pg.evaluate("window.__EFIR__.audio.lastProfile") == "noise"

        pg.locator('#sdr-bands [data-sdr-band="2100"]').click()
        pg.wait_for_timeout(250)
        assert pg.evaluate("window.__EFIR__.audio.lastProfile") == "umts"
        summary["audio"]["umts"] = True

        # Modal pauses audio gate; closing resumes without another click.
        pg.evaluate("window.__EFIR__.openMissions({ canClose: true })")
        pg.wait_for_timeout(250)
        paused = pg.evaluate("({ target: window.__EFIR__.audio.lastRxTarget, sub: document.getElementById('sdr-audio-sub').textContent, audible: window.__EFIR__.audio.isRxAudible() })")
        assert paused["target"] == 0 and paused["sub"].startswith("Пауза") and paused["audible"] is True, paused
        pg.keyboard.press("Escape")
        pg.wait_for_timeout(250)
        assert pg.evaluate("window.__EFIR__.audio.lastRxTarget") > 0

        # Sandbox rogue repeater -> 'rogue' profile with slow pitch wobble; second click mutes again.
        pg.evaluate("window.__EFIR__.openSandbox({ preset: 'pair', silent: true })")
        pg.wait_for_timeout(200)
        pg.evaluate("window.__EFIR__.placeRepeaterAt(1.36, 2.05)")
        pg.wait_for_timeout(200)
        pg.evaluate("window.__EFIR__.spectrum.snapToPeak()")
        pg.wait_for_timeout(250)
        rg = pg.evaluate("({ prof: window.__EFIR__.audio.lastProfile, onRogue: window.__EFIR__.spectrum.inspectVfo().onRogue, hit: window.__EFIR__.spectrum.inspectVfo().hit?.kind, wob: window.__EFIR__.audio.wobDepth.gain.value })")
        assert rg["prof"] == "rogue" and rg["onRogue"] and rg["hit"] == "rogue" and rg["wob"] > 5, rg
        summary["audio"]["rogue"] = rg
        pg.locator("#sdr-audio-btn").click()
        pg.wait_for_timeout(250)
        muted_again = pg.evaluate("({ muted: window.__EFIR__.audio.rxMuted, target: window.__EFIR__.audio.lastRxTarget, pressed: document.getElementById('sdr-audio-btn').getAttribute('aria-pressed'), sub: document.getElementById('sdr-audio-sub').textContent })")
        assert muted_again["muted"] is True and muted_again["target"] == 0 and muted_again["pressed"] == "false" and muted_again["sub"].startswith("Мьют"), muted_again

        # 4. Unlocked D-AMPS band (3/3 shifts): chip tunes 800 MHz, narrow TDMA carriers & 50 Hz profile.
        pg.evaluate("""(() => {
          const g = window.__EFIR__;
          localStorage.setItem('efir_progress_v1', JSON.stringify({ m1: { stars: 3 }, m2: { stars: 3 }, m3: { stars: 3 } }));
          g.progress = { m1: { stars: 3 }, m2: { stars: 3 }, m3: { stars: 3 } };
          g._syncSdrChrome(true);
        })()""")
        assert not pg.locator('#sdr-bands [data-sdr-band="800"]').evaluate("el => el.classList.contains('locked')")
        pg.locator('#sdr-bands [data-sdr-band="800"]').click()
        pg.wait_for_timeout(200)
        pg.locator("#sdr-audio-btn").click()
        pg.wait_for_timeout(300)
        da = pg.evaluate("""(() => { const g = window.__EFIR__, sc = g.getRadioScenario(); return {
          active: document.querySelector('#sdr-bands [data-sdr-band].active')?.dataset.sdrBand,
          label: document.getElementById('sdr-band-label').textContent,
          kinds: sc.signals.map(s => s.kind), maxLvl: Math.max(...sc.signals.map(s => s.levelDbm)),
          prof: g.audio.lastProfile, lfo: g.audio.lastLfoHz, rows: document.querySelectorAll('#sdr-signals [data-sig-fc]').length,
        }; })()""")
        assert da["active"] == "800" and "800" in da["label"] and da["kinds"] == ["damps"] * 4 and da["maxLvl"] > -90, da
        assert da["prof"] == "damps" and da["lfo"] == 50 and da["rows"] == 4, da
        summary["bands"]["800_unlocked"] = da
        shot(pg, "23_sdr_damps_unlocked.png", audit)

        # Real UI star reset relocks 800 chip and moves receiver away from archive band.
        pg.evaluate("window.__EFIR__.openMissions({ canClose: true })")
        pg.wait_for_timeout(150)
        pg.locator("[data-reset-progress]").click()
        pg.wait_for_timeout(200)
        pg.keyboard.press("Escape")
        pg.wait_for_timeout(150)
        relock = pg.evaluate("""({
          prog: window.__EFIR__.progress, center: window.__EFIR__.spectrum.centerMHz,
          locked: document.querySelector('#sdr-bands [data-sdr-band="800"]').classList.contains('locked'),
          chipTxt: document.querySelector('#sdr-bands [data-sdr-band="800"]').innerText,
        })""")
        assert relock["prog"] == {} and relock["center"] >= 1400 and relock["locked"] and "0/3" in relock["chipTxt"], relock
        summary["relock"] = relock

        # 5. Large SDR stage in M3: toolbar band chips + listen button, hint kept across band detour, snap unchanged.
        pg.evaluate("window.__EFIR__.startMission('m3', { silent: true }); window.__EFIR__.inspectTool('spectrum');")
        pg.wait_for_timeout(300)
        tb0 = pg.evaluate("""(() => {
          const cv = document.getElementById('main-canvas').getBoundingClientRect();
          const tb = document.getElementById('canvas-toolbar').getBoundingClientRect();
          return { cvW: Math.round(cv.width), tbH: Math.round(tb.height), chips: document.querySelectorAll('#canvas-toolbar [data-sdr-band]').length, rx: !!document.querySelector('#canvas-toolbar [data-s="rx"]') };
        })()""")
        assert tb0["chips"] == 6 and tb0["rx"] and tb0["tbH"] <= 46, tb0
        pg.locator('#canvas-toolbar [data-sdr-band="900"]').click()
        pg.wait_for_timeout(220)
        away = pg.evaluate("""({
          center: window.__EFIR__.spectrum.centerMHz,
          need: document.querySelector('#canvas-toolbar [data-sdr-band="1800"]').classList.contains('need'),
          sub: document.getElementById('case-mark-vfo-sub').textContent,
          hint: window.__EFIR__.spectrum.hintRogue,
        })""")
        assert away["center"] == 944 and away["need"] and "чип 1800" in away["sub"] and away["hint"], away
        if pg.locator('#canvas-toolbar [data-s="rx"]').get_attribute("aria-pressed") == "true":
            pg.locator('#canvas-toolbar [data-s="rx"]').click()
            pg.wait_for_timeout(150)
        pg.locator('#canvas-toolbar [data-s="rx"]').click()
        pg.wait_for_timeout(300)
        sync_rx = pg.evaluate('({ audible: window.__EFIR__.audio.isRxAudible(), dockPressed: document.getElementById("sdr-audio-btn").getAttribute("aria-pressed"), tbPressed: document.querySelector(\'#canvas-toolbar [data-s="rx"]\').getAttribute("aria-pressed"), prof: window.__EFIR__.audio.lastProfile })')
        assert sync_rx == {"audible": True, "dockPressed": "true", "tbPressed": "true", "prof": "gsm"}, sync_rx
        pg.locator('#canvas-toolbar [data-sdr-band="1800"]').click()
        pg.wait_for_timeout(200)
        pg.locator('#canvas-toolbar [data-s="snap"]').click()
        pg.wait_for_timeout(260)
        snap = pg.evaluate("""(() => {
          const g = window.__EFIR__, v = g.spectrum.views.get(document.getElementById('main-canvas')), c = v.wf;
          const ctx = c.getContext('2d');
          const rowMax = y0 => { const d = ctx.getImageData(0, y0, c.width, 6).data; let mx = 0; for (let i = 0; i < d.length; i += 4) mx = Math.max(mx, d[i], d[i+1], d[i+2]); return mx; };
          return { vfo: g.spectrum.vfoMHz, onRogue: g.spectrum.inspectVfo().onRogue, hint: g.spectrum.hintRogue, prof: g.audio.lastProfile, sub: document.getElementById('case-mark-vfo-sub').textContent, need: document.querySelector('#canvas-toolbar [data-sdr-band="1800"]').classList.contains('need'), topMax: rowMax(1), botMax: rowMax(c.height - 7) };
        })()""")
        assert abs(snap["vfo"] - 1809.4) < 0.05 and snap["onRogue"] and snap["hint"] and snap["prof"] == "rogue" and not snap["need"], snap
        assert "можно фиксировать" in snap["sub"] and snap["topMax"] > 150 and snap["botMax"] > 150, snap
        summary["largeSdr"] = {"tb0": tb0, "away": away, "snap": snap}
        shot(pg, "24_sdr_large_toolbar.png", audit)

        pg.evaluate("window.__EFIR__.openSandbox({ preset: 'pair', silent: true }); window.__EFIR__.setStage('sdr');")
        pg.wait_for_timeout(120)
        pg.locator('#canvas-toolbar [data-sdr-band="3500"]').click()
        pg.wait_for_timeout(120)
        pg.locator('#canvas-toolbar [data-sdr-band="1800"]').click()
        pg.wait_for_timeout(120)
        steady = pg.evaluate("""(() => {
          const v = window.__EFIR__.spectrum.views.get(document.getElementById('main-canvas')), c = v.wf, ctx = c.getContext('2d');
          const peakX = y => { const d = ctx.getImageData(0, y, c.width, 1).data; let bi = 0, bv = -1; for (let x = 0; x < c.width; x++) { const s = d[x*4] + d[x*4+1] + d[x*4+2]; if (s > bv) { bv = s; bi = x; } } return bi; };
          return { center: window.__EFIR__.spectrum.centerMHz, xTop: peakX(1), xBot: peakX(c.height - 2) };
        })()""")
        assert steady["center"] == 1805 and abs(steady["xTop"] - steady["xBot"]) <= 2, steady
        summary["steadyReseed"] = steady

        # 6. Menubar fit & left dock width across breakpoints + mobile SDR drawer shot.
        for w in [1440, 1240, 1060, 900, 390]:
            pg.set_viewport_size({"width": w, "height": 860 if w > 500 else 844})
            if w <= 900:
                pg.evaluate("if (window.__EFIR__.state.stage === 'sdr') window.__EFIR__.setStage('map')")
            pg.wait_for_timeout(150)
            fit = pg.evaluate("""(() => {
              const m = document.getElementById('menubar');
              return { msw: m.scrollWidth, mcw: m.clientWidth };
            })()""")
            assert fit["msw"] <= fit["mcw"] + 1, f"menubar overflow at {w}: {fit}"
            if w > 900:
                dock_fit = pg.evaluate("(() => { const d = document.getElementById('left-dock'); return { sw: d.scrollWidth, cw: d.clientWidth }; })()")
                assert dock_fit["sw"] <= dock_fit["cw"] + 1, f"left dock overflow at {w}: {dock_fit}"
        pg.locator('#mobile-nav [data-dock="left"]').click()
        pg.wait_for_timeout(250)
        mob = pg.evaluate("(() => { const d = document.getElementById('left-dock'); return { sw: d.scrollWidth, cw: d.clientWidth, chips: document.querySelectorAll('#sdr-bands [data-sdr-band]').length }; })()")
        assert mob["sw"] <= mob["cw"] + 1 and mob["chips"] == 6, mob
        shot(pg, "25_sdr_mobile_left.png", audit)

        ctx.close()
        b.close()

    print("Radio summary:", json.dumps(summary, ensure_ascii=False, default=str)[:3500])
    print("Magenta pixels per radio shot:", audit)
    print("Errors:", errs)
    if any(audit.values()) or errs:
        raise SystemExit(1)


if __name__ == "__main__":
    run()

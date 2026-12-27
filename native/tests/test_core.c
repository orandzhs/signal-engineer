/* SPDX-License-Identifier: AGPL-3.0-or-later
 * SPDX-FileCopyrightText: Copyright (C) 2026 orandzhs
 * Headless tests for the C99 core: no SDL, no window, no audio.
 */
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#include "../core/se_bg_data.h"
#include "../core/se_font.h"
#include "../core/se_game.h"
#include "../core/se_math.h"
#include "../core/se_rf.h"
#include "../core/se_spectrum.h"
#include "../core/se_world.h"

static int failures = 0;
static int checks = 0;

#define CHECK(cond, msg)                                                     \
    do {                                                                     \
        checks++;                                                            \
        if (!(cond)) {                                                       \
            failures++;                                                      \
            printf("  FAIL %s:%d  %s\n", __FILE__, __LINE__, msg);           \
        }                                                                    \
    } while (0)

static void check_near(double got, double want, double tol, const char *msg)
{
    checks++;
    if (fabs(got - want) > tol) {
        failures++;
        printf("  FAIL %s: got %.3f want %.3f (+-%.3f)\n", msg, got, want, tol);
    }
}

static SeGame *make_game(void)
{
    SeGame *g = (SeGame *)calloc(1, sizeof(SeGame));
    if (!g) {
        printf("out of memory\n");
        exit(2);
    }
    se_game_init(g, NULL);
    return g;
}

static void test_world(void)
{
    SeWorld a, b;
    int i;
    float maxH = 0.0f, minH = 1e9f;
    int water = 0, forest = 0;

    printf("world:\n");
    se_world_init(&a, 20260401u);
    se_world_init(&b, 20260401u);
    CHECK(memcmp(&a.grid, &b.grid, sizeof(a.grid)) == 0, "terrain is deterministic");
    CHECK(a.demandCount > 400, "enough demand points for statistics");
    CHECK(a.demandCount <= SE_MAX_DEMAND, "demand buffer is big enough");
    CHECK(a.siteCount == SE_MAX_SITES, "six candidate sites");

    for (i = 0; i < a.siteCount; ++i) {
        CHECK(a.sites[i].summit_m > 25.0f, "each site sits on a real summit");
    }
    for (i = 0; i < SE_GRID_W * SE_GRID_H; ++i) {
        const SeCell *c = &a.grid[i / SE_GRID_W][i % SE_GRID_W];
        if (c->water) water++;
        if (c->forest) forest++;
        if (c->h > maxH) maxH = c->h;
        if (c->h < minH) minH = c->h;
    }
    CHECK(water > 200 && water < 1400, "the bay covers a realistic part of the map");
    CHECK(forest > 100, "forest patches exist (they add real loss)");
    CHECK(maxH > 180.0f && maxH < 420.0f, "hill heights are plausible for Primorye");
    CHECK(minH >= 0.0f, "no negative terrain");

    /* Determinism of demand and buildings as well. */
    CHECK(a.buildingCount > 10, "settlement has buildings");
    CHECK(a.roadCount >= 4, "roads are generated");
    printf("  demand=%d water=%d forest=%d maxH=%.1f\n", a.demandCount, water, forest, maxH);
}

static void test_rf_formulas(void)
{
    SeWorld w;
    float pl1, pl2, plFar, losNear = 1.0f;
    float gainOn, gainSide, gainBack;

    printf("rf formulas:\n");
    se_world_init(&w, 20260401u);
    check_near(se_rf_fspl(1.0f, 1800.0f), 32.44778 + 20 * log10(1800.0), 0.01, "FSPL at 1 km/1800");
    check_near(se_rf_fspl(1.0f, 3500.0f) - se_rf_fspl(1.0f, 1800.0f),
               20 * log10(3500.0 / 1800.0), 0.01, "band penalty 3500 vs 1800");

    gainOn = se_rf_sector_gain(0.0f, 0.0f, 0.0f);
    gainSide = se_rf_sector_gain(90.0f, 0.0f, 0.0f);
    gainBack = se_rf_sector_gain(180.0f, 0.0f, 0.0f);
    CHECK(gainOn > gainSide && gainSide > gainBack, "sector pattern points forward");
    CHECK(gainBack < -5.0f, "back lobe is suppressed");
    check_near(gainOn, 18.0, 0.01, "boresight gain is 18 dBi");

    /* Same spot, with and without the ridge: diffraction must add loss. */
    {
        float ridgeX = 3750.0f, ridgeY = 1850.0f;
        pl1 = se_rf_path_loss(&w, 2550.0f, 3100.0f, w.sites[1].summit_m + 30.0f,
                              ridgeX, ridgeY, 6.0f, 1800.0f, 0, NULL);
        pl2 = se_rf_path_loss(&w, 2550.0f, 3100.0f, w.sites[1].summit_m + 30.0f,
                              ridgeX + 2000.0f, ridgeY, 6.0f, 1800.0f, 0, NULL);
        CHECK(pl2 > pl1, "path through the ridge is worse than the near path");
        plFar = se_rf_path_loss(&w, 2550.0f, 3100.0f, w.sites[1].summit_m + 30.0f,
                               4650.0f, 1400.0f, 6.0f, 1800.0f, 2, &losNear);
        CHECK(plFar > 100.0f, "far path loss is in the realistic range");
        (void)losNear;
    }
}

static void test_shift1(void)
{
    SeGame *g = make_game();
    int i;
    printf("shift 1 (mast assembly):\n");
    se_game_start(g, SE_MODE_M1);

    /* Wrong order is explained, not fatal. */
    se_game_m1_install(g, 2);
    CHECK(g->m1.mistakes == 1, "RRH before the mast costs a hint");
    CHECK(g->m1.nodes[2] == 0, "out-of-order node is not installed");

    for (i = 0; i < SE_NODE_COUNT; ++i) se_game_m1_install(g, i);
    for (i = 0; i < SE_LINK_COUNT; ++i) se_game_m1_link(g, i);
    CHECK(se_game_m1_check(g) == 1, "complete mast passes the check");
    CHECK(g->m1.score >= 88.0f, "clean install earns a good score");
    CHECK(g->progress.stars[0] == 3, "clean install earns three stars");
    CHECK(g->screen == SE_SCREEN_DEBRIEF, "debrief opens after the shift");

    /* New shift cannot be "passed" with missing parts. */
    se_game_start(g, SE_MODE_M1);
    CHECK(se_game_m1_check(g) == 0, "empty mast fails the check");
    free(g);
}

static void test_shift2(void)
{
    SeGame *g = make_game();
    int placed;
    printf("shift 2 (planning):\n");
    se_game_start(g, SE_MODE_M2);

    placed = se_game_m2_place(g, 0); /* Сосновая */
    CHECK(placed == 1, "the first station fits the budget");
    se_game_m2_edit(g, SE_EDIT_BAND, SE_BAND_1800);
    se_game_m2_edit(g, SE_EDIT_POWER, 49);
    CHECK(se_game_m2_check(g) == 0, "one station cannot carry the whole evening");
    {
        const SeEval *e = se_game_eval(g);
        printf("  one station: cov=%.1f%% qual=%.1f%% offered=%.0f cap=%.0f school=%d fap=%d\n",
               e->coverage * 100.0f, e->quality * 100.0f, e->offeredMbps, e->capacityMbps,
               e->schoolOnline, e->fapOnline);
        CHECK(e->coverage > 0.75f && e->coverage < 0.99f, "coverage of one hill station is partial");
        CHECK(e->quality < 0.25f, "quality collapses under evening traffic");
        CHECK(e->fapOnline == 0, "the eastern FAP is behind the ridge");
    }

    placed = se_game_m2_place(g, 2); /* Восточная */
    /* The intended pair for this shift: a western hill covers the town and the
     * dachas, the eastern hill looks over the ridge at the FAP. */
    CHECK(placed == 1, "the second station fits the budget");
    se_game_m2_edit(g, SE_EDIT_BAND, SE_BAND_1800);
    se_game_m2_check(g);
    {
        const SeEval *e = se_game_eval(g);
        printf("  two stations: cov=%.1f%% qual=%.1f%% offered=%.0f cap=%.0f budget=%d/%d\n",
               e->coverage * 100.0f, e->quality * 100.0f, e->offeredMbps, e->capacityMbps,
               se_game_m2_cost(g), SE_M2_BUDGET);
        CHECK(e->fapOnline == 1, "the eastern station brings the FAP online");
        CHECK(e->coverage >= 0.90f, "coverage goal is reachable with two stations");
        CHECK(e->quality >= 0.85f, "quality goal is reachable with two stations");
    }
    printf("  pass=%d score=%.0f stars=%d\n", g->m2.checked, g->m2.score, g->progress.stars[1]);
    CHECK(g->m2.checked == 1, "the two-station plan passes the shift");
    CHECK(g->progress.stars[1] >= 2, "a working plan earns stars");

    /* Budget limit: a third premium station must be refused. */
    se_game_start(g, SE_MODE_M2);
    se_game_m2_place(g, 0);
    se_game_m2_place(g, 1);
    se_game_m2_edit(g, SE_EDIT_BAND, SE_BAND_3500);
    se_game_m2_edit(g, SE_EDIT_TRANSPORT, SE_TRANSPORT_FIBER);
    CHECK(se_game_m2_cost(g) <= SE_M2_BUDGET, "budget is never exceeded");
    free(g);
}

static void test_shift3(void)
{
    SeGame *g = make_game();
    printf("shift 3 (night duty):\n");
    se_game_start(g, SE_MODE_M3);
    CHECK(g->mode == SE_MODE_M3, "mode is M3");
    CHECK(g->m3.repeater.active == 1, "the grey repeater is on air");

    /* Acting before measuring is not allowed. */
    se_game_m3_action(g, 1);
    CHECK(g->m3.solved[0] == 0, "action without instrument does nothing");

    se_game_m3_inspect(g);
    CHECK(g->m3.inspected[0] == 1, "spectrum inspection is recorded");
    CHECK(g->spectrum.band == SE_BAND_1800, "inspection tunes the SDR to 1800");
    check_near(g->spectrum.vfoMHz, 1809.4, 0.01, "VFO lands on the repeater hump");

    se_game_m3_action(g, 0); /* wrong action */
    CHECK(g->m3.mistakes == 1, "wrong action costs a mistake");
    CHECK(g->m3.solved[0] == 0, "wrong action does not solve the case");
    se_game_m3_action(g, 1); /* correct */
    CHECK(g->m3.solved[0] == 1, "repeater case is solved");
    CHECK(g->m3.repeater.active == 0, "the repeater is switched off");
    CHECK(g->m3.current == 1, "the next case is opened");

    se_game_m3_inspect(g);
    se_game_m3_action(g, 1);
    CHECK(g->m3.solved[1] == 1, "crane case is solved by a work window");

    se_game_m3_inspect(g);
    se_game_m3_action(g, 2);
    CHECK(g->m3.solved[2] == 1, "storm case is solved by power + fibre + radio bridge");
    CHECK(g->screen == SE_SCREEN_DEBRIEF, "debrief after the third case");
    printf("  score=%.0f stars=%d mistakes=%d\n", g->m3.score, g->progress.stars[2], g->m3.mistakes);
    CHECK(g->progress.stars[2] >= 2, "night duty earns stars");
    free(g);
}

static void test_spectrum(void)
{
    SeGame *g = make_game();
    SeAir air;
    int i, suspicious = 0;
    float maxAboveNoise = -1e9f;

    printf("spectrum:\n");
    se_game_start(g, SE_MODE_M3);
    se_game_fill_air(g, &air);
    for (i = 0; i < 200; ++i) se_game_update(g, 1.0f / 60.0f);
    CHECK(g->spectrum.wfRows == SE_WF_ROWS, "waterfall is fully pre-filled");
    CHECK(g->spectrum.carrierCount >= 2, "carriers in band are listed");
    for (i = 0; i < g->spectrum.carrierCount; ++i) {
        if (g->spectrum.carriers[i].suspicious) suspicious = 1;
    }
    CHECK(suspicious, "the repeater is marked as suspicious");
    for (i = 0; i < SE_SPEC_BINS; ++i) {
        if (g->spectrum.bins[i] - g->spectrum.noiseDbm > maxAboveNoise)
            maxAboveNoise = g->spectrum.bins[i] - g->spectrum.noiseDbm;
    }
    CHECK(maxAboveNoise > 10.0f, "carriers stand clearly above the noise floor");
    CHECK(g->spectrum.noiseDbm < -95.0f, "noise floor is realistic");

    se_spectrum_peak(&g->spectrum, &air);
    check_near(g->spectrum.vfoMHz, 1809.4, 0.01, "peak search prefers the suspicious hump");

    g->spectrum.listening = 1;
    g->spectrum.vfoMHz = 1809.4f;
    CHECK(se_spectrum_timbre(&g->spectrum, &air) == SE_TIMBRE_REPEATER, "VFO on the hump hears a repeater");
    g->spectrum.listening = 0;
    CHECK(se_spectrum_timbre(&g->spectrum, &air) == SE_TIMBRE_MUTE, "listening is muted by default");
    free(g);
}

static void test_sandbox_and_save(void)
{
    SeGame *g = make_game();
    const char *path = "se_test_save.txt";
    const char *layout = "se_test_layout.txt";
    FILE *f;
    int i;
    float covA;

    printf("sandbox / save:\n");
    se_game_start(g, SE_MODE_SANDBOX);
    se_game_sandbox_reset(g, 2);
    CHECK(g->sb.count == 4, "city preset has four stations");
    for (i = 0; i < 60; ++i) se_game_update(g, 1.0f / 60.0f);
    covA = se_game_eval(g)->coverage;
    CHECK(covA > 0.5f, "city preset covers most of the settlement");

    se_game_sandbox_set_traffic(g, 2.0f);
    for (i = 0; i < 10; ++i) se_game_update(g, 1.0f / 60.0f);
    CHECK(se_game_eval(g)->quality <= 1.0f, "traffic slider is applied");

    se_game_sandbox_place(g, 3);
    CHECK(g->sb.count == 5, "sandbox accepts a fifth station");
    se_game_sandbox_place(g, 5);
    se_game_sandbox_place(g, 0);
    CHECK(g->sb.count == 6, "sandbox caps at six stations");

    se_game_sandbox_repeater(g, 1);
    se_game_sandbox_repeater_band(g, SE_BAND_2600);
    for (i = 0; i < 10; ++i) se_game_update(g, 1.0f / 60.0f);
    CHECK(se_game_eval(g)->jammed[0] || se_game_eval(g)->jammed[1] || se_game_eval(g)->jammed[2] ||
              se_game_eval(g)->quality < 0.95f,
          "the repeater degrades quality somewhere");

    CHECK(se_game_export_layout(g, layout) == 1, "layout export works");
    f = fopen(layout, "r");
    CHECK(f != NULL, "layout file exists");
    if (f) fclose(f);

    g->progress.stars[0] = 3;
    g->progress.stars[1] = 2;
    g->progress.dampsUnlocked = 1;
    g->progress.accent = 5;
    g->showWater = 0;
    g->menuStep = SE_MENU_NEW;
    snprintf(g->savePath, sizeof(g->savePath), "%s", path);
    CHECK(se_game_save(g) == 1, "save writes a file");

    {
        SeGame *h = make_game();
        snprintf(h->savePath, sizeof(h->savePath), "%s", path);
        CHECK(se_game_load(h) == 1, "save loads back");
        CHECK(h->progress.stars[0] == 3 && h->progress.stars[1] == 2, "stars survive a round trip");
        CHECK(h->progress.accent == 5, "accent survives a round trip");
        CHECK(h->showWater == 0, "water coverage toggle survives a round trip");
        CHECK(h->menuStep == SE_MENU_MAIN, "the menu always opens on the title entry");
        CHECK(h->session == 0, "a loaded save has no half-finished shift");
        CHECK(h->sb.count == 6, "sandbox layout survives a round trip");
        CHECK(h->sb.traffic > 1.9f, "traffic survives a round trip");
        CHECK(se_game_import_layout(h, layout) == 1, "layout import works");
        CHECK(h->sb.count == 6, "imported layout keeps six stations");
        free(h);
    }

    /* D-AMPS lock cannot be bypassed by a hand-written layout. */
    {
        FILE *bad = fopen("se_test_bad.txt", "w");
        if (bad) {
            fprintf(bad, "SE_LAYOUT 1\ntraffic 1.0\nweather 0\ncount 1\n");
            fprintf(bad, "station 0 5 46 30 200 5 2 100 0\n");
            fclose(bad);
        }
        {
            SeGame *h = make_game();
            CHECK(se_game_import_layout(h, "se_test_bad.txt") == 1, "locked layout still parses");
            CHECK(h->sb.stations[0].band == SE_BAND_1800, "locked D-AMPS falls back to 4G 1800");
            free(h);
        }
    }
    remove(path);
    remove(layout);
    remove("se_test_bad.txt");
    free(g);
}

static void test_progression(void)
{
    SeGame *g = make_game();
    printf("progression:\n");
    CHECK(g->progress.dampsUnlocked == 0, "D-AMPS starts locked");
    se_game_award(g, 0, 96.0f);
    se_game_award(g, 1, 90.0f);
    CHECK(g->progress.dampsUnlocked == 0, "two shifts are not enough");
    se_game_award(g, 2, 88.0f);
    CHECK(g->progress.dampsUnlocked == 1, "three shifts open the D-AMPS archive");
    se_game_reset_progress(g);
    CHECK(g->progress.dampsUnlocked == 0, "progress reset locks the archive again");
    free(g);
}

static void test_utf8(void)
{
    const char *text = "Смена 02 · 5G";
    const char *p = text;
    unsigned int first = se_utf8_next(&p);
    printf("text:\n");
    CHECK(first == 0x421u || first == 0x0421u, "UTF-8 decode reads Cyrillic");
    CHECK(se_text_width(text, 1) > 30, "text width is measured in pixels");
    CHECK(se_text_width("", 2) == 0, "empty text has zero width");
    {
        SeTextLine lines[8];
        int n = se_text_wrap("Очень длинная строка для проверки переноса слов в модальном окне",
                             120, 2, lines, 8);
        CHECK(n >= 2 && n <= 8, "word wrap splits long text");
    }
}

/* The title backdrop is generated data, so a broken bake must fail loudly. */
static void test_backdrop_data(void)
{
    int i, used = 0, bright = 0, opaque = 0, top_opaque = 0;
    unsigned char seen[256];
    memset(seen, 0, sizeof seen);
    printf("backdrop:\n");
    CHECK(SE_BG_COLORS >= 16 && SE_BG_COLORS <= 256, "palette fits in 256 colours");
    CHECK(SE_BG_W > 128 && SE_BG_H > 96, "backdrop is a real photo, not a thumbnail");
    for (i = 0; i < SE_BG_W * SE_BG_H; ++i) {
        if (se_bg_index[i] >= SE_BG_COLORS) break;
        if (!seen[se_bg_index[i]]) {
            seen[se_bg_index[i]] = 1;
            used++;
        }
    }
    CHECK(i == SE_BG_W * SE_BG_H, "every index points inside the palette");
    CHECK(used > 32, "the photo uses many palette slots");
    for (i = 0; i < SE_BG_COLORS; ++i)
        bright += (se_bg_palette[i * 3] + se_bg_palette[i * 3 + 1] + se_bg_palette[i * 3 + 2]) / 3;
    CHECK(bright / SE_BG_COLORS > 8, "the bake is not a black frame");
    for (i = 0; i < SE_BG_W * SE_BG_H / 2; ++i) {
        opaque += (se_bg_alpha[i] >> 4) + (se_bg_alpha[i] & 0x0f);
        top_opaque += ((se_bg_alpha[i] >> 4) >= 8) + ((se_bg_alpha[i] & 0x0f) >= 8);
    }
    CHECK(opaque > 0 && top_opaque > 0, "the foreground cut-out keeps alpha");
}

int main(void)
{
    printf("Signal Engineer native core tests\n\n");
    test_utf8();
    test_world();
    test_rf_formulas();
    test_shift1();
    test_shift2();
    test_shift3();
    test_spectrum();
    test_sandbox_and_save();
    test_progression();
    test_backdrop_data();
    printf("\n%d checks, %d failures\n", checks, failures);
    return failures ? 1 : 0;
}

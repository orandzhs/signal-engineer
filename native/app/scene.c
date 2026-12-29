/* SPDX-License-Identifier: AGPL-3.0-or-later
 * SPDX-FileCopyrightText: Copyright (C) 2026 orandzhs
 */
#include "scene.h"
#include <stdio.h>
#include <stdlib.h>

#include <math.h>
#include <stdio.h>
#include <string.h>

#include "../core/se_world.h"
#include "format.h"

/* --------------------------------------------------------------- helpers */

typedef struct MapView {
    SeRect rect;
    float scale; /* pixels per metre */
    float ox, oy;
} MapView;

static void map_setup(MapView *mv, SeRect area)
{
    float sw = area.w / SE_MAP_W;
    float sh = area.h / SE_MAP_H;
    mv->rect = area;
    mv->scale = sw < sh ? sw : sh;
    mv->ox = area.x + (area.w - SE_MAP_W * mv->scale) * 0.5f;
    mv->oy = area.y + (area.h - SE_MAP_H * mv->scale) * 0.5f;
}

static void map_xy(const MapView *mv, float x, float y, float *sx, float *sy)
{
    *sx = mv->ox + x * mv->scale;
    *sy = mv->oy + (SE_MAP_H - y) * mv->scale;
}

static SeColor sinr_color(float sinr, int covered)
{
    if (!covered) return se_alpha(C_FAINT, 70);
    if (sinr < 0.0f) return C_ERR;
    if (sinr < 6.0f) return C_WARN;
    return C_OK;
}

static const char *poi_short(const SePoi *p)
{
    if (strcmp(p->id, "town") == 0) return "ПОСЁЛОК";
    if (strcmp(p->id, "school") == 0) return "ШКОЛА";
    if (strcmp(p->id, "fap") == 0) return "ФАП";
    if (strcmp(p->id, "lcd") == 0) return "ЖК";
    if (strcmp(p->id, "dacha") == 0) return "ДАЧИ";
    if (strcmp(p->id, "highway") == 0) return "ТРАССА";
    return p->name;
}

/* ------------------------------------------------------------------- map */

static void draw_poi_labels(SeDraw *d, SeGame *g, const MapView *mv)
{
    int i;
    for (i = 0; i < g->world.poiCount; ++i) {
        const SePoi *p = &g->world.pois[i];
        float x, y;
        int covered = 0;
        char buf[48];
        map_xy(mv, p->x, p->y, &x, &y);
        if (g->mode == SE_MODE_M2 || g->mode == SE_MODE_SANDBOX) {
            covered = g->eval.poiCoverage[i] >= 0.75f;
        }
        /* Diamond marker: priority POIs get a halo. */
        if (p->priority) se_circle_outline(d, x, y, 8.0f, covered ? C_OK : C_WARN, 1.5f);
        se_triangle(d, x, y - 5, x + 5, y, x, y + 5, covered ? C_OK : C_DIM);
        se_triangle(d, x, y - 5, x - 5, y, x, y + 5, covered ? C_OK : C_DIM);
        snprintf(buf, sizeof(buf), "%s%s", poi_short(p), p->priority ? " ★" : "");
        se_text(d, buf, x + 10, y - 4, 1, covered ? C_OK : C_DIM);
    }
}

static void draw_repeater(SeDraw *d, SeGame *g, const MapView *mv)
{
    const SeRepeater *rp = NULL;
    float x, y;
    if (g->mode == SE_MODE_SANDBOX && g->sb.repeater.active) rp = &g->sb.repeater;
    if (g->mode == SE_MODE_M3 && g->m3.current == 0 && !g->m3.solved[0]) rp = &g->m3.repeater;
    if (!rp) return;
    map_xy(mv, rp->x, rp->y, &x, &y);
    se_triangle(d, x, y - 9, x + 8, y + 7, x - 8, y + 7, se_alpha(C_WARN, 210));
    se_text(d, "РЕПИТЕР", x + 11, y - 4, 1, C_WARN);
}

static void draw_stations(SeDraw *d, SeUi *ui, SeGame *g, const MapView *mv)
{
    int i, count = 0;
    const SeStation *stations = se_game_stations(g, &count);
    int selected = se_game_selected(g);
    char buf[64];

    /* Coverage wedges of the selected station go underneath the others. */
    for (i = 0; i < count; ++i) {
        const SeStation *st = &stations[i];
        float x, y;
        float radius;
        int k;
        if (!st->active) continue;
        map_xy(mv, st->x, st->y, &x, &y);
        radius = SE_BANDS[st->band].fanKm * 1000.0f * mv->scale;
        for (k = 0; k < SE_MAX_SECTORS; ++k) {
            float az = (float)(st->azimuth + 120 * k);
            float a0 = az - 32.5f - 90.0f;
            float a1 = az + 32.5f - 90.0f;
            SeColor col = (i == selected) ? se_alpha(C_STEEL, 26) : se_alpha(C_STEEL, 10);
            if (st->offline) col = se_alpha(C_ERR, 20);
            se_wedge(d, x, y, radius, a0, a1, col);
        }
        if (i == selected) {
            for (k = 0; k < SE_MAX_SECTORS; ++k) {
                float az = (float)(st->azimuth + 120 * k);
                float a0 = se_deg2rad(az - 32.5f - 90.0f);
                float a1 = se_deg2rad(az + 32.5f - 90.0f);
                se_line(d, x, y, x + cosf(a0) * radius, y + sinf(a0) * radius, C_LINE_HI, 1.0f);
                se_line(d, x, y, x + cosf(a1) * radius, y + sinf(a1) * radius, C_LINE_HI, 1.0f);
            }
        }
    }

    /* Base station markers. */
    for (i = 0; i < count; ++i) {
        const SeStation *st = &stations[i];
        float x, y;
        SeColor col = st->offline ? C_ERR : C_TXT;
        map_xy(mv, st->x, st->y, &x, &y);
        se_circle(d, x, y, i == selected ? 9.0f : 7.0f, C_BG0);
        se_circle_outline(d, x, y, i == selected ? 9.0f : 7.0f, i == selected ? C_BRIGHT : col, 2.0f);
        se_circle(d, x, y, 3.0f, col);
        snprintf(buf, sizeof(buf), "БС%d · %s", i + 1, SE_BANDS[st->band].shortName);
        se_text(d, buf, x + 12, y - 16, 1, i == selected ? C_BRIGHT : C_DIM);
    }

    /* Empty candidate sites: dashed "add" circles. */
    if (g->mode == SE_MODE_M2 || g->mode == SE_MODE_SANDBOX) {
        for (i = 0; i < g->world.siteCount; ++i) {
            int occupied = 0, j;
            float x, y;
            SeRect hit;
            for (j = 0; j < count; ++j) {
                if (stations[j].site == i) occupied = 1;
            }
            if (occupied) continue;
            map_xy(mv, g->world.sites[i].x, g->world.sites[i].y, &x, &y);
            hit = (SeRect){ x - 14, y - 14, 28, 28 };
            {
                SeColor ring = se_ui_hover(ui, hit) ? C_BRIGHT : C_FAINT;
                se_circle(d, x, y, 11.0f, se_alpha(C_BG0, 200));
                se_circle_outline(d, x, y, 11.0f, ring, 1.5f);
                se_text_centered(d, "+", x, y - 6.0f, 2, ring);
                if (se_ui_take_click(ui, hit)) {
                    if (g->mode == SE_MODE_M2) se_game_m2_place(g, i);
                    else se_game_sandbox_place(g, i);
                }
                if (se_ui_hover(ui, hit)) {
                    char cost[32];
                    snprintf(cost, sizeof(cost), "%d б.", (int)g->world.sites[i].cost);
                    se_text(d, g->world.sites[i].name, x + 15, y + 6, 1, C_TXT);
                    se_text(d, cost, x + 15, y + 17, 1, C_FAINT);
                }
            }
        }
    }

    /* Clicking a marker selects the station. */
    for (i = 0; i < count; ++i) {
        float x, y;
        SeRect hit;
        map_xy(mv, stations[i].x, stations[i].y, &x, &y);
        hit = (SeRect){ x - 13, y - 13, 26, 26 };
        if (se_ui_take_click(ui, hit)) {
            if (g->mode == SE_MODE_M2) se_game_m2_select(g, i);
            else if (g->mode == SE_MODE_SANDBOX) se_game_sandbox_select(g, i);
        }
    }
}

void se_scene_map(SeDraw *d, SeUi *ui, SeGame *g, SeRect rect)
{
    MapView mv;
    SeRect area;
    area = (SeRect){ rect.x + 10, rect.y + 44, rect.w - 20, rect.h - 92 };

    map_setup(&mv, area);
    se_draw_map(d, &g->world, g->mapLayer, (SeRect){ mv.ox, mv.oy, SE_MAP_W * mv.scale,
                                                      SE_MAP_H * mv.scale });

    /* Coverage / quality dots from the live model. */
    if (g->mapLayer != 2) {
        int i;
        for (i = 0; i < g->world.demandCount; ++i) {
            const SeDemand *dm = &g->world.demand[i];
            const SePointResult *pr = &g->evalPoints[i];
            float x, y;
            SeColor col;
            /* «Показывать покрытие на воде» из настроек: только заливка карты. */
            if (!g->showWater && se_world_water(&g->world, dm->x, dm->y)) continue;
            map_xy(&mv, dm->x, dm->y, &x, &y);
            if (g->eval.coverage <= 0.0f && g->eval.offeredMbps <= 0.0f) {
                col = se_alpha(C_FAINT, 40);
            } else if (g->mapLayer == 0) {
                col = pr->covered ? se_alpha(C_OK, 190) : se_alpha(C_ERR, 150);
            } else {
                col = se_alpha(sinr_color(pr->sinr, pr->covered), 200);
            }
            se_fill(d, (SeRect){ x - 1.0f, y - 1.0f, 3, 3 }, col);
        }
    }

    draw_stations(d, ui, g, &mv);
    draw_poi_labels(d, g, &mv);
    draw_repeater(d, g, &mv);

    /* Layer chips. */
    {
        static const char *names[3] = { "ПОКРЫТИЕ", "SINR", "РЕЛЬЕФ" };
        int i;
        float x = rect.x + 12;
        for (i = 0; i < 3; ++i) {
            SeRect chip = { x, rect.y + 10, 92, 26 };
            if (se_ui_chip(ui, chip, names[i], g->mapLayer == i, 1)) g->mapLayer = i;
            x += 96;
        }
        if (g->mode == SE_MODE_M1) {
            se_text_right(d, "КАРТА ПОСЁЛКА", rect.x + rect.w - 12, rect.y + 16, 1, C_FAINT);
        }
    }

    /* Bottom strip: the honest numbers. */
    {
        SeRect strip = { rect.x + 10, rect.y + rect.h - 42, rect.w - 20, 32 };
        se_fill(d, strip, C_BG1);
        se_frame(d, strip, C_LINE_SOFT, 1.0f);
        if (g->mode == SE_MODE_M2 || g->mode == SE_MODE_SANDBOX) {
            const SeEval *e = &g->eval;
            char cov[16], qual[16], load[48];
            snprintf(load, sizeof(load), "%.0f/%.0f Мбит/с", (double)e->offeredMbps,
                     (double)e->capacityMbps);
            se_text(d, "ПОКРЫТИЕ", strip.x + 8, strip.y + 5, 1, C_FAINT);
            se_text(d, se_fmt_pct(cov, sizeof(cov), e->coverage), strip.x + 8, strip.y + 15, 2,
                    e->coverage >= 0.9f ? C_OK : C_WARN);
            se_text(d, "КАЧЕСТВО", strip.x + 116, strip.y + 5, 1, C_FAINT);
            se_text(d, se_fmt_pct(qual, sizeof(qual), e->quality), strip.x + 116, strip.y + 15, 2,
                    e->quality >= 0.85f ? C_OK : C_WARN);
            se_text(d, "ТРАФИК", strip.x + 220, strip.y + 5, 1, C_FAINT);
            se_text(d, load, strip.x + 220, strip.y + 15, 2, C_DIM);
            se_text_right(d, "1 КМ", strip.x + strip.w - 8, strip.y + 9, 1, C_FAINT);
        } else {
            se_text(d, "УЧЕБНАЯ КАРТА БУХТОВО · ВЫСОТЫ, ЛЕС И ЗАСТРОЙКА ПРОЦЕДУРНЫЕ",
                    strip.x + 8, strip.y + 11, 1, C_FAINT);
        }
    }
}

/* ------------------------------------------------------------------ mast */

typedef struct MastZone {
    SeRect rect;
    const char *label;
} MastZone;

static void mast_zones(SeRect r, MastZone zones[6])
{
    float cx = r.x + r.w * 0.54f;
    float baseY = r.y + r.h - 120.0f;
    float topY = r.y + 96.0f;
    zones[0].rect = (SeRect){ cx - 92, baseY - 16, 184, 44 };
    zones[0].label = "ОПОРА";
    zones[1].rect = (SeRect){ cx - 66, topY - 64, 132, 40 };
    zones[1].label = "ПАНЕЛИ";
    zones[2].rect = (SeRect){ cx - 56, topY - 12, 112, 34 };
    zones[2].label = "RRH";
    zones[3].rect = (SeRect){ cx - 210, baseY - 172, 128, 92 };
    zones[3].label = "ШКАФ BBU";
    zones[4].rect = (SeRect){ cx - 210, baseY - 74, 128, 44 };
    zones[4].label = "АКБ";
    zones[5].rect = (SeRect){ cx + 56, topY + 54, 118, 96 };
    zones[5].label = "РРЛ";
}

static void draw_mast_art(SeDraw *d, SeRect r)
{
    float cx = r.x + r.w * 0.54f;
    float baseY = r.y + r.h - 120.0f;
    float topY = r.y + 96.0f;
    float halfBase = 30.0f, halfTop = 11.0f;
    float y;

    /* Ground line. */
    se_fill(d, (SeRect){ r.x + 20, baseY + 2, r.w - 40, 2 }, C_LINE);
    /* Lattice tower. */
    se_line(d, cx - halfBase, baseY, cx - halfTop, topY, C_DIM, 2.0f);
    se_line(d, cx + halfBase, baseY, cx + halfTop, topY, C_DIM, 2.0f);
    se_line(d, cx, baseY, cx, topY, C_LINE, 1.0f);
    for (y = baseY - 8; y > topY; y -= 26.0f) {
        float t = (baseY - y) / (baseY - topY);
        float hw = halfBase + (halfTop - halfBase) * t;
        se_line(d, cx - hw, y, cx + hw, y - 12.0f, C_LINE, 1.0f);
        se_line(d, cx + hw, y, cx - hw, y - 12.0f, C_LINE, 1.0f);
    }
    /* Top spike. */
    se_line(d, cx, topY, cx, topY - 26.0f, C_DIM, 1.0f);

    /* Sector panels: three boxes with a small beam hint. */
    se_fill(d, (SeRect){ cx - 52, topY - 46, 30, 12 }, C_BG3);
    se_frame(d, (SeRect){ cx - 52, topY - 46, 30, 12 }, C_DIM, 1.0f);
    se_fill(d, (SeRect){ cx - 15, topY - 52, 30, 12 }, C_BG3);
    se_frame(d, (SeRect){ cx - 15, topY - 52, 30, 12 }, C_DIM, 1.0f);
    se_fill(d, (SeRect){ cx + 22, topY - 46, 30, 12 }, C_BG3);
    se_frame(d, (SeRect){ cx + 22, topY - 46, 30, 12 }, C_DIM, 1.0f);
    se_line(d, cx - 37, topY - 34, cx - 37, topY - 8, C_LINE, 1.0f);
    se_line(d, cx, topY - 40, cx, topY - 8, C_LINE, 1.0f);
    se_line(d, cx + 37, topY - 34, cx + 37, topY - 8, C_LINE, 1.0f);

    /* RRH boxes under the panels. */
    for (int i = 0; i < 3; ++i) {
        SeRect b = { cx - 44 + (float)i * 32, topY - 4, 24, 18 };
        se_fill(d, b, C_BG3);
        se_frame(d, b, C_STEEL, 1.0f);
        se_fill(d, (SeRect){ b.x + 4, b.y + 4, 16, 2 }, C_FAINT);
    }

    /* RRU jumpers. */
    se_line(d, cx - 37, topY - 34, cx - 34, topY - 4, C_STEEL, 1.0f);
    se_line(d, cx, topY - 40, cx, topY - 4, C_STEEL, 1.0f);
    se_line(d, cx + 37, topY - 34, cx + 34, topY - 4, C_STEEL, 1.0f);

    /* Microwave dish. */
    se_circle(d, cx + 96, topY + 92, 30.0f, C_BG3);
    se_circle_outline(d, cx + 96, topY + 92, 30.0f, C_DIM, 2.0f);
    se_circle(d, cx + 96, topY + 92, 6.0f, C_LINE_HI);
    se_line(d, cx + 96, topY + 92, cx + 20, topY + 40, C_DIM, 1.5f);

    /* Cabinet with BBU. */
    {
        SeRect cab = { cx - 198, baseY - 168, 104, 84 };
        se_fill(d, cab, C_BG3);
        se_frame(d, cab, C_DIM, 1.5f);
        for (int i = 0; i < 5; ++i) se_hline(d, cab.x + 8, cab.x + cab.w - 8, cab.y + 12 + i * 5.0f, C_LINE);
        se_fill(d, (SeRect){ cab.x + 10, cab.y + 44, 46, 28 }, C_BG2);
        se_frame(d, (SeRect){ cab.x + 10, cab.y + 44, 46, 28 }, C_OK, 1.0f);
        se_text(d, "BBU", cab.x + 14, cab.y + 50, 1, C_OK);
        se_fill(d, (SeRect){ cab.x + 62, cab.y + 44, 30, 28 }, C_BG2);
        se_frame(d, (SeRect){ cab.x + 62, cab.y + 44, 30, 28 }, C_STEEL, 1.0f);
        se_text(d, "OPTI", cab.x + 64, cab.y + 50, 1, C_FAINT);
    }
    /* Battery string. */
    {
        SeRect bat = { cx - 198, baseY - 70, 104, 34 };
        se_fill(d, bat, C_BG3);
        se_frame(d, bat, C_DIM, 1.5f);
        for (int i = 0; i < 4; ++i) {
            SeRect cell = { bat.x + 6 + (float)i * 24, bat.y + 6, 18, 22 };
            se_fill(d, cell, C_BG2);
            se_frame(d, cell, C_STEEL, 1.0f);
            se_fill(d, (SeRect){ cell.x + 6, cell.y + 3, 6, 2 }, C_OK);
        }
    }
    /* Optic / power cable from cabinet to mast base. */
    se_line(d, cx - 94, baseY - 130, cx - 24, baseY - 60, C_STEEL, 1.0f);
    se_line(d, cx - 94, baseY - 40, cx - 24, baseY - 6, C_STEEL, 1.0f);
}

void se_scene_mast(SeDraw *d, SeUi *ui, SeGame *g, SeRect rect)
{
    MastZone zones[6];
    int i;
    char buf[64];

    se_fill(d, rect, C_BG0);
    mast_zones(rect, zones);
    draw_mast_art(d, rect);

    for (i = 0; i < SE_NODE_COUNT; ++i) {
        SeRect z = zones[i].rect;
        int installed = g->m1.nodes[i];
        int hover = se_ui_hover(ui, z);
        SeColor border = installed ? C_OK : (hover ? C_BRIGHT : C_FAINT);
        char num[8];
        if (!installed) {
            se_dashed_rect(d, z, border, 5.0f, 4.0f);
        } else {
            se_frame(d, z, border, 1.0f);
        }
        snprintf(num, sizeof(num), "%d", i + 1);
        se_text(d, num, z.x + 5, z.y + 5, 1, installed ? C_OK : C_DIM);

        /* Leader line + label to the free side. */
        if (i == 3 || i == 4) {
            snprintf(buf, sizeof(buf), "%s", zones[i].label);
            se_text(d, buf, z.x - 150, z.y + 10, 1, installed ? C_OK : C_DIM);
            se_line(d, z.x - 24, z.y + 12, z.x - 4, z.y + 12, C_LINE, 1.0f);
        } else {
            snprintf(buf, sizeof(buf), "%s", zones[i].label);
            se_text(d, buf, z.x + z.w + 14, z.y + 8, 1, installed ? C_OK : C_DIM);
            se_line(d, z.x + z.w + 2, z.y + 10, z.x + z.w + 11, z.y + 10, C_LINE, 1.0f);
        }

        if (se_ui_take_click(ui, z)) se_game_m1_install(g, i);
    }

    /* Chain links. */
    {
        static const SeRect anchor[4] = { { 0, 0, 0, 0 } };
        (void)anchor;
    }
    {
        float cx = rect.x + rect.w * 0.54f;
        float baseY = rect.y + rect.h - 120.0f;
        SeRect linkRects[4];
        int installed = g->m1.nodes[1] && g->m1.nodes[2];
        linkRects[0] = (SeRect){ cx - 30, rect.y + 74, 60, 20 };
        linkRects[1] = (SeRect){ cx + 20, rect.y + 190, 120, 20 };
        linkRects[2] = (SeRect){ cx + 60, rect.y + 330, 120, 20 };
        linkRects[3] = (SeRect){ cx - 220, baseY - 100, 140, 20 };
        (void)installed;
        for (i = 0; i < SE_LINK_COUNT; ++i) {
            SeColor col = g->m1.links[i] ? C_OK : C_FAINT;
            snprintf(buf, sizeof(buf), "%s %s", g->m1.links[i] ? "✓" : "○", SE_M1_LINKS[i].loss);
            se_text(d, buf, linkRects[i].x, linkRects[i].y, 1, col);
            if (se_ui_take_click(ui, linkRects[i])) se_game_m1_link(g, i);
        }
    }

    /* Readouts. */
    se_text(d, "ПУСКОНАЛАДКА", rect.x + 16, rect.y + 14, 1, C_FAINT);
    snprintf(buf, sizeof(buf), "УЗЛЫ %d/6 · ЗВЕНЬЯ %d/4",
             g->m1.nodes[0] + g->m1.nodes[1] + g->m1.nodes[2] + g->m1.nodes[3] + g->m1.nodes[4] +
                 g->m1.nodes[5],
             g->m1.links[0] + g->m1.links[1] + g->m1.links[2] + g->m1.links[3]);
    se_text(d, buf, rect.x + 16, rect.y + 30, 2, C_TXT);
    if (g->m1.links[0] && g->m1.links[1] && g->m1.links[2] && g->m1.links[3]) {
        se_text(d, "КСВ 1,2 · ВЫХОД −0,8 ДБ · RSL −48 ДБМ · АКБ 100%", rect.x + 16, rect.y + 52, 1,
                C_OK);
    }
}

/* -------------------------------------------------------------- profiles */

typedef struct ProfileData {
    float dist_m;
    float h[160];
    float los[160];
    float fres[160];
    int n;
    float maxObstruction;
    int obstructionIndex;
} ProfileData;

static void build_profile(const SeWorld *w, SeVec2 a, float ha, SeVec2 b, float hb,
                          ProfileData *pd)
{
    int i;
    float d = se_dist2(a.x, a.y, b.x, b.y);
    pd->dist_m = d;
    pd->n = 140;
    pd->maxObstruction = -1e9f;
    pd->obstructionIndex = 0;
    for (i = 0; i < pd->n; ++i) {
        float t = (float)i / (float)(pd->n - 1);
        float x = a.x + (b.x - a.x) * t;
        float y = a.y + (b.y - a.y) * t;
        float d1 = d * t;
        float d2 = d * (1.0f - t);
        float los = ha + (hb - ha) * t;
        float fres = se_rf_fresnel_m(d, d1, d2, 1800.0f);
        float bulge = (d1 * d2) / (2.0f * 6371000.0f * (4.0f / 3.0f));
        pd->h[i] = se_world_height(w, x, y);
        pd->los[i] = los - bulge;
        pd->fres[i] = fres;
        if (pd->h[i] - pd->los[i] > pd->maxObstruction) {
            pd->maxObstruction = pd->h[i] - pd->los[i];
            pd->obstructionIndex = i;
        }
    }
}

static void profile_axes(SeDraw *d, SeRect plot, float distKm, float maxH)
{
    int i;
    for (i = 0; i <= 4; ++i) {
        float t = (float)i / 4.0f;
        float x = plot.x + plot.w * t;
        float y = plot.y + plot.h * t;
        char buf[32];
        se_vline(d, x, plot.y, plot.y + plot.h, se_alpha(C_LINE, 90));
        se_hline(d, plot.x, plot.x + plot.w, y, se_alpha(C_LINE, 90));
        {
            char km[24], hb[24];
            se_fmt_freq(km, sizeof(km), distKm * t);
            snprintf(buf, sizeof(buf), "%s КМ", km);
            se_text(d, buf, x + 2, plot.y + plot.h + 6, 1, C_FAINT);
            if (i == 0) se_text(d, "0", plot.x + plot.w + 4, plot.y + plot.h + 6, 1, C_FAINT);
            snprintf(hb, sizeof(hb), "%d М", (int)(maxH * (1.0f - t)));
            se_text_right(d, hb, plot.x - 6, plot.y + plot.h * t - 4, 1, C_FAINT);
        }
        (void)y;
    }
}

static void draw_profile_terrain(SeDraw *d, const ProfileData *pd, SeRect plot, float maxH)
{
    int i;
    for (i = 0; i < pd->n; ++i) {
        float t = (float)i / (float)(pd->n - 1);
        float x = plot.x + plot.w * t;
        float y = plot.y + plot.h * (1.0f - se_clampf(pd->h[i] / maxH, 0.0f, 1.0f));
        se_fill(d, (SeRect){ x, y, plot.w / (float)pd->n + 1.0f, plot.y + plot.h - y },
                (SeColor){ 52, 47, 43, 255 });
        se_fill(d, (SeRect){ x, y, plot.w / (float)pd->n + 1.0f, 2 },
                (SeColor){ 124, 111, 100, 255 });
    }
    /* Fresnel tube around the line of sight, then the sight line itself. */
    for (i = 0; i < pd->n; ++i) {
        float t = (float)i / (float)(pd->n - 1);
        float x = plot.x + plot.w * t;
        float losY = plot.y + plot.h * (1.0f - se_clampf(pd->los[i] / maxH, 0.0f, 1.0f));
        float fresY = plot.y +
                      plot.h * (1.0f - se_clampf((pd->los[i] + pd->fres[i]) / maxH, 0.0f, 1.0f));
        se_fill(d, (SeRect){ x, fresY, plot.w / (float)pd->n + 1.0f,
                             se_maxf(0.0f, losY - fresY) },
                se_alpha(C_STEEL, 34));
    }
    for (i = 1; i < pd->n; ++i) {
        float t0 = (float)(i - 1) / (float)(pd->n - 1);
        float t1 = (float)i / (float)(pd->n - 1);
        float x0 = plot.x + plot.w * t0;
        float x1 = plot.x + plot.w * t1;
        float y0 = plot.y + plot.h * (1.0f - se_clampf(pd->los[i - 1] / maxH, 0.0f, 1.0f));
        float y1 = plot.y + plot.h * (1.0f - se_clampf(pd->los[i] / maxH, 0.0f, 1.0f));
        se_line(d, x0, y0, x1, y1, C_BRIGHT, 1.0f);
    }
}

static void scene_profile_m2(SeDraw *d, SeUi *ui, SeGame *g, SeRect rect)
{
    int count = 0, idx = se_game_selected(g);
    const SeStation *stations = se_game_stations(g, &count);
    const SePoi *target = &g->world.pois[2]; /* ФАП — самая трудная точка */
    SeVec2 a, b;
    float ha, hb;
    ProfileData pd;
    SeRect plot;
    float maxH = 60.0f;
    int i;
    char buf[96];

    if (idx < 0 || idx >= count) idx = count > 0 ? 0 : -1;
    se_fill(d, rect, C_BG0);
    se_text(d, "ПРОФИЛЬ ЛУЧА", rect.x + 16, rect.y + 14, 2, C_DIM);
    se_text(d, g->mode == SE_MODE_SANDBOX ? "ПЕСОЧНИЦА · ЛУЧ ДО ФАПА" : "СМЕНА 02 · ЛУЧ ДО ФАПА",
            rect.x + 16, rect.y + 34, 1, C_FAINT);

    if (idx < 0) {
        se_text_box(d, "Поставь станцию — и здесь появится профиль рельефа с зоной Френеля.",
                    (SeRect){ rect.x + 20, rect.y + rect.h * 0.5f, rect.w - 40, 60 }, 2, C_FAINT, 0,
                    NULL);
        return;
    }
    a = (SeVec2){ stations[idx].x, stations[idx].y };
    b = (SeVec2){ target->x, target->y };
    ha = g->world.sites[stations[idx].site].summit_m + (float)stations[idx].height;
    hb = se_world_height(&g->world, b.x, b.y) + 2.0f;
    build_profile(&g->world, a, ha, b, hb, &pd);

    for (i = 0; i < pd.n; ++i) {
        if (pd.h[i] > maxH) maxH = pd.h[i];
        if (pd.los[i] > maxH) maxH = pd.los[i];
    }
    maxH *= 1.25f;
    plot = (SeRect){ rect.x + 44, rect.y + 70, rect.w - 80, rect.h - 210 };
    profile_axes(d, plot, pd.dist_m / 1000.0f, maxH);
    draw_profile_terrain(d, &pd, plot, maxH);

    /* Obstruction marker. */
    {
        float t = (float)pd.obstructionIndex / (float)(pd.n - 1);
        float x = plot.x + plot.w * t;
        float y = plot.y + plot.h * (1.0f - se_clampf(pd.h[pd.obstructionIndex] / maxH, 0.0f, 1.0f));
        float losY =
            plot.y + plot.h * (1.0f - se_clampf(pd.los[pd.obstructionIndex] / maxH, 0.0f, 1.0f));
        SeColor col = pd.maxObstruction > pd.fres[pd.obstructionIndex] * 0.6f ? C_ERR : C_OK;
        se_circle(d, x, y, 5.0f, col);
        se_line(d, x, y, x, losY, col, 1.0f);
        snprintf(buf, sizeof(buf), "%s %.0f дБ",
                 pd.maxObstruction > pd.fres[pd.obstructionIndex] * 0.6f ? "ДИФРАКЦИЯ" : "ПРЯМАЯ ВИДИМОСТЬ",
                 (double)se_rf_diffraction_db(pd.maxObstruction, pd.dist_m * 0.5f,
                                              pd.dist_m * 0.5f, 1800.0f));
        se_text(d, buf, x + 8, y - 12, 1, col);
    }

    /* Summary. */
    {
        SeRect box = { rect.x + 16, rect.y + rect.h - 128, rect.w - 32, 70 };
        const SeBandInfo *band = &SE_BANDS[stations[idx].band];
        float pl = se_rf_path_loss(&g->world, a.x, a.y, ha, b.x, b.y, hb, band->freqMHz, 0, NULL);
        float rsrp = se_rf_eirp_dbm(&stations[idx]) + se_rf_sector_gain(0.0f, -3.0f, 5.0f) - pl -
                     SE_RSRP_OFFSET_DB;
        se_fill(d, box, C_BG1);
        se_frame(d, box, C_LINE_SOFT, 1.0f);
        snprintf(buf, sizeof(buf), "БС%d «%s» → ФАП · %.1f КМ · %s", idx + 1,
                 g->world.sites[stations[idx].site].name, (double)(pd.dist_m / 1000.0f), band->label);
        se_text(d, buf, box.x + 10, box.y + 8, 2, C_TXT);
        snprintf(buf, sizeof(buf), "ПОТЕРИ %.0f ДБ · RSRP %.0f ДБМ · ПРОСВЕТ %.0f М",
                 (double)pl, (double)rsrp, (double)pd.fres[pd.obstructionIndex]);
        se_text(d, buf, box.x + 10, box.y + 30, 1, C_DIM);
        se_text(d, "ФОРМУЛА: FSPL = 32,44 + 20 LG F + 20 LG D; ЗА ГОРБОМ — ДИФРАКЦИЯ FRESNEL",
                box.x + 10, box.y + 46, 1, C_FAINT);
    }
    (void)ui;
}

static void scene_profile_m3(SeDraw *d, SeUi *ui, SeGame *g, SeRect rect)
{
    (void)ui;
    se_fill(d, rect, C_BG0);
    if (g->m3.current == 1) {
        SeVec2 a = { 2550.0f, 3100.0f };
        SeVec2 b = { 5100.0f, 2350.0f };
        float ha = g->world.sites[1].summit_m + 40.0f;
        float hb = se_world_height(&g->world, b.x, b.y) + 40.0f;
        ProfileData pd;
        SeRect plot;
        float maxH = 80.0f;
        int i;
        char buf[96];
        build_profile(&g->world, a, ha, b, hb, &pd);
        for (i = 0; i < pd.n; ++i)
            if (pd.h[i] > maxH) maxH = pd.h[i];
        maxH *= 1.3f;
        se_text(d, "РАДИОРЕЛЕЙНЫЙ ПРОЛЁТ · 15 ГГЦ", rect.x + 16, rect.y + 14, 2, C_DIM);
        se_text(d, "ЗОНА ФРЕНЕЛЯ ВОКРУГ ЛУЧА ДОЛЖНА БЫТЬ СВОБОДНА", rect.x + 16, rect.y + 34, 1, C_FAINT);
        plot = (SeRect){ rect.x + 44, rect.y + 70, rect.w - 80, rect.h - 320 };
        profile_axes(d, plot, pd.dist_m / 1000.0f, maxH);
        draw_profile_terrain(d, &pd, plot, maxH);

        /* Crane at 0.8 km sticking into the Fresnel tube. */
        {
            float x = plot.x + plot.w * (800.0f / pd.dist_m);
            float groundY = plot.y + plot.h * (1.0f - se_clampf(se_world_height(&g->world, 3350.0f, 2700.0f) / maxH, 0.0f, 1.0f));
            float topY = groundY - 120.0f;
            se_line(d, x, groundY, x, topY, C_WARN, 3.0f);
            se_line(d, x, topY, x + 70, topY + 12, C_WARN, 2.0f);
            se_line(d, x + 70, topY + 12, x + 70, topY + 34, C_LINE_HI, 1.0f);
            se_text(d, "КРАН", x + 6, topY - 14, 1, C_WARN);
            se_text(d, "0,8 КМ", x + 6, groundY + 6, 1, C_WARN);
        }
        /* RSL trace: stable -45, dips to -91 while the crane is in the beam. */
        {
            SeRect gbox = { rect.x + 24, rect.y + rect.h - 224, rect.w - 48, 108 };
            float mid = g->m3.solved[1] ? -45.0f : -45.0f;
            float dip = g->m3.solved[1] ? 0.0f : (sinf(g->m3.rslPhase * 1.3f) > 0.0f ? 46.0f : 0.0f);
            float lvl = mid - dip;
            se_fill(d, gbox, C_BG1);
            se_frame(d, gbox, C_LINE, 1.0f);
            se_text(d, "RSL НА ВХОДЕ РРЛ", gbox.x + 10, gbox.y + 8, 1, C_FAINT);
            for (i = 0; i < 60; ++i) {
                float t = (float)i / 59.0f;
                float x0 = gbox.x + 10 + t * (gbox.w - 20);
                float phase = sinf(g->m3.rslPhase * 1.3f - t * 6.0f);
                float v = g->m3.solved[1] ? -45.0f : (-45.0f - (phase > 0.0f ? 46.0f : 0.0f));
                float y0 = gbox.y + 24 + (-45.0f - v) * 1.2f;
                if (i > 0) {
                    float xp = gbox.x + 10 + (float)(i - 1) / 59.0f * (gbox.w - 20);
                    float pphase = sinf(g->m3.rslPhase * 1.3f - (float)(i - 1) / 59.0f * 6.0f);
                    float pv = g->m3.solved[1] ? -45.0f : (-45.0f - (pphase > 0.0f ? 46.0f : 0.0f));
                    float yp = gbox.y + 24 + (-45.0f - pv) * 1.2f;
                    se_line(d, xp, yp, x0, y0, g->m3.solved[1] ? C_OK : C_ERR, 1.5f);
                }
            }
            snprintf(buf, sizeof(buf), "%s %.0f ДБМ", g->m3.solved[1] ? "СТАБИЛЬНО" : "ПРОВАЛ",
                 (double)lvl);
            se_text_right(d, buf, gbox.x + gbox.w - 10, gbox.y + 8, 1,
                          g->m3.solved[1] ? C_OK : C_ERR);
        }
        se_text(d, "ПРИЧИНА ВНЕ ШКАФА: ПРЕПЯТСТВИЕ В СТВОРЕ. РЕШЕНИЕ — ОКНО РАБОТ.",
                rect.x + 24, rect.y + rect.h - 104, 1, C_FAINT);
    } else {
        /* OTDR trace. */
        SeRect plot = (SeRect){ rect.x + 44, rect.y + 80, rect.w - 80, rect.h - 330 };
        float breakKm = 1.8f;
        int i;
        char buf[80];
        se_text(d, "РЕФЛЕКТОГРАММА OTDR", rect.x + 16, rect.y + 14, 2, C_DIM);
        se_text(d, "ВСПЫШКА В ВОЛОКНО · ОТРАЖЕНИЕ ПОКАЗЫВАЕТ КИЛОМЕТР", rect.x + 16, rect.y + 34, 1,
                C_FAINT);
        se_fill(d, plot, C_BG1);
        se_frame(d, plot, C_LINE, 1.0f);
        for (i = 0; i <= 5; ++i) {
            float t = (float)i / 5.0f;
            float x = plot.x + plot.w * t;
            se_vline(d, x, plot.y, plot.y + plot.h, se_alpha(C_LINE, 70));
            {
                char tmp[24];
                se_fmt_freq(tmp, sizeof(tmp), 3.0f * t);
                snprintf(buf, sizeof(buf), "%s КМ", tmp);
            }
            se_text(d, buf, x + 3, plot.y + plot.h + 6, 1, C_FAINT);
        }
        {
            float prevX = plot.x, prevY = plot.y + 18;
            for (i = 1; i <= 200; ++i) {
                float km = 3.0f * (float)i / 200.0f;
                float db = 0.9f * km + 0.02f;
                float x = plot.x + plot.w * (km / 3.0f);
                float y = plot.y + 18 + db / 3.2f * (plot.h - 30);
                if (fabsf(km - 0.15f) < 0.03f) y -= 26.0f;
                if (fabsf(km - breakKm) < 0.03f) y -= 58.0f;
                if (km > breakKm + 0.03f) {
                    se_line(d, prevX, prevY, x, y, se_alpha(C_FAINT, 80), 1.0f);
                } else {
                    se_line(d, prevX, prevY, x, y, C_STEEL, 1.5f);
                }
                prevX = x;
                prevY = y;
            }
            {
                float x = plot.x + plot.w * (breakKm / 3.0f);
                se_vline(d, x, plot.y, plot.y + plot.h, se_alpha(C_ERR, 160));
                se_circle_outline(d, x, plot.y + 30, 12.0f, C_ERR, 2.0f);
                se_text(d, "ОБРЫВ 1,8 КМ", x + 16, plot.y + 24, 2, C_ERR);
            }
        }
        /* Battery gauge. */
        {
            SeRect box = { rect.x + 24, rect.y + rect.h - 218, rect.w - 48, 74 };
            float pct = se_clampf(g->m3.battery / 100.0f, 0.0f, 1.0f);
            se_fill(d, box, C_BG1);
            se_frame(d, box, C_LINE, 1.0f);
            snprintf(buf, sizeof(buf), "АКБ УЗЛА %.0f%% · ЗАПАС ~1,5 Ч", (double)g->m3.battery);
            se_text(d, buf, box.x + 10, box.y + 8, 1, C_DIM);
            se_fill(d, (SeRect){ box.x + 10, box.y + 28, box.w - 20, 18 }, C_BG3);
            se_fill(d, (SeRect){ box.x + 12, box.y + 30, (box.w - 24) * pct, 14 },
                    pct > 0.5f ? C_OK : (pct > 0.2f ? C_WARN : C_ERR));
            se_frame(d, (SeRect){ box.x + 10, box.y + 28, box.w - 20, 18 }, C_LINE, 1.0f);
            se_text(d, "ПИТАНИЕ → ТРАНСПОРТ → РАДИОМОСТ, ПОКА ИДЁТ СВАРКА",
                    box.x + 10, box.y + 52, 1, C_FAINT);
        }
    }
}

void se_scene_profile(SeDraw *d, SeUi *ui, SeGame *g, SeRect rect)
{
    if (g->mode == SE_MODE_M3) scene_profile_m3(d, ui, g, rect);
    else scene_profile_m2(d, ui, g, rect);
}

/* ------------------------------------------------------------------- SDR */

static const char *band_chip_short(int band)
{
    switch (band) {
    case SE_BAND_900: return "900";
    case SE_BAND_1800: return "1800";
    case SE_BAND_2100: return "2100";
    case SE_BAND_2600: return "2600";
    case SE_BAND_3500: return "3500";
    default: return "800";
    }
}

/* Filled area under the trace: one triangle strip, so the translucent body
 * has no seams. Per-column rectangles double-blend at the edges and read as
 * vertical stripes. */
static void spectrum_body(SeDraw *d, const SeSpectrum *sp, SeRect r, float minDb, float maxDb)
{
    SDL_Vertex v[SE_SPEC_BINS * 2];
    int idx[(SE_SPEC_BINS - 1) * 6];
    SeColor c = se_alpha(C_BLUE, 76);
    SDL_FColor col;
    int i;
    col.r = c.r / 255.0f;
    col.g = c.g / 255.0f;
    col.b = c.b / 255.0f;
    col.a = c.a / 255.0f;
    for (i = 0; i < SE_SPEC_BINS; ++i) {
        float x = r.x + (float)i / (float)(SE_SPEC_BINS - 1) * r.w;
        float y = r.y + r.h * (1.0f - se_clampf((sp->bins[i] - minDb) / (maxDb - minDb), 0.0f, 1.0f));
        v[i * 2].position = (SDL_FPoint){ x, y };
        v[i * 2 + 1].position = (SDL_FPoint){ x, r.y + r.h };
        v[i * 2].color = col;
        v[i * 2 + 1].color = col;
        v[i * 2].tex_coord = (SDL_FPoint){ 0, 0 };
        v[i * 2 + 1].tex_coord = (SDL_FPoint){ 0, 0 };
    }
    for (i = 0; i < SE_SPEC_BINS - 1; ++i) {
        idx[i * 6 + 0] = i * 2;
        idx[i * 6 + 1] = i * 2 + 1;
        idx[i * 6 + 2] = i * 2 + 2;
        idx[i * 6 + 3] = i * 2 + 2;
        idx[i * 6 + 4] = i * 2 + 1;
        idx[i * 6 + 5] = i * 2 + 3;
    }
    SDL_RenderGeometry(d->r, NULL, v, SE_SPEC_BINS * 2, idx, (SE_SPEC_BINS - 1) * 6);
}

static void spectrum_plot(SeDraw *d, const SeSpectrum *sp, SeRect r)
{
    int i;
    float minDb = -118.0f, maxDb = -40.0f;
    char buf[32];
    se_fill(d, r, (SeColor){ 26, 25, 24, 255 });
    /* dBm grid. */
    for (i = 0; i <= 3; ++i) {
        float db = minDb + (maxDb - minDb) * (float)i / 3.0f;
        float y = r.y + r.h * (1.0f - (float)i / 3.0f);
        se_hline(d, r.x, r.x + r.w, y, se_alpha(C_LINE, 80));
        snprintf(buf, sizeof(buf), "%.0f", (double)db);
        se_text(d, buf, r.x + 3, i == 3 ? y + 2 : y - 9, 1, C_FAINT);
    }
    /* Spectrum trace with a filled body. */
    spectrum_body(d, sp, r, minDb, maxDb);
    for (i = 0; i < SE_SPEC_BINS; ++i) {
        float x0 = r.x + floorf((float)i * r.w / (float)SE_SPEC_BINS);
        float x1 = r.x + ceilf((float)(i + 1) * r.w / (float)SE_SPEC_BINS);
        float y = r.y + r.h * (1.0f - se_clampf((sp->bins[i] - minDb) / (maxDb - minDb), 0.0f, 1.0f));
        se_fill(d, (SeRect){ x0, y, x1 - x0, 1.0f }, C_DIM);
    }
    /* VFO marker. */
    {
        float x = r.x + (sp->vfoMHz - (sp->centerMHz - sp->spanMHz * 0.5f)) / sp->spanMHz * r.w;
        if (x >= r.x && x <= r.x + r.w) {
            se_vline(d, x, r.y, r.y + r.h, C_ACCENT);
            se_triangle(d, x, r.y, x - 5, r.y - 8, x + 5, r.y - 8, C_ACCENT);
        }
    }
    se_frame(d, r, C_LINE, 1.0f);
}

void se_scene_meter(SeDraw *d, const SeSpectrum *sp, SeRect rect)
{
    spectrum_plot(d, sp, rect);
}

static void spectrum_axis(SeDraw *d, const SeSpectrum *sp, SeRect r)
{
    int i;
    char buf[24];
    for (i = 0; i <= 4; ++i) {
        float t = (float)i / 4.0f;
        float f = sp->centerMHz - sp->spanMHz * 0.5f + sp->spanMHz * t;
        se_vline(d, r.x + r.w * t, r.y, r.y + 4, C_LINE);
        {
            char tmp[24];
            se_fmt_freq(tmp, sizeof(tmp), f);
            snprintf(buf, sizeof(buf), "%s", tmp);
        }
        if (i == 0) se_text(d, buf, r.x + r.w * t, r.y + 6, 1, C_FAINT);
        else if (i == 4) se_text_right(d, buf, r.x + r.w, r.y + 6, 1, C_FAINT);
        else se_text_centered(d, buf, r.x + r.w * t, r.y + 6, 1, C_FAINT);
    }
}

static void sdr_waterfall(SeDraw *d, SeUi *ui, SeGame *g, SeRect rect)
{
    SeSpectrum *sp = &g->spectrum;
    int palette = (g->mode == SE_MODE_M3 && g->m3.solved[0]) ? 2 : 0;
    (void)ui;
    se_draw_waterfall(d, (const float(*)[256])sp->waterfall, SE_WF_ROWS, sp->wfHead, rect, palette);
    se_frame(d, rect, C_LINE, 1.0f);
    se_fill(d, (SeRect){ rect.x + 1, rect.y + 1, rect.w - 2, 13 }, se_alpha(C_BG0, 170));
    se_text(d, "ВОДОПАД · 4 С", rect.x + 6, rect.y + 4, 1, C_FAINT);
    se_text_right(d, "ВЕРХ = СЕЙЧАС", rect.x + rect.w - 6, rect.y + 4, 1, C_FAINT);
}

static int sdr_list(SeDraw *d, SeUi *ui, SeGame *g, SeRect rect, int maxRows)
{
    SeSpectrum *sp = &g->spectrum;
    char buf[64], b2[64];
    int i, drawn = 0, rows;
    float rowH = 21.0f;
    rows = maxRows;
    if (rows > 4) rows = 4;
    if (rows <= 0) return 0;
    se_text(d, "СИГНАЛЫ В ПОЛОСЕ", rect.x, rect.y, 1, C_FAINT);
    for (i = 0; i < sp->carrierCount && drawn < rows; ++i) {
        const SeCarrier *c = &sp->carriers[i];
        SeRect row = { rect.x, rect.y + 15 + (float)drawn * rowH, rect.w, 19 };
        SeColor col = c->suspicious ? C_WARN : (c->ours ? C_BRIGHT : C_DIM);
        if (se_ui_take_click(ui, row)) sp->vfoMHz = c->freqMHz;
        se_fill(d, row, se_ui_hover(ui, row) ? C_BG3 : C_BG2);
        se_text(d, se_fmt_freq(buf, sizeof(buf), c->freqMHz), row.x + 6, row.y + 5, 1, col);
        se_text(d, c->label, row.x + 70, row.y + 5, 1, col);
        se_text_right(d, se_fmt_db(b2, sizeof(b2), c->levelDbm), row.x + row.w - 6, row.y + 5, 1,
                      c->ours ? C_OK : C_FAINT);
        drawn++;
    }
    if (drawn == 0) se_text(d, "несущих нет — только шум", rect.x + 6, rect.y + 20, 1, C_FAINT);
    se_frame(d, (SeRect){ rect.x, rect.y + 14, rect.w, (float)drawn * rowH + 6 }, C_LINE_SOFT, 1.0f);
    return drawn;
}

void se_scene_sdr(SeDraw *d, SeUi *ui, SeGame *g, SeRect rect)
{
    SeSpectrum *sp = &g->spectrum;
    char buf[64], b2[112];
    float y = rect.y;
    int wide = rect.w > 500.0f;
    int i;
    SeRect left = { rect.x, 0, rect.w, 0 };
    SeRect right = { 0, 0, 0, 0 };
    SeAir air;

    /* Band chips: 6 across, D-AMPS stays locked until 3/3 shifts. */
    {
        float cw = (rect.w - 10.0f) / 6.0f;
        for (i = 0; i < SE_SDR_BANDS; ++i) {
            int band = SE_SDR_CHIP_BANDS[i];
            int locked = !se_spectrum_band_unlocked(band, g->progress.dampsUnlocked);
            SeRect chip = { rect.x + (float)i * cw, y, cw - 2, 26 };
            if (se_ui_chip(ui, chip, band_chip_short(band), sp->band == band, 1)) {
                if (locked) {
                    se_game_log(g, SE_LOG_WARN,
                                "Диапазон 800 · D-AMPS закрыт: пройди 3 смены. Учебный режим, без "
                                "реального эфира.");
                } else {
                    se_spectrum_tune(sp, band);
                }
            }
            if (locked) {
                /* Small padlock instead of a loose mark: body plus shackle. */
                float lx = chip.x + chip.w - 15.0f;
                float ly = chip.y + 13.0f;
                se_frame(d, chip, C_WARN, 1.0f);
                if (chip.w >= 76.0f) {
                    se_fill(d, (SeRect){ lx, ly, 8, 6 }, C_WARN);
                    se_frame(d, (SeRect){ lx + 1.5f, ly - 4.0f, 5, 4 }, C_WARN, 1.0f);
                    se_fill(d, (SeRect){ lx + 3, ly + 2, 2, 2 }, C_BG2);
                }
            }
        }
    }
    y += 32.0f;

    /* Spectrum spans the full width, the readout sits beside the waterfall. */
    {
        float avail = rect.y + rect.h - y;
        float specH = wide ? se_clampf(avail * 0.30f, 90.0f, 190.0f)
                           : se_clampf(avail * 0.25f, 54.0f, 96.0f);
        SeRect spec = { rect.x, y, rect.w, specH };
        spectrum_plot(d, sp, spec);
        se_text_right(d, "СПЕКТР СЕЙЧАС", spec.x + spec.w - 6, spec.y + 5, 1, C_FAINT);
        if (se_ui_take_click(ui, spec)) {
            sp->vfoMHz = sp->centerMHz - sp->spanMHz * 0.5f +
                         (ui->mx - spec.x) / spec.w * sp->spanMHz;
        }
        spectrum_axis(d, sp, (SeRect){ spec.x, spec.y + spec.h + 4, spec.w, 18 });
        y += specH + 26.0f;
    }

    if (wide) {
        left.w = floorf(rect.w * 0.63f);
        left.x = rect.x;
        left.y = y;
        left.h = rect.y + rect.h - y;
        right.x = left.x + left.w + 14.0f;
        right.y = y;
        right.w = rect.w - left.w - 14.0f;
        right.h = left.h;
    } else {
        left.x = rect.x;
        left.w = rect.w;
        left.y = y;
        left.h = rect.y + rect.h - y;
        right = left;
    }

    /* Waterfall. */
    {
        float wfH = wide ? se_clampf(left.h * 0.34f, 90.0f, 210.0f)
                         : se_clampf(left.h * 0.27f, 50.0f, 104.0f);
        SeRect wf = { left.x, left.y, left.w, wfH };
        sdr_waterfall(d, ui, g, wf);
        left.y += wfH + 10.0f;
    }

    se_game_fill_air(g, &air);

    if (!wide) {
        float bottom = left.y + left.h;
        /* VFO readout. */
        se_text(d, "VFO", left.x, left.y, 1, C_FAINT);
        se_text(d, se_fmt_freq_unit(buf, sizeof(buf), sp->vfoMHz), left.x, left.y + 9, 3, C_BRIGHT);
        snprintf(b2, sizeof(b2), "%s · SNR %.0f ДБ", se_fmt_db(buf, sizeof(buf), sp->levelDbm),
                 (double)sp->snrDb);
        se_text_right(d, b2, left.x + left.w, left.y + 12, 1, C_DIM);
        left.y += 44.0f;

        /* Controls. */
        if (se_ui_button(ui, (SeRect){ left.x, left.y, left.w * 0.48f, 30 }, "◎ НАВЕСТИ НА ПИК", 1))
            se_spectrum_peak(sp, &air);
        if (se_ui_button(ui, (SeRect){ left.x + left.w * 0.52f, left.y, left.w * 0.48f, 30 },
                         sp->listening ? "ПРОСЛУШКА: ВКЛ" : "ПРОСЛУШКА: МЬЮТ", 1)) {
            sp->listening = !sp->listening;
            if (sp->listening) g->sound = 1;
        }
        if (sp->listening)
            se_frame(d, (SeRect){ left.x + left.w * 0.52f, left.y, left.w * 0.48f, 30 }, C_OK, 1.0f);
        left.y += 36.0f;

        /* What the VFO would sound like. */
        se_text(d, se_timbre_name(se_spectrum_timbre(sp, &air)), left.x, left.y, 1,
                sp->listening ? C_OK : C_FAINT);
        left.y += 16.0f;

        sdr_list(d, ui, g, (SeRect){ left.x, left.y, left.w, bottom - left.y }, 4);
        (void)bottom;
    } else {
        float bottom = left.y + left.h;
        SeRect vfo = { right.x, right.y, right.w, 104 };
        char band[96];
        int rows = (int)((bottom - left.y) / 21.0f);

        sdr_list(d, ui, g, (SeRect){ left.x, left.y, left.w, bottom - left.y }, rows);

        se_fill(d, vfo, C_BG2);
        se_frame(d, vfo, C_LINE, 1.0f);
        se_fill(d, (SeRect){ vfo.x + 1, vfo.y + 1, 3, vfo.h - 2 }, C_ACCENT);
        se_text(d, "VFO", vfo.x + 12, vfo.y + 10, 1, C_FAINT);
        {
            int fs = se_text_width(se_fmt_freq_unit(buf, sizeof(buf), sp->vfoMHz), 3) + 24 < (int)vfo.w
                         ? 3
                         : 2;
            se_text(d, se_fmt_freq_unit(b2, sizeof(b2), sp->vfoMHz), vfo.x + 12, vfo.y + 22, fs,
                    C_BRIGHT);
        }
        snprintf(band, sizeof(band), "%s · SNR %.0f ДБ",
                 se_fmt_db(buf, sizeof(buf), sp->levelDbm), (double)sp->snrDb);
        se_text(d, band, vfo.x + 12, vfo.y + 80, 1, C_DIM);

        se_ui_button(ui, (SeRect){ right.x, vfo.y + 114, right.w, 34 }, "◎ НАВЕСТИ НА ПИК", 1);
        if (se_ui_button(ui, (SeRect){ right.x, vfo.y + 154, right.w, 34 },
                         sp->listening ? "ПРОСЛУШКА: ВКЛ" : "ПРОСЛУШКА: МЬЮТ", 1)) {
            sp->listening = !sp->listening;
            if (sp->listening) g->sound = 1;
        }
        if (sp->listening)
            se_frame(d, (SeRect){ right.x, vfo.y + 154, right.w, 34 }, C_OK, 1.0f);

        se_text(d, se_timbre_name(se_spectrum_timbre(sp, &air)), right.x, vfo.y + 202, 1,
                sp->listening ? C_OK : C_FAINT);

        /* Short field note, only when the column is tall enough to hold it. */
        if (right.h > 330.0f) {
            SeRect note = { right.x, vfo.y + 224, right.w, right.h - 234 };
            se_fill(d, note, C_BG1);
            se_frame(d, note, C_LINE_SOFT, 1.0f);
            se_text(d, "КАК ЧИТАТЬ", note.x + 10, note.y + 10, 1, C_ACCENT);
            se_text_box(d,
                        "Пик — несущая, полка — модуляция. Водопад показывает те же полосы во "
                        "времени: вертикальные столбы — помехи, редкие точки — слабые пакеты.",
                        (SeRect){ note.x + 10, note.y + 26, note.w - 20, note.h - 34 }, 1, C_DIM, 0,
                        NULL);
        }
    }
}

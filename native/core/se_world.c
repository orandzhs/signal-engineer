/* SPDX-License-Identifier: AGPL-3.0-or-later
 * SPDX-FileCopyrightText: Copyright (C) 2026 orandzhs
 */
#include "se_world.h"

#include <string.h>

/* --- fixed geography of the training area ------------------------------- */

typedef struct HillSpec {
    float x, y, height_m, sigma_m;
} HillSpec;

static const HillSpec HILLS[] = {
    { 1150.0f, 2650.0f, 168.0f, 640.0f }, /* Сосновая */
    { 2550.0f, 3100.0f, 196.0f, 690.0f }, /* Ветров */
    { 5100.0f, 2350.0f, 142.0f, 560.0f }, /* Восточная трасса */
    { 1800.0f, 1650.0f, 62.0f, 380.0f },  /* Школьный холм */
    { 3050.0f, 2050.0f, 88.0f, 420.0f },  /* Центральная сопка */
    { 4000.0f, 1180.0f, 34.0f, 300.0f },  /* Порт */
    { 3750.0f, 1850.0f, 148.0f, 470.0f }, /* безымянный гребень перед ФАПом */
    { 5200.0f, 3400.0f, 120.0f, 700.0f }, /* северо-восточный хребет */
};
#define SE_HILL_COUNT ((int)(sizeof(HILLS) / sizeof(HILLS[0])))

static float shore_y(float x)
{
    return 780.0f + 0.085f * x + 70.0f * sinf(x / 620.0f) + 25.0f * sinf(x / 170.0f + 1.3f);
}

static void define_sites(SeWorld *w)
{
    static const SeSite sites[SE_MAX_SITES] = {
        { "sosnovaya", "Сосновая", 1150.0f, 2650.0f, 0.0f, 34.0f },
        { "vetrov", "Ветров", 2550.0f, 3100.0f, 0.0f, 30.0f },
        { "east", "Восточная", 5100.0f, 2350.0f, 0.0f, 30.0f },
        { "school", "Школьный холм", 1800.0f, 1650.0f, 0.0f, 26.0f },
        { "central", "Центральная", 3050.0f, 2050.0f, 0.0f, 28.0f },
        { "port", "Порт", 4000.0f, 1180.0f, 0.0f, 24.0f },
    };
    memcpy(w->sites, sites, sizeof(sites));
    w->siteCount = SE_MAX_SITES;
}

static void define_pois(SeWorld *w)
{
    static const SePoi pois[SE_MAX_POIS] = {
        { "town", "Посёлок", 2700.0f, 2000.0f, 0.30f, 0, 1100.0f },
        { "school", "Школа", 1900.0f, 1750.0f, 0.12f, 1, 600.0f },
        { "fap", "ФАП", 4350.0f, 1450.0f, 0.10f, 1, 520.0f },
        { "lcd", "ЖК Меридиан", 3150.0f, 1300.0f, 0.20f, 0, 620.0f },
        { "dacha", "Дачи", 1500.0f, 1150.0f, 0.13f, 0, 760.0f },
        { "highway", "Трасса", 5100.0f, 2500.0f, 0.15f, 0, 900.0f },
    };
    memcpy(w->pois, pois, sizeof(pois));
    w->poiCount = SE_MAX_POIS;
}

static void add_road(SeWorld *w, const float *xy, int n)
{
    SePolyline *r;
    int i;
    if (w->roadCount >= SE_MAX_ROADS || n < 2) return;
    r = &w->roads[w->roadCount++];
    r->n = n > SE_MAX_ROAD_PTS ? SE_MAX_ROAD_PTS : n;
    for (i = 0; i < r->n; ++i) {
        r->x[i] = xy[i * 2];
        r->y[i] = xy[i * 2 + 1];
    }
}

static void define_roads(SeWorld *w)
{
    static const float coast[] = {
        120.0f, 1420.0f, 900.0f, 1500.0f, 1700.0f, 1520.0f,
        2400.0f, 1490.0f, 3100.0f, 1450.0f, 3900.0f, 1500.0f,
        4700.0f, 1700.0f, 5500.0f, 1980.0f
    };
    static const float uplink[] = {
        1500.0f, 1250.0f, 1850.0f, 1700.0f, 2100.0f, 2350.0f,
        2450.0f, 2900.0f, 2550.0f, 3100.0f
    };
    static const float east[] = {
        3150.0f, 1350.0f, 3700.0f, 1700.0f, 4300.0f, 1600.0f,
        4600.0f, 2000.0f, 5100.0f, 2350.0f
    };
    static const float north[] = {
        2450.0f, 2900.0f, 3050.0f, 2350.0f, 3150.0f, 1400.0f
    };
    add_road(w, coast, (int)(sizeof(coast) / sizeof(coast[0]) / 2));
    add_road(w, uplink, (int)(sizeof(uplink) / sizeof(uplink[0]) / 2));
    add_road(w, east, (int)(sizeof(east) / sizeof(east[0]) / 2));
    add_road(w, north, (int)(sizeof(north) / sizeof(north[0]) / 2));
}

static void build_terrain(SeWorld *w)
{
    int gy, gx;
    for (gy = 0; gy < SE_GRID_H; ++gy) {
        for (gx = 0; gx < SE_GRID_W; ++gx) {
            float x = ((float)gx + 0.5f) * SE_CELL_M;
            float y = ((float)gy + 0.5f) * SE_CELL_M;
            SeCell *c = &w->grid[gy][gx];
            float h, forestNoise, urbanNoise;
            int i;

            memset(c, 0, sizeof(*c));
            if (y < shore_y(x)) {
                c->water = 1;
                c->h = 0.0f;
                continue;
            }
            h = 18.0f + 16.0f * se_fbm2(x / 950.0f, y / 950.0f, w->seed, 4);
            for (i = 0; i < SE_HILL_COUNT; ++i) {
                float dx = x - HILLS[i].x;
                float dy = y - HILLS[i].y;
                float s = HILLS[i].sigma_m;
                h += HILLS[i].height_m * expf(-(dx * dx + dy * dy) / (2.0f * s * s));
            }
            /* Coastal shelf: land slopes down towards the bay. */
            {
                float dshore = y - shore_y(x);
                if (dshore < 260.0f) h = h * (dshore / 260.0f) + 2.0f;
            }
            h += 6.0f * (se_noise2(x / 160.0f, y / 160.0f, w->seed ^ 0x51u) - 0.5f);
            c->h = se_maxf(1.5f, h);

            forestNoise = se_fbm2(x / 700.0f + 11.0f, y / 700.0f - 4.0f, w->seed ^ 0xa5u, 3);
            c->forest = forestNoise > 0.56f && c->h > 18.0f;

            urbanNoise = se_noise2(x / 380.0f, y / 380.0f, w->seed ^ 0x77u);
            c->urban = urbanNoise > 0.62f && c->h < 60.0f &&
                       se_dist2(x, y, w->pois[0].x, w->pois[0].y) < 1500.0f;
        }
    }
    /* Sites always sit on their summit, and summits are never water. */
    for (int i = 0; i < w->siteCount; ++i) {
        SeSite *s = &w->sites[i];
        s->summit_m = se_world_height(w, s->x, s->y);
    }
}

static void build_buildings(SeWorld *w)
{
    uint32_t rng = w->seed ^ 0x1d3u;
    int p;
    w->buildingCount = 0;
    for (p = 0; p < w->poiCount; ++p) {
        const SePoi *poi = &w->pois[p];
        int count = (int)(poi->weight * 34.0f);
        int i;
        for (i = 0; i < count && w->buildingCount < SE_MAX_BUILDINGS; ++i) {
            float ang = se_rng_float(&rng) * 2.0f * SE_PI;
            float rad = poi->radius_m * (0.15f + 0.75f * se_rng_float(&rng));
            float x = poi->x + cosf(ang) * rad;
            float y = poi->y + sinf(ang) * rad * 0.8f;
            SeBuilding *b;
            if (!se_world_inside(x, y) || se_world_water(w, x, y)) continue;
            b = &w->buildings[w->buildingCount++];
            b->x = x;
            b->y = y;
            b->w = 55.0f + 95.0f * se_rng_float(&rng);
            b->h = 40.0f + 70.0f * se_rng_float(&rng);
            b->rot_deg = se_rng_float(&rng) * 180.0f;
        }
    }
}

static void build_demand(SeWorld *w)
{
    int counts[SE_MAX_POIS] = { 0 };
    int gx, gy, p;
    float weights[SE_MAX_POIS] = { 0 };

    w->demandCount = 0;
    for (gy = 0; gy < SE_GRID_H; ++gy) {
        for (gx = 0; gx < SE_GRID_W; ++gx) {
            float x = ((float)gx + 0.5f) * SE_CELL_M;
            float y = ((float)gy + 0.5f) * SE_CELL_M;
            int best = -1;
            float bestNorm = 2.0f;
            if (se_world_water(w, x, y) || !se_world_inside(x, y)) continue;
            for (p = 0; p < w->poiCount; ++p) {
                float d = se_dist2(x, y, w->pois[p].x, w->pois[p].y) / w->pois[p].radius_m;
                if (d < bestNorm) {
                    bestNorm = d;
                    best = p;
                }
            }
            if (best < 0 || bestNorm > 1.0f) continue;
            if (w->demandCount >= SE_MAX_DEMAND) continue;
            w->demand[w->demandCount].x = x;
            w->demand[w->demandCount].y = y;
            w->demand[w->demandCount].terrain_h = se_world_height(w, x, y);
            w->demand[w->demandCount].poi = best;
            w->demand[w->demandCount].weight = 0.0f;
            w->demandCount++;
            counts[best]++;
        }
    }
    for (p = 0; p < w->poiCount; ++p) {
        weights[p] = counts[p] > 0 ? w->pois[p].weight / (float)counts[p] : 0.0f;
    }
    for (int i = 0; i < w->demandCount; ++i) {
        w->demand[i].weight = weights[w->demand[i].poi];
    }
}

void se_world_init(SeWorld *w, uint32_t seed)
{
    memset(w, 0, sizeof(*w));
    w->seed = seed ? seed : 20260401u;
    define_sites(w);
    define_pois(w);
    define_roads(w);
    build_terrain(w);
    build_buildings(w);
    build_demand(w);
}

int se_world_inside(float x, float y)
{
    return x >= 0.0f && y >= 0.0f && x < SE_MAP_W && y < SE_MAP_H;
}

static const SeCell *cell_at(const SeWorld *w, float x, float y)
{
    int gx = (int)(x / SE_CELL_M);
    int gy = (int)(y / SE_CELL_M);
    if (gx < 0) gx = 0;
    if (gy < 0) gy = 0;
    if (gx >= SE_GRID_W) gx = SE_GRID_W - 1;
    if (gy >= SE_GRID_H) gy = SE_GRID_H - 1;
    return &w->grid[gy][gx];
}

float se_world_height(const SeWorld *w, float x, float y)
{
    float fx = x / SE_CELL_M - 0.5f;
    float fy = y / SE_CELL_M - 0.5f;
    int x0 = (int)floorf(fx);
    int y0 = (int)floorf(fy);
    float tx = fx - (float)x0;
    float ty = fy - (float)y0;
    float h00, h10, h01, h11;
    x0 = se_clampi(x0, 0, SE_GRID_W - 1);
    y0 = se_clampi(y0, 0, SE_GRID_H - 1);
    h00 = w->grid[y0][x0].h;
    h10 = w->grid[y0][se_clampi(x0 + 1, 0, SE_GRID_W - 1)].h;
    h01 = w->grid[se_clampi(y0 + 1, 0, SE_GRID_H - 1)][x0].h;
    h11 = w->grid[se_clampi(y0 + 1, 0, SE_GRID_H - 1)][se_clampi(x0 + 1, 0, SE_GRID_W - 1)].h;
    return se_lerpf(se_lerpf(h00, h10, tx), se_lerpf(h01, h11, tx), ty);
}

int se_world_water(const SeWorld *w, float x, float y)
{
    return cell_at(w, x, y)->water;
}

int se_world_forest(const SeWorld *w, float x, float y)
{
    return cell_at(w, x, y)->forest;
}

int se_world_urban(const SeWorld *w, float x, float y)
{
    return cell_at(w, x, y)->urban;
}

int se_world_building_at(const SeWorld *w, float x, float y)
{
    int i;
    for (i = 0; i < w->buildingCount; ++i) {
        const SeBuilding *b = &w->buildings[i];
        float a = se_deg2rad(-b->rot_deg);
        float dx = x - b->x;
        float dy = y - b->y;
        float lx = dx * cosf(a) - dy * sinf(a);
        float ly = dx * sinf(a) + dy * cosf(a);
        if (fabsf(lx) <= b->w * 0.5f && fabsf(ly) <= b->h * 0.5f) return 1;
    }
    return 0;
}

float se_world_bearing(float fromX, float fromY, float toX, float toY)
{
    float b = atan2f(toX - fromX, toY - fromY) * SE_RAD2DEG;
    if (b < 0.0f) b += 360.0f;
    return b;
}

float se_world_nearest_site(const SeWorld *w, float x, float y, int *indexOut)
{
    float best = 1e9f;
    int bestI = -1, i;
    for (i = 0; i < w->siteCount; ++i) {
        float d = se_dist2(x, y, w->sites[i].x, w->sites[i].y);
        if (d < best) {
            best = d;
            bestI = i;
        }
    }
    if (indexOut) *indexOut = bestI;
    return best;
}

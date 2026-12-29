/* SPDX-License-Identifier: AGPL-3.0-or-later
 * SPDX-FileCopyrightText: Copyright (C) 2026 orandzhs
 * Procedural Primorye coast: terrain, sites, POIs, demand points.
 * Everything is seeded from a 32-bit value, so runs are reproducible.
 */
#ifndef SE_WORLD_H
#define SE_WORLD_H

#include "se_math.h"

#define SE_MAP_W 6000.0f
#define SE_MAP_H 4500.0f
#define SE_GRID_W 60
#define SE_GRID_H 45
#define SE_CELL_M (SE_MAP_W / (float)SE_GRID_W)

#define SE_MAX_SITES 6
#define SE_MAX_POIS 6
#define SE_MAX_BUILDINGS 48
#define SE_MAX_ROADS 6
#define SE_MAX_ROAD_PTS 14
#define SE_MAX_DEMAND 1400

typedef struct SeCell {
    float h;               /* metres above sea level */
    unsigned char water;   /* 1 = bay / sea */
    unsigned char forest;  /* 1 = dense foliage patch */
    unsigned char urban;   /* 1 = built-up block (extra penetration loss) */
} SeCell;

typedef struct SeSite {
    const char *id;
    const char *name;
    float x, y;
    float summit_m;   /* filled by se_world_init */
    float cost;       /* relative site preparation cost, base station units */
} SeSite;

typedef struct SePoi {
    const char *id;
    const char *name;
    float x, y;
    float weight;     /* share of evening traffic */
    int priority;     /* school / FAP must be online */
    float radius_m;
} SePoi;

typedef struct SePolyline {
    float x[SE_MAX_ROAD_PTS];
    float y[SE_MAX_ROAD_PTS];
    int n;
} SePolyline;

typedef struct SeBuilding {
    float x, y, w, h, rot_deg;
} SeBuilding;

typedef struct SeDemand {
    float x, y;
    float terrain_h;
    int poi;
    float weight;   /* normalized so that the whole settlement sums to 1 */
} SeDemand;

typedef struct SeWorld {
    SeCell grid[SE_GRID_H][SE_GRID_W];
    SeSite sites[SE_MAX_SITES];
    int siteCount;
    SePoi pois[SE_MAX_POIS];
    int poiCount;
    SeBuilding buildings[SE_MAX_BUILDINGS];
    int buildingCount;
    SePolyline roads[SE_MAX_ROADS];
    int roadCount;
    SeDemand demand[SE_MAX_DEMAND];
    int demandCount;
    uint32_t seed;
} SeWorld;

void se_world_init(SeWorld *w, uint32_t seed);

int se_world_inside(float x, float y);
float se_world_height(const SeWorld *w, float x, float y);
int se_world_water(const SeWorld *w, float x, float y);
int se_world_forest(const SeWorld *w, float x, float y);
int se_world_urban(const SeWorld *w, float x, float y);
int se_world_building_at(const SeWorld *w, float x, float y);

/* Compass bearing (0 = north/+y, 90 = east/+x), degrees. */
float se_world_bearing(float fromX, float fromY, float toX, float toY);

/* Distance to the nearest site, metres (used for map hints). */
float se_world_nearest_site(const SeWorld *w, float x, float y, int *indexOut);

#endif /* SE_WORLD_H */

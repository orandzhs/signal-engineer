/* SPDX-License-Identifier: AGPL-3.0-or-later
 * SPDX-FileCopyrightText: Copyright (C) 2026 orandzhs
 * Radio model: link budget, terrain diffraction, sector pattern, capacity.
 * Deliberately simple enough to stay honest: every number below is either a
 * textbook formula (FSPL, knife-edge diffraction, Fresnel radius) or a clearly
 * labelled teaching assumption.
 */
#ifndef SE_RF_H
#define SE_RF_H

#include "se_world.h"

#define SE_MAX_STATIONS 6
#define SE_MAX_SECTORS 3
#define SE_RSRP_OFFSET_DB 32.0f /* receiver reference + body loss, band independent */
#define SE_BASE_DEMAND_MBPS 230.0f

typedef enum SeBandId {
    SE_BAND_900 = 0,
    SE_BAND_1800,
    SE_BAND_2100,
    SE_BAND_2600,
    SE_BAND_3500,
    SE_BAND_DAMPS,
    SE_BAND_COUNT
} SeBandId;

typedef struct SeBandInfo {
    const char *shortName; /* "4G" */
    const char *label;     /* "4G · 1800" */
    const char *role;      /* "дальность + интернет" */
    const char *note;      /* one-line trade-off */
    float freqMHz;
    float capMbps;
    float minRsrp;
    int costDelta;
    int voiceOnly;
    int needsUnlock; /* D-AMPS archive */
    float fanKm;
    float spectrumCenterMHz;
    float spectrumSpanMHz;
} SeBandInfo;

extern const SeBandInfo SE_BANDS[SE_BAND_COUNT];

typedef enum SeTransport {
    SE_TRANSPORT_AUTO = 0,
    SE_TRANSPORT_RRL,
    SE_TRANSPORT_FIBER,
    SE_TRANSPORT_BYPASS,
    SE_TRANSPORT_COUNT
} SeTransport;

extern const char *const SE_TRANSPORT_NAMES[SE_TRANSPORT_COUNT];
extern const char *const SE_TRANSPORT_NOTES[SE_TRANSPORT_COUNT];
extern const int SE_TRANSPORT_COST[SE_TRANSPORT_COUNT];

typedef struct SeStation {
    int active;
    int site;      /* index into world->sites */
    int band;      /* SeBandId */
    int power;     /* dBm: 43 / 46 / 49 */
    int height;    /* m: 30 / 40 */
    int azimuth;   /* bearing of sector 0, degrees */
    int tilt;      /* electrical downtilt, degrees: 2 / 5 / 8 */
    int transport; /* SeTransport */
    int battery;   /* percent, 0 when the cabinet is dead */
    int offline;   /* set by incidents (transport/power cuts) */
    float x, y;    /* resolved from world->sites */
} SeStation;

typedef struct SeRepeater {
    int active;
    float x, y;
    int band;  /* SeBandId: 1800 / 2600 / 3500 */
    int power; /* dBm: 26 / 32 / 38 */
} SeRepeater;

typedef struct SePointResult {
    float rsrp;
    float sinr;
    int station; /* serving station or -1 */
    int sector;
    int covered;
    int quality;
    float demand; /* Mbps offered at this point */
} SePointResult;

typedef struct SeEval {
    float coverage; /* weighted 0..1 */
    float quality;
    float offeredMbps;
    float capacityMbps;
    float avgRsrp;
    float avgSinr;
    int priorityOk;         /* school + FAP online */
    int schoolOnline;
    int fapOnline;
    float poiCoverage[SE_MAX_POIS];
    float poiQuality[SE_MAX_POIS];
    float load[SE_MAX_STATIONS];
    float share[SE_MAX_STATIONS]; /* share of served demand */
    int jammed[SE_MAX_STATIONS];
    int stationsUsed;
} SeEval;

typedef struct SeRfQuery {
    const SeWorld *world;
    const SeStation *stations;
    int stationCount;
    const SeRepeater *repeater;
    int weather;      /* 0 dry, 1 rain, 2 wet snow */
    float traffic;    /* 0.5 .. 2.0 evening load */
    int ignore_unlock; /* M3 diagnostics look at what is on air */
} SeRfQuery;

float se_rf_fspl(float distKm, float freqMHz);
float se_rf_fresnel_m(float distAB_m, float d1_m, float d2_m, float freqMHz);
float se_rf_diffraction_db(float obstruction_m, float d1_m, float d2_m, float freqMHz);
float se_rf_sector_gain(float horizOffDeg, float elevDeg, float tiltDeg);
float se_rf_path_loss(const SeWorld *w, float txX, float txY, float txH,
                      float rxX, float rxY, float rxH, float freqMHz,
                      int weather, float *losOut);

/* Full settlement evaluation (coverage, SINR, capacity, per-station load). */
void se_rf_evaluate(const SeRfQuery *q, SeEval *out, SePointResult *points, int maxPoints);

int se_rf_station_cost(const SeStation *st, const SeWorld *w);
float se_rf_capacity_mbps(const SeStation *st);
float se_rf_eirp_dbm(const SeStation *st);

#endif /* SE_RF_H */

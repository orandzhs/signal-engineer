/* SPDX-License-Identifier: AGPL-3.0-or-later
 * SPDX-FileCopyrightText: Copyright (C) 2026 orandzhs
 */
#include "se_rf.h"

#include <string.h>

const SeBandInfo SE_BANDS[SE_BAND_COUNT] = {
    { "2G", "2G · 900", "дальний голос и SMS", "дальше всех, но узкая полоса", 900.0f, 18.0f, -107.0f, -3, 1, 0, 2.4f, 942.0f, 30.0f },
    { "4G", "4G · 1800", "дальность + интернет", "баланс: достаёт через лес и даёт ~190 Мбит/с", 1800.0f, 190.0f, -101.0f, 0, 0, 0, 1.9f, 1805.0f, 30.0f },
    { "3G", "3G · 2100", "голос и разгрузка", "5 МГц: умеренные данные, разгружает соседей", 2100.0f, 90.0f, -103.0f, 1, 0, 0, 1.7f, 2135.0f, 30.0f },
    { "4G B7", "4G · 2600", "ёмкость кварталов", "~300 Мбит/с у плотных дворов, короче плечо", 2600.0f, 300.0f, -103.0f, 2, 0, 0, 1.5f, 2648.0f, 30.0f },
    { "5G", "5G · 3500", "максимум ёмкости", "широкая полоса рядом с опорой, боится листвы", 3500.0f, 450.0f, -103.0f, 4, 0, 0, 1.25f, 3528.0f, 30.0f },
    { "TDMA", "800 · D-AMPS", "архив: голос и SMS", "ретро-формат 30 кГц, открывается после 3 смен", 800.0f, 2.0f, -109.0f, -2, 1, 1, 2.6f, 880.0f, 30.0f },
};

const char *const SE_TRANSPORT_NAMES[SE_TRANSPORT_COUNT] = {
    "авто",
    "РРЛ",
    "оптика",
    "обход",
};

const char *const SE_TRANSPORT_NOTES[SE_TRANSPORT_COUNT] = {
    "автовыбор: оптика, если рядом узел, иначе РРЛ",
    "радиомост до опорного узла: быстро, но нужен створ",
    "волокно до узла: запас по полосе и надёжность",
    "временный обход: работает, но без резерва",
};

const int SE_TRANSPORT_COST[SE_TRANSPORT_COUNT] = { 0, 3, 6, 1 };

float se_rf_fspl(float distKm, float freqMHz)
{
    if (distKm < 0.01f) distKm = 0.01f;
    return 32.44778f + 20.0f * log10f(freqMHz) + 20.0f * log10f(distKm);
}

float se_rf_fresnel_m(float distAB_m, float d1_m, float d2_m, float freqMHz)
{
    float lambda = 299792458.0f / (freqMHz * 1e6f);
    float d1 = se_maxf(1.0f, d1_m);
    float d2 = se_maxf(1.0f, d2_m);
    (void)distAB_m;
    return sqrtf(lambda * d1 * d2 / (d1 + d2));
}

float se_rf_diffraction_db(float obstruction_m, float d1_m, float d2_m, float freqMHz)
{
    float lambda = 299792458.0f / (freqMHz * 1e6f);
    float v, loss;
    if (obstruction_m <= 0.0f) return 0.0f;
    d1_m = se_maxf(1.0f, d1_m);
    d2_m = se_maxf(1.0f, d2_m);
    v = obstruction_m * sqrtf(2.0f * (d1_m + d2_m) / (lambda * d1_m * d2_m));
    if (v < -0.78f) return 0.0f;
    loss = 6.9f + 20.0f * log10f(sqrtf((v - 0.1f) * (v - 0.1f) + 1.0f) + v - 0.1f);
    return se_maxf(0.0f, loss);
}

float se_rf_sector_gain(float horizOffDeg, float elevDeg, float tiltDeg)
{
    float hGain, vGain, off = fabsf(horizOffDeg);
    const float hpbw = 32.5f; /* half of the 65 deg horizontal beam */

    /* 65 deg panel: -3 dB at the half-power edge, smooth roll-off, front-to-back
     * suppression behind the panel. */
    if (off <= hpbw) hGain = -3.0f * (off / hpbw) * (off / hpbw);
    else if (off <= 90.0f) hGain = -3.0f - 9.0f * (off - hpbw) / (90.0f - hpbw);
    else hGain = -12.0f - 0.26f * (off - 90.0f);
    if (hGain < -35.0f) hGain = -35.0f;

    /* Main beam is tilted down; a point below the horizon is off-axis. */
    vGain = -12.0f * ((tiltDeg + elevDeg) / 7.0f) * ((tiltDeg + elevDeg) / 7.0f);
    if (vGain < -20.0f) vGain = -20.0f;

    return 18.0f + hGain + vGain;
}

float se_rf_path_loss(const SeWorld *w, float txX, float txY, float txH,
                      float rxX, float rxY, float rxH, float freqMHz,
                      int weather, float *losOut)
{
    float dist, dkm, pl, n;
    float lambda = 299792458.0f / (freqMHz * 1e6f);
    const float step = 50.0f;
    int steps, i;
    float maxObstruction = 0.0f;
    int forestSamples = 0, samples = 0;
    float clutter = 0.0f;

    dist = se_dist2(txX, txY, rxX, rxY);
    dkm = se_maxf(0.05f, dist / 1000.0f);
    n = 2.0f + 1.15f * se_clampf(dkm / 2.2f, 0.0f, 1.0f); /* 2.0 .. 3.15 */
    pl = 32.44778f + 20.0f * log10f(freqMHz) + 10.0f * n * log10f(dkm);

    /* Terrain profile: knife-edge diffraction over the worst obstruction. */
    steps = (int)(dist / step);
    if (steps < 2) steps = 2;
    for (i = 1; i < steps; ++i) {
        float t = (float)i / (float)steps;
        float px = txX + (rxX - txX) * t;
        float py = txY + (rxY - txY) * t;
        float terrain = se_world_height(w, px, py) + (se_world_urban(w, px, py) ? 12.0f : 0.0f);
        float losH = (txY + 0.0f); /* silence unused warnings on some compilers */
        float d1 = dist * t;
        float d2 = dist * (1.0f - t);
        float fres = se_rf_fresnel_m(dist, d1, d2, freqMHz);
        float los, obstruction;
        (void)losH;
        los = txH + (rxH - txH) * t; /* heights above sea level along the ray */
        /* Earth curvature bulge (k = 4/3). */
        los -= (d1 * d2) / (2.0f * 6371000.0f * (4.0f / 3.0f));
        obstruction = terrain - los;
        if (obstruction > maxObstruction) maxObstruction = obstruction;
        if (fabsf(obstruction) < fres * 0.6f) {
            /* near the Fresnel tube: still partly clear */
        }
        if (se_world_forest(w, px, py)) forestSamples++;
        samples++;
    }
    if (maxObstruction > -0.6f * se_rf_fresnel_m(dist, dist * 0.5f, dist * 0.5f, freqMHz)) {
        float d1 = dist * 0.5f, d2 = dist * 0.5f;
        pl += se_rf_diffraction_db(maxObstruction, d1, d2, freqMHz);
        if (losOut) *losOut = 0.0f;
    } else if (losOut) {
        *losOut = 1.0f;
    }

    /* Foliage: wet leaves cost more, and they cost more on high bands. */
    if (samples > 0 && forestSamples > 0) {
        float share = (float)forestSamples / (float)samples;
        float perM = 0.0016f * (freqMHz > 2400.0f ? 2.2f : (freqMHz > 1500.0f ? 1.4f : 0.9f));
        if (weather == 2) perM *= 1.8f;
        else if (weather == 1) perM *= 1.35f;
        pl += se_minf(16.0f, perM * dist * share);
    }

    /* Clutter: built-up blocks and indoor penetration. */
    if (se_world_urban(w, rxX, rxY)) clutter += 5.5f;
    if (se_world_building_at(w, rxX, rxY)) clutter += 13.0f;
    if (freqMHz > 3000.0f) clutter *= 1.25f;
    pl += clutter;

    if (weather == 1) pl += freqMHz > 3000.0f ? 3.2f : (freqMHz > 1500.0f ? 1.4f : 0.4f);
    if (weather == 2) pl += freqMHz > 3000.0f ? 6.0f : (freqMHz > 1500.0f ? 2.6f : 0.8f);

    (void)lambda;
    return pl;
}

static void resolve_station(const SeWorld *w, const SeStation *st, float *x, float *y, float *groundH)
{
    const SeSite *s;
    if (st->site < 0 || st->site >= w->siteCount) {
        *x = 0.0f;
        *y = 0.0f;
        *groundH = 0.0f;
        return;
    }
    s = &w->sites[st->site];
    *x = s->x;
    *y = s->y;
    *groundH = s->summit_m > 0.0f ? s->summit_m : se_world_height(w, s->x, s->y);
}

int se_rf_station_cost(const SeStation *st, const SeWorld *w)
{
    int cost = 0;
    if (st->site >= 0 && st->site < w->siteCount) cost = (int)(w->sites[st->site].cost + 0.5f);
    else cost = 30;
    cost += SE_BANDS[st->band].costDelta;
    cost += (st->power - 43) / 3; /* 43 -> 0, 46 -> 1, 49 -> 2 */
    cost += SE_TRANSPORT_COST[st->transport];
    return cost < 10 ? 10 : cost;
}

float se_rf_capacity_mbps(const SeStation *st)
{
    return SE_BANDS[st->band].capMbps;
}

float se_rf_eirp_dbm(const SeStation *st)
{
    /* 18 dBi antenna minus ~1 dB of feeder/jumper loss. */
    return (float)st->power + 17.0f;
}

void se_rf_evaluate(const SeRfQuery *q, SeEval *out, SePointResult *points, int maxPoints)
{
    const SeWorld *w = q->world;
    int i, s, k;
    float demandScale = q->traffic;
    float poiTotal[SE_MAX_POIS] = { 0 };
    float poiCov[SE_MAX_POIS] = { 0 };
    float poiQual[SE_MAX_POIS] = { 0 };
    float servedShare[SE_MAX_STATIONS] = { 0 };
    double rsrpSum = 0.0, sinrSum = 0.0, coveredWeight = 0.0;

    memset(out, 0, sizeof(*out));
    out->stationsUsed = q->stationCount;
    for (s = 0; s < q->stationCount && s < SE_MAX_STATIONS; ++s) {
        out->capacityMbps += q->stations[s].offline ? 0.0f : se_rf_capacity_mbps(&q->stations[s]);
    }

    for (i = 0; i < w->demandCount && i < maxPoints; ++i) {
        const SeDemand *d = &w->demand[i];
        float rxH = d->terrain_h + 1.7f;
        float bestRsrp = -200.0f;
        int bestSt = -1, bestSec = -1;
        float demand = d->weight * SE_BASE_DEMAND_MBPS * demandScale;
        float interference = se_db_to_lin(-108.0f); /* thermal noise, 20 MHz */

        poiTotal[d->poi] += d->weight;

        for (s = 0; s < q->stationCount && s < SE_MAX_STATIONS; ++s) {
            const SeStation *st = &q->stations[s];
            const SeBandInfo *band = &SE_BANDS[st->band];
            float sx, sy, groundH, txH, pl, los = 1.0f, eirp, bearing, elev;
            if (!st->active || st->offline) continue;
            resolve_station(w, st, &sx, &sy, &groundH);
            txH = groundH + (float)st->height;
            eirp = se_rf_eirp_dbm(st);
            bearing = se_world_bearing(sx, sy, d->x, d->y);
            elev = -se_rad2deg(atan2f(txH - rxH, se_maxf(30.0f, se_dist2(sx, sy, d->x, d->y))));
            pl = se_rf_path_loss(w, sx, sy, txH, d->x, d->y, rxH, band->freqMHz, q->weather, &los);
            for (k = 0; k < SE_MAX_SECTORS; ++k) {
                float az = (float)(st->azimuth + 120 * k);
                float gain = se_rf_sector_gain(se_angle_diff(bearing, az), elev, (float)st->tilt);
                float rsrp = eirp + gain - pl - SE_RSRP_OFFSET_DB;
                if (rsrp > bestRsrp) {
                    bestRsrp = rsrp;
                    bestSt = s;
                    bestSec = k;
                }
            }
        }

        /* Interference from every other sector that is on air. */
        for (s = 0; s < q->stationCount && s < SE_MAX_STATIONS; ++s) {
            const SeStation *st = &q->stations[s];
            float sx, sy, groundH, txH, pl, los = 1.0f, bearing, elev;
            if (!st->active || st->offline || s == bestSt) continue;
            resolve_station(w, st, &sx, &sy, &groundH);
            txH = groundH + (float)st->height;
            bearing = se_world_bearing(sx, sy, d->x, d->y);
            elev = -se_rad2deg(atan2f(txH - rxH, se_maxf(30.0f, se_dist2(sx, sy, d->x, d->y))));
            pl = se_rf_path_loss(w, sx, sy, txH, d->x, d->y, rxH,
                                 SE_BANDS[st->band].freqMHz, q->weather, &los);
            for (k = 0; k < SE_MAX_SECTORS; ++k) {
                float az = (float)(st->azimuth + 120 * k);
                float gain = se_rf_sector_gain(se_angle_diff(bearing, az), elev, (float)st->tilt);
                float rsrp = se_rf_eirp_dbm(st) + gain - pl - SE_RSRP_OFFSET_DB;
                /* Co-channel shares fully, other bands are filtered by ~9 dB. */
                float weight = (st->band == q->stations[bestSt < 0 ? 0 : bestSt].band) ? 1.0f : 0.35f;
                if (bestSt < 0) weight = 0.0f;
                interference += se_db_to_lin(rsrp) * weight;
            }
        }

        /* A grey repeater en amplifies noise and rings on the edge of its band. */
        if (q->repeater && q->repeater->active && bestSt >= 0) {
            int repBand = q->repeater->band;
            if (repBand == q->stations[bestSt].band) {
                float pl = se_rf_path_loss(w, q->repeater->x, q->repeater->y,
                                           se_world_height(w, q->repeater->x, q->repeater->y) + 8.0f,
                                           d->x, d->y, rxH, SE_BANDS[repBand].freqMHz,
                                           q->weather, NULL);
                float repRsrp = (float)q->repeater->power + 10.0f - pl - SE_RSRP_OFFSET_DB;
                /* Ringing/generation: raises the noise floor near the repeater. */
                interference += se_db_to_lin(repRsrp) * 0.9f;
                if (bestSec >= 0) {
                    float repBearing = se_world_bearing(q->repeater->x, q->repeater->y, d->x, d->y);
                    (void)repBearing;
                }
            }
        }

        if (points && i < maxPoints) {
            points[i].rsrp = bestRsrp;
            points[i].station = bestSt;
            points[i].sector = bestSec;
            points[i].demand = demand;
            points[i].covered = bestSt >= 0 &&
                                bestRsrp >= SE_BANDS[q->stations[bestSt].band].minRsrp;
            points[i].sinr = bestSt >= 0 ? bestRsrp - se_lin_to_db(interference) : -30.0f;
            points[i].quality = 0; /* filled after station loads are known */
        }

        if (bestSt >= 0 && bestRsrp > -200.0f) {
            servedShare[bestSt] += d->weight;
            if (points && points[i].covered) {
                poiCov[d->poi] += d->weight;
                if (points[i].sinr >= 3.0f) poiQual[d->poi] += d->weight;
            }
        }
        out->offeredMbps += demand;
        if (points && points[i].covered) {
            rsrpSum += bestRsrp * d->weight;
            sinrSum += points[i].sinr * d->weight;
            coveredWeight += d->weight;
        }
        (void)servedShare;
    }

    /* Loads: every subscriber attached to the cell consumes capacity, even the
     * ones at the cell edge who cannot hold a connection -- that is exactly why
     * one overloaded station shows full bars and zero quality. */
    for (i = 0; i < w->demandCount && i < maxPoints; ++i) {
        int st;
        if (!points) break;
        st = points[i].station;
        if (st < 0 || st >= SE_MAX_STATIONS) continue;
        out->load[st] += points[i].demand;
        if (points[i].covered) out->share[st] += w->demand[i].weight;
    }
    for (s = 0; s < q->stationCount && s < SE_MAX_STATIONS; ++s) {
        float cap = q->stations[s].offline ? 0.0f : se_rf_capacity_mbps(&q->stations[s]);
        out->load[s] = cap > 0.0f ? out->load[s] / cap : 0.0f;
    }

    /* Weighted coverage / quality, plus per-point quality with load. */
    for (i = 0; i < w->demandCount && i < maxPoints; ++i) {
        const SeDemand *d = &w->demand[i];
        int st;
        if (!points) break;
        st = points[i].station;
        if (points[i].covered) {
            out->coverage += d->weight;
            if (points[i].sinr >= 3.0f && st >= 0 && out->load[st] <= 1.0f) {
                points[i].quality = 1;
                out->quality += d->weight;
            }
        }
    }
    out->coverage = se_clampf(out->coverage, 0.0f, 1.0f);
    out->quality = se_clampf(out->quality, 0.0f, 1.0f);
    out->avgRsrp = coveredWeight > 0.0 ? (float)(rsrpSum / coveredWeight) : -200.0f;
    out->avgSinr = coveredWeight > 0.0 ? (float)(sinrSum / coveredWeight) : -30.0f;

    for (i = 0; i < w->poiCount; ++i) {
        out->poiCoverage[i] = poiTotal[i] > 0.0f ? poiCov[i] / poiTotal[i] : 0.0f;
        out->poiQuality[i] = poiTotal[i] > 0.0f ? poiQual[i] / poiTotal[i] : 0.0f;
        if (w->pois[i].priority) {
            if (out->poiCoverage[i] >= 0.75f) {
                if (w->pois[i].id[0] == 's') out->schoolOnline = 1;
                else out->fapOnline = 1;
            }
        }
    }
    out->priorityOk = out->schoolOnline && out->fapOnline;

    /* "Jammed" stations: more than a fifth of their coverage is SINR-limited. */
    for (s = 0; s < q->stationCount && s < SE_MAX_STATIONS; ++s) {
        int total = 0, jammed = 0;
        for (i = 0; i < w->demandCount && i < maxPoints; ++i) {
            if (!points || points[i].station != s || !points[i].covered) continue;
            total++;
            if (points[i].sinr < 3.0f) jammed++;
        }
        out->jammed[s] = total > 0 && jammed * 5 > total;
    }
}

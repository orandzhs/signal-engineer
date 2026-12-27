/* SPDX-License-Identifier: AGPL-3.0-or-later
 * SPDX-FileCopyrightText: Copyright (C) 2026 orandzhs
 */
#include "se_spectrum.h"

#include <stdio.h>
#include <string.h>

const int SE_SDR_CHIP_BANDS[SE_SDR_BANDS] = {
    SE_BAND_900, SE_BAND_1800, SE_BAND_2100, SE_BAND_2600, SE_BAND_3500, SE_BAND_DAMPS
};

static const char *const CHIP_LABELS[SE_SDR_BANDS] = {
    "900 · 2G", "1800 · 4G", "2100 · 3G", "2600 · 4G", "3500 · 5G", "800 · TDMA"
};

const char *se_spectrum_chip_label(int chipIndex)
{
    if (chipIndex < 0 || chipIndex >= SE_SDR_BANDS) return "";
    return CHIP_LABELS[chipIndex];
}

int se_spectrum_band_unlocked(int band, int dampsUnlocked)
{
    if (band == SE_BAND_DAMPS) return dampsUnlocked;
    return 1;
}

void se_spectrum_init(SeSpectrum *sp)
{
    memset(sp, 0, sizeof(*sp));
    sp->band = 1;
    sp->centerMHz = SE_BANDS[SE_BAND_1800].spectrumCenterMHz;
    sp->spanMHz = SE_BANDS[SE_BAND_1800].spectrumSpanMHz;
    sp->vfoMHz = 1803.0f;
    sp->noiseDbm = -108.0f;
    sp->carrierCount = 0;
    sp->selectedCarrier = -1;
    sp->listening = 0;
}

void se_spectrum_tune(SeSpectrum *sp, int band)
{
    int i;
    sp->band = band;
    sp->centerMHz = SE_BANDS[band].spectrumCenterMHz;
    sp->spanMHz = SE_BANDS[band].spectrumSpanMHz;
    sp->vfoMHz = sp->centerMHz;
    sp->wfRows = 0;
    sp->wfHead = 0;
    sp->wfTimer = 0.0f;
    sp->selectedCarrier = -1;
    for (i = 0; i < SE_WF_ROWS; ++i) {
        int b;
        for (b = 0; b < SE_SPEC_BINS; ++b) sp->waterfall[i][b] = 0.0f;
    }
}

static void add_carrier(SeSpectrum *sp, const char *label, float freq, float level,
                        float bw, SeCarrierKind kind, int ours, int suspicious)
{
    SeCarrier *c;
    if (sp->carrierCount >= SE_MAX_CARRIERS) return;
    c = &sp->carriers[sp->carrierCount++];
    snprintf(c->label, sizeof(c->label), "%s", label);
    c->freqMHz = freq;
    c->levelDbm = level;
    c->bwMHz = bw;
    c->kind = kind;
    c->ours = ours;
    c->suspicious = suspicious;
}

static void build_carriers(SeSpectrum *sp, const SeAir *air)
{
    int i;
    float ourFreq = 0.0f;
    int haveOurs = 0;

    sp->carrierCount = 0;
    if (air && air->stations) {
        for (i = 0; i < air->stationCount; ++i) {
            const SeStation *st = &air->stations[i];
            if (!st->active || st->offline) continue;
            if (SE_BANDS[st->band].spectrumCenterMHz != sp->centerMHz) continue;
            ourFreq = SE_BANDS[st->band].spectrumCenterMHz - 2.0f;
            haveOurs = 1;
        }
    }

    switch (sp->band) {
    case SE_BAND_900:
        add_carrier(sp, "BCCH 942,2", 942.2f, -82.0f, 0.2f, SE_CARRIER_GSM, 0, 0);
        add_carrier(sp, "TCH 944,0", 944.0f, -86.0f, 0.2f, SE_CARRIER_GSM, 0, 0);
        add_carrier(sp, "TCH 946,6", 946.6f, -88.0f, 0.2f, SE_CARRIER_GSM, 0, 0);
        add_carrier(sp, "вышка 950,4", 950.4f, -93.0f, 0.2f, SE_CARRIER_GSM, 0, 0);
        break;
    case SE_BAND_1800:
        add_carrier(sp, "маяк 1791,5", 1791.5f, air && air->beaconVisible ? -88.0f : -97.0f,
                    0.4f, SE_CARRIER_TONE, 0, 0);
        add_carrier(sp, "сосед 1816,0", 1816.0f, -86.0f, 20.0f, SE_CARRIER_OFDM, 0, 0);
        if (air && air->repeater && air->repeater->active && air->repeater->band == SE_BAND_1800) {
            /* Received level of a rogue box a few hundred metres away, not its EIRP. */
            add_carrier(sp, "репитер 1809,4", 1809.4f,
                        (float)air->repeater->power - 114.0f, 1.4f, SE_CARRIER_REPEATER, 0, 1);
        }
        break;
    case SE_BAND_2100:
        add_carrier(sp, "UMTS 2126,5", 2126.5f, -85.0f, 5.0f, SE_CARRIER_WCDMA, 0, 0);
        add_carrier(sp, "LTE B1 2135", 2135.0f, -88.0f, 5.0f, SE_CARRIER_OFDM, 0, 0);
        add_carrier(sp, "UMTS 2145", 2145.0f, -90.0f, 5.0f, SE_CARRIER_WCDMA, 0, 0);
        break;
    case SE_BAND_2600:
        add_carrier(sp, "B7 2625", 2625.0f, -86.0f, 20.0f, SE_CARRIER_OFDM, 0, 0);
        add_carrier(sp, "B7 2638", 2638.0f, -89.0f, 20.0f, SE_CARRIER_OFDM, 0, 0);
        add_carrier(sp, "B7 2657", 2657.0f, -91.0f, 20.0f, SE_CARRIER_OFDM, 0, 0);
        if (air && air->repeater && air->repeater->active && air->repeater->band == SE_BAND_2600) {
            add_carrier(sp, "репитер 2649,0", 2649.0f,
                        (float)air->repeater->power - 110.0f, 1.4f, SE_CARRIER_REPEATER, 0, 1);
        }
        break;
    case SE_BAND_3500:
        add_carrier(sp, "SSB 3505", 3505.0f, -92.0f, 0.4f, SE_CARRIER_TONE, 0, 0);
        add_carrier(sp, "n78 3520", 3520.0f, -84.0f, 23.0f, SE_CARRIER_OFDM, 0, 0);
        add_carrier(sp, "n78 3536", 3536.0f, -90.0f, 20.0f, SE_CARRIER_OFDM, 0, 0);
        break;
    case SE_BAND_DAMPS:
        add_carrier(sp, "контроль 879,2", 879.2f, -88.0f, 0.03f, SE_CARRIER_DAMPS, 0, 0);
        add_carrier(sp, "880,3", 880.3f, -91.0f, 0.03f, SE_CARRIER_DAMPS, 0, 0);
        add_carrier(sp, "слот 881,1", 881.1f, -93.0f, 0.03f, SE_CARRIER_DAMPS, 0, 0);
        add_carrier(sp, "речь 884,7", 884.7f, -95.0f, 0.03f, SE_CARRIER_DAMPS, 0, 0);
        break;
    default:
        break;
    }

    if (haveOurs) {
        float lvl = -78.0f;
        if (air && air->stations) {
            for (i = 0; i < air->stationCount; ++i) {
                const SeStation *st = &air->stations[i];
                if (!st->active || st->offline) continue;
                if (SE_BANDS[st->band].spectrumCenterMHz != sp->centerMHz) continue;
                lvl = -60.0f - (49 - st->power) * 2.0f;
            }
        }
        add_carrier(sp, "наша БС", ourFreq, lvl, 18.0f, SE_CARRIER_OFDM, 1, 0);
    }
}

static float carrier_shape(float binFreq, float freq, float bw)
{
    float half = bw * 0.5f + 0.05f;
    float d = fabsf(binFreq - freq);
    if (d <= half) return 1.0f;
    if (d > half + bw * 0.8f + 0.6f) return 0.0f;
    return expf(-(d - half) * 6.0f / (bw + 0.8f));
}

static void build_bins(SeSpectrum *sp, const SeAir *air)
{
    int i, b;
    float binMHz = sp->spanMHz / (float)SE_SPEC_BINS;
    float noiseBase = -109.0f;
    uint32_t seed = air ? air->seed : 1u;

    sp->noiseDbm = noiseBase;
    for (b = 0; b < SE_SPEC_BINS; ++b) {
        float f = sp->centerMHz - sp->spanMHz * 0.5f + ((float)b + 0.5f) * binMHz;
        double linear = 0.0;
        float ripple = 2.6f * (se_fbm2((float)b * 0.35f, sp->time * 0.6f, seed, 3) - 0.5f);
        float level = noiseBase + ripple;
        for (i = 0; i < sp->carrierCount; ++i) {
            const SeCarrier *c = &sp->carriers[i];
            float shape = carrier_shape(f, c->freqMHz, c->bwMHz);
            if (shape <= 0.0f) continue;
            linear += se_db_to_lin(c->levelDbm + 20.0f * log10f(shape));
        }
        level = se_lin_to_db(se_db_to_lin(level) + linear);

        /* GSM/D-AMPS combs: narrow channels every 200 / 30 kHz. */
        if (sp->band == SE_BAND_900 || sp->band == SE_BAND_DAMPS) {
            float spacing = sp->band == SE_BAND_900 ? 0.2f : 0.03f;
            float m = fmodf(f, spacing);
            float d = se_minf(m, spacing - m);
            if (d < binMHz * 0.7f) level += 2.5f;
        }
        sp->bins[b] = level;
    }
}

void se_spectrum_update(SeSpectrum *sp, const SeAir *air, float dt)
{
    int b, i;
    float binMHz = sp->spanMHz / (float)SE_SPEC_BINS;

    sp->time += dt;
    build_carriers(sp, air);
    build_bins(sp, air);

    /* Waterfall: exactly 4 seconds of history, fully pre-filled. */
    sp->wfTimer += dt;
    {
        float rowInterval = 4.0f / (float)SE_WF_ROWS;
        int rows = 0;
        while (sp->wfTimer >= rowInterval) {
            sp->wfTimer -= rowInterval;
            if (rows++ > 4) {
                sp->wfTimer = 0.0f;
                break;
            }
            sp->wfHead = (sp->wfHead + 1) % SE_WF_ROWS;
            if (sp->wfRows < SE_WF_ROWS) sp->wfRows++;
            for (b = 0; b < SE_SPEC_BINS; ++b) {
                float v = (sp->bins[b] - (sp->noiseDbm + 2.2f)) / 55.0f;
                if (rows == 1) sp->waterfall[sp->wfHead][b] = se_clampf(v, 0.0f, 1.0f);
                else sp->waterfall[sp->wfHead][b] =
                    se_maxf(sp->waterfall[sp->wfHead][b], se_clampf(v, 0.0f, 1.0f));
            }
        }
    }
    if (sp->wfRows < SE_WF_ROWS) {
        /* Pre-fill on start / band change: no black band at the bottom. */
        for (i = sp->wfRows; i < SE_WF_ROWS; ++i) {
            for (b = 0; b < SE_SPEC_BINS; ++b) {
                float v = (sp->bins[b] - (sp->noiseDbm + 2.2f)) / 55.0f;
                sp->waterfall[i][b] = se_clampf(v, 0.0f, 1.0f);
            }
        }
        sp->wfRows = SE_WF_ROWS;
    }

    /* VFO readout. */
    {
        float offset = (sp->vfoMHz - (sp->centerMHz - sp->spanMHz * 0.5f)) / binMHz;
        int idx = se_clampi((int)offset, 0, SE_SPEC_BINS - 1);
        sp->levelDbm = sp->bins[idx];
        sp->snrDb = se_clampf(sp->levelDbm - sp->noiseDbm, -10.0f, 45.0f);
    }
}

void se_spectrum_peak(SeSpectrum *sp, const SeAir *air)
{
    int i, best = 0;
    float bestVal = -1e9f;
    (void)air;
    /* Suspicious repeater first, then the loudest carrier in the window. */
    for (i = 0; i < sp->carrierCount; ++i) {
        if (sp->carriers[i].suspicious) {
            sp->vfoMHz = sp->carriers[i].freqMHz;
            sp->selectedCarrier = i;
            return;
        }
    }
    for (i = 0; i < SE_SPEC_BINS; ++i) {
        if (sp->bins[i] > bestVal) {
            bestVal = sp->bins[i];
            best = i;
        }
    }
    sp->vfoMHz = sp->centerMHz - sp->spanMHz * 0.5f +
                 ((float)best + 0.5f) * sp->spanMHz / (float)SE_SPEC_BINS;
    sp->selectedCarrier = -1;
}

SeTimbre se_spectrum_timbre(const SeSpectrum *sp, const SeAir *air)
{
    int i;
    float bestDist = 1e9f;
    const SeCarrier *nearest = NULL;
    float half = sp->spanMHz * 0.5f;

    if (!sp->listening) return SE_TIMBRE_MUTE;
    for (i = 0; i < sp->carrierCount; ++i) {
        float d = fabsf(sp->vfoMHz - sp->carriers[i].freqMHz);
        if (d < bestDist) {
            bestDist = d;
            nearest = &sp->carriers[i];
        }
    }
    if (!nearest || bestDist > se_maxf(0.6f, nearest->bwMHz * 0.6f)) return SE_TIMBRE_NOISE;
    (void)half;
    (void)air;
    switch (nearest->kind) {
    case SE_CARRIER_OFDM:
        return SE_BANDS[sp->band].freqMHz > 3000.0f ? SE_TIMBRE_5G : SE_TIMBRE_OFDM;
    case SE_CARRIER_WCDMA: return SE_TIMBRE_WCDMA;
    case SE_CARRIER_GSM: return SE_TIMBRE_GSM;
    case SE_CARRIER_TONE: return SE_TIMBRE_BEACON;
    case SE_CARRIER_REPEATER: return SE_TIMBRE_REPEATER;
    case SE_CARRIER_DAMPS: return SE_TIMBRE_DAMPS;
    default: return SE_TIMBRE_NOISE;
    }
}

const char *se_timbre_name(SeTimbre timbre)
{
    switch (timbre) {
    case SE_TIMBRE_OFDM: return "4G OFDM · ровный шелест";
    case SE_TIMBRE_5G: return "5G NR OFDM · шире полоса";
    case SE_TIMBRE_WCDMA: return "3G WCDMA · 5 МГц";
    case SE_TIMBRE_GSM: return "GSM TDMA · пачки ~217 Гц";
    case SE_TIMBRE_DAMPS: return "D-AMPS TDMA · кадры 50 Гц";
    case SE_TIMBRE_BEACON: return "тон маяка / SSB";
    case SE_TIMBRE_REPEATER: return "репитер: шум + дрожащий звон";
    case SE_TIMBRE_NOISE: return "шум между несущими";
    default: return "прослушка выключена";
    }
}

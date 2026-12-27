/* SPDX-License-Identifier: AGPL-3.0-or-later
 * SPDX-FileCopyrightText: Copyright (C) 2026 orandzhs
 * Teaching SDR model: spectrum bins, 4 s waterfall history, carriers in band.
 * This is an honest simulation driven by the stations you placed -- not a
 * recording of a real operator's air.
 */
#ifndef SE_SPECTRUM_H
#define SE_SPECTRUM_H

#include "se_rf.h"

#define SE_SPEC_BINS 256
#define SE_WF_ROWS 160
#define SE_MAX_CARRIERS 10
#define SE_SDR_BANDS 6

typedef enum SeCarrierKind {
    SE_CARRIER_NOISE = 0,
    SE_CARRIER_OFDM,
    SE_CARRIER_WCDMA,
    SE_CARRIER_GSM,
    SE_CARRIER_TONE,
    SE_CARRIER_REPEATER,
    SE_CARRIER_DAMPS
} SeCarrierKind;

typedef enum SeTimbre {
    SE_TIMBRE_MUTE = 0,
    SE_TIMBRE_OFDM,
    SE_TIMBRE_5G,
    SE_TIMBRE_WCDMA,
    SE_TIMBRE_GSM,
    SE_TIMBRE_DAMPS,
    SE_TIMBRE_BEACON,
    SE_TIMBRE_REPEATER,
    SE_TIMBRE_NOISE
} SeTimbre;

typedef struct SeCarrier {
    char label[48];
    float freqMHz;
    float levelDbm;
    float bwMHz;
    SeCarrierKind kind;
    int ours;
    int suspicious;
} SeCarrier;

/* What is on air right now; filled by the game state before each update. */
typedef struct SeAir {
    const SeStation *stations;
    int stationCount;
    const SeRepeater *repeater;
    int dampsUnlocked;
    int beaconVisible; /* shift 1: RRH beacon at 1791.5 MHz */
    int rogueCase;     /* 1 when the M3 repeater case is active */
    uint32_t seed;
} SeAir;

typedef struct SeSpectrum {
    int band;            /* index into SE_SDR_BANDS */
    float centerMHz;
    float spanMHz;
    float vfoMHz;
    float bins[SE_SPEC_BINS];
    float noiseDbm;
    float waterfall[SE_WF_ROWS][SE_SPEC_BINS]; /* normalized 0..1 brightness */
    int wfHead;
    float wfTimer;
    int wfRows;
    float time;
    SeCarrier carriers[SE_MAX_CARRIERS];
    int carrierCount;
    int selectedCarrier;
    int listening;
    float levelDbm;
    float snrDb;
    int lockHint; /* band chip clicked while locked */
} SeSpectrum;

/* Band ids used by the chips row (matches SeBandId values). */
extern const int SE_SDR_CHIP_BANDS[SE_SDR_BANDS];

void se_spectrum_init(SeSpectrum *sp);
int se_spectrum_band_unlocked(int band, int dampsUnlocked);
const char *se_spectrum_chip_label(int chipIndex);
void se_spectrum_tune(SeSpectrum *sp, int band);
void se_spectrum_update(SeSpectrum *sp, const SeAir *air, float dt);
void se_spectrum_peak(SeSpectrum *sp, const SeAir *air);
SeTimbre se_spectrum_timbre(const SeSpectrum *sp, const SeAir *air);
const char *se_timbre_name(SeTimbre timbre);

#endif /* SE_SPECTRUM_H */

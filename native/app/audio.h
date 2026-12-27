/* SPDX-License-Identifier: AGPL-3.0-or-later
 * SPDX-FileCopyrightText: Copyright (C) 2026 orandzhs
 * Tiny synthesised SDR audio: timbres for OFDM / WCDMA / GSM / D-AMPS / beacon /
 * rogue repeater. Muted by default; no samples are shipped with the game.
 */
#ifndef SE_AUDIO_H
#define SE_AUDIO_H

#include <SDL3/SDL.h>

#include "../core/se_spectrum.h"

typedef struct SeAudio {
    SDL_AudioStream *stream;
    int ready;
    int sounds;      /* panel clicks */
    int listening;   /* VFO audio */
    int timbre;      /* SeTimbre */
    int paused;
    float gain;
    float phase1, phase2, phase3;
    float noiseLp;
    float clickEnv;
    uint32_t rng;
    int clickPending;
    float level;
} SeAudio;

int se_audio_init(SeAudio *a);
void se_audio_shutdown(SeAudio *a);
void se_audio_click(SeAudio *a);
void se_audio_pump(SeAudio *a, float dt);

#endif /* SE_AUDIO_H */

/* SPDX-License-Identifier: AGPL-3.0-or-later
 * SPDX-FileCopyrightText: Copyright (C) 2026 orandzhs
 */
#include "audio.h"

#include <math.h>
#include <string.h>

#include "../core/se_math.h"

#define SE_AUDIO_RATE 48000
#define SE_AUDIO_BLOCK 2048

int se_audio_init(SeAudio *a)
{
    SDL_AudioSpec spec;
    memset(a, 0, sizeof(*a));
    a->rng = 0x1234567u;
    a->gain = 0.0f;
    if (!SDL_InitSubSystem(SDL_INIT_AUDIO)) {
        return 0;
    }
    spec.format = SDL_AUDIO_F32;
    spec.channels = 2;
    spec.freq = SE_AUDIO_RATE;
    a->stream = SDL_OpenAudioDeviceStream(SDL_AUDIO_DEVICE_DEFAULT_PLAYBACK, &spec, NULL, NULL);
    if (!a->stream) return 0;
    SDL_ResumeAudioStreamDevice(a->stream);
    a->ready = 1;
    return 1;
}

void se_audio_shutdown(SeAudio *a)
{
    if (a->stream) {
        SDL_DestroyAudioStream(a->stream);
        a->stream = NULL;
    }
    a->ready = 0;
}

void se_audio_click(SeAudio *a)
{
    if (a->sounds) a->clickPending = 1;
}

static float white(SeAudio *a)
{
    return se_rng_float(&a->rng) * 2.0f - 1.0f;
}

static void synth(SeAudio *a, float *dst, int frames, int timbre, float gain)
{
    int i;
    float outGain = a->listening ? gain : 0.0f;
    for (i = 0; i < frames; ++i) {
        float s = 0.0f;
        float n = white(a);
        float t;
        a->phase1 += 1.0f / (float)SE_AUDIO_RATE;
        if (a->phase1 > 1.0f) a->phase1 -= 1.0f;
        t = a->phase1;

        switch (timbre) {
        case SE_TIMBRE_OFDM:
            a->noiseLp = a->noiseLp * 0.92f + n * 0.08f;
            s = a->noiseLp * 2.6f + 0.06f * sinf(6.2831853f * 217.0f * t);
            break;
        case SE_TIMBRE_5G:
            a->noiseLp = a->noiseLp * 0.84f + n * 0.16f;
            s = a->noiseLp * 2.2f + 0.05f * sinf(6.2831853f * 1730.0f * t);
            break;
        case SE_TIMBRE_WCDMA:
            a->noiseLp = a->noiseLp * 0.97f + n * 0.03f;
            s = a->noiseLp * 3.4f + 0.08f * sinf(6.2831853f * 216.7f * t) * sinf(6.2831853f * 5.0f * t);
            break;
        case SE_TIMBRE_GSM: {
            float burst = fmodf(t * 217.0f, 1.0f);
            float gate = burst < 0.42f ? 1.0f : 0.06f;
            a->noiseLp = a->noiseLp * 0.9f + n * 0.1f;
            s = a->noiseLp * 1.9f * gate + 0.05f * sinf(6.2831853f * 1200.0f * t) * gate;
            break;
        }
        case SE_TIMBRE_DAMPS: {
            float burst = fmodf(t * 50.0f, 1.0f);
            float gate = burst < 0.35f ? 1.0f : 0.12f;
            s = 0.22f * sinf(6.2831853f * 800.0f * t) * gate + n * 0.05f * gate;
            break;
        }
        case SE_TIMBRE_BEACON:
            s = 0.18f * sinf(6.2831853f * 700.0f * t) + 0.07f * sinf(6.2831853f * 2100.0f * t);
            break;
        case SE_TIMBRE_REPEATER:
            a->noiseLp = a->noiseLp * 0.8f + n * 0.2f;
            s = a->noiseLp * 2.0f +
                0.12f * sinf(6.2831853f * 900.0f * t + 4.0f * sinf(6.2831853f * 7.0f * t)) *
                    (0.5f + 0.5f * sinf(6.2831853f * 3.0f * t));
            break;
        case SE_TIMBRE_NOISE:
        default:
            s = n * 0.10f;
            break;
        }
        s *= outGain;
        if (a->clickPending && a->clickEnv <= 0.0f) {
            a->clickEnv = 1.0f;
            a->clickPending = 0;
        }
        if (a->clickEnv > 0.0001f) {
            s += 0.10f * a->clickEnv * sinf(6.2831853f * 1500.0f * t);
            a->clickEnv *= 0.9985f;
        }
        if (s > 1.0f) s = 1.0f;
        if (s < -1.0f) s = -1.0f;
        dst[i * 2 + 0] = s;
        dst[i * 2 + 1] = s;
    }
    a->gain = outGain;
}

void se_audio_pump(SeAudio *a, float dt)
{
    float buffer[SE_AUDIO_BLOCK * 2];
    int frames;
    int timbre;
    if (!a->ready || !a->stream) return;
    {
        int queued = SDL_GetAudioStreamQueued(a->stream);
        if (queued > SE_AUDIO_RATE * 2 * (int)sizeof(float) / 2) return;
    }
    if (!a->listening && !a->sounds) return;
    if (a->paused) {
        timbre = SE_TIMBRE_MUTE;
    } else {
        timbre = a->timbre;
    }
    if (!a->listening && !a->clickPending && a->clickEnv < 0.001f) {
        /* nothing to play: keep the device fed with a trickle of silence */
    }
    frames = (int)(dt * (float)SE_AUDIO_RATE);
    if (frames < 1) frames = 1;
    while (frames > 0) {
        int chunk = frames > SE_AUDIO_BLOCK ? SE_AUDIO_BLOCK : frames;
        synth(a, buffer, chunk, timbre, 0.16f);
        SDL_PutAudioStreamData(a->stream, buffer, chunk * 2 * (int)sizeof(float));
        frames -= chunk;
    }
    a->level = a->gain;
}

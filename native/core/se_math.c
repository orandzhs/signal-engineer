/* SPDX-License-Identifier: AGPL-3.0-or-later
 * SPDX-FileCopyrightText: Copyright (C) 2026 orandzhs
 */
#include "se_math.h"

uint32_t se_rng_next(uint32_t *state)
{
    uint32_t x = *state;
    if (x == 0u) x = 0x9e3779b9u;
    x ^= x << 13;
    x ^= x >> 17;
    x ^= x << 5;
    *state = x;
    return x;
}

float se_rng_float(uint32_t *state)
{
    return (float)(se_rng_next(state) >> 8) / 16777216.0f;
}

int se_rng_range(uint32_t *state, int lo, int hi)
{
    if (hi <= lo) return lo;
    return lo + (int)(se_rng_next(state) % (uint32_t)(hi - lo));
}

static float se_hash2(int x, int y, uint32_t seed)
{
    uint32_t h = (uint32_t)x * 374761393u + (uint32_t)y * 668265263u + seed * 2246822519u;
    h = (h ^ (h >> 13)) * 1274126177u;
    h ^= h >> 16;
    return (float)(h & 0xffffffu) / 16777215.0f;
}

static float se_smooth(float t)
{
    return t * t * (3.0f - 2.0f * t);
}

float se_noise2(float x, float y, uint32_t seed)
{
    int x0 = (int)floorf(x);
    int y0 = (int)floorf(y);
    float fx = se_smooth(x - (float)x0);
    float fy = se_smooth(y - (float)y0);
    float a = se_hash2(x0, y0, seed);
    float b = se_hash2(x0 + 1, y0, seed);
    float c = se_hash2(x0, y0 + 1, seed);
    float d = se_hash2(x0 + 1, y0 + 1, seed);
    return se_lerpf(se_lerpf(a, b, fx), se_lerpf(c, d, fx), fy);
}

float se_fbm2(float x, float y, uint32_t seed, int octaves)
{
    float sum = 0.0f, amp = 0.5f, norm = 0.0f;
    int i;
    for (i = 0; i < octaves; ++i) {
        sum += se_noise2(x, y, seed + (uint32_t)i * 7919u) * amp;
        norm += amp;
        x *= 2.03f;
        y *= 1.97f;
        amp *= 0.5f;
    }
    return norm > 0.0f ? sum / norm : 0.0f;
}

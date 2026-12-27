/* SPDX-License-Identifier: AGPL-3.0-or-later
 * SPDX-FileCopyrightText: Copyright (C) 2026 orandzhs
 * Signal Engineer native port: small math helpers (no SDL, pure C99).
 */
#ifndef SE_MATH_H
#define SE_MATH_H

#include <math.h>
#include <stdint.h>

#ifndef M_PI
#define M_PI 3.14159265358979323846
#endif

#define SE_PI 3.14159265358979f
#define SE_DEG2RAD (SE_PI / 180.0f)
#define SE_RAD2DEG (180.0f / SE_PI)

typedef struct SeVec2 {
    float x, y;
} SeVec2;

typedef struct SeRect {
    float x, y, w, h;
} SeRect;

typedef struct SeColor {
    unsigned char r, g, b, a;
} SeColor;

static inline float se_clampf(float v, float lo, float hi)
{
    return v < lo ? lo : (v > hi ? hi : v);
}

static inline int se_clampi(int v, int lo, int hi)
{
    return v < lo ? lo : (v > hi ? hi : v);
}

static inline float se_lerpf(float a, float b, float t)
{
    return a + (b - a) * t;
}

static inline float se_minf(float a, float b) { return a < b ? a : b; }
static inline float se_maxf(float a, float b) { return a > b ? a : b; }

static inline float se_deg2rad(float d) { return d * SE_DEG2RAD; }
static inline float se_rad2deg(float r) { return r * SE_RAD2DEG; }

static inline float se_dist2(float ax, float ay, float bx, float by)
{
    float dx = ax - bx, dy = ay - by;
    return sqrtf(dx * dx + dy * dy);
}

/* Angular distance between two compass bearings, 0..180 degrees. */
static inline float se_angle_diff(float a, float b)
{
    float d = fmodf(a - b, 360.0f);
    if (d < 0.0f) d += 360.0f;
    return d > 180.0f ? 360.0f - d : d;
}

static inline int se_rect_contains(SeRect r, float x, float y)
{
    return x >= r.x && y >= r.y && x < r.x + r.w && y < r.y + r.h;
}

/* Deterministic xorshift32 RNG: the whole simulation is reproducible. */
uint32_t se_rng_next(uint32_t *state);
float se_rng_float(uint32_t *state);
int se_rng_range(uint32_t *state, int lo, int hi);

/* Smooth value noise in [0,1] and fractal brownian motion. */
float se_noise2(float x, float y, uint32_t seed);
float se_fbm2(float x, float y, uint32_t seed, int octaves);

/* Linear <-> decibel helpers used by the RF model. */
static inline float se_db_to_lin(float db) { return powf(10.0f, db * 0.1f); }
static inline float se_lin_to_db(float lin) { return 10.0f * log10f(lin > 1e-12f ? lin : 1e-12f); }

#endif /* SE_MATH_H */

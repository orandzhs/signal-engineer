/* SPDX-License-Identifier: AGPL-3.0-or-later
 * SPDX-FileCopyrightText: Copyright (C) 2026 orandzhs
 * Calm graphite palette of the web original: colour is only used as a muted
 * functional status (sage = ok, amber = warning/archive, terracotta = fault).
 */
#ifndef SE_THEME_H
#define SE_THEME_H

#include "../core/se_math.h"

static const SeColor C_BG0 = { 11, 14, 18, 255 };
static const SeColor C_BG1 = { 16, 21, 27, 255 };
static const SeColor C_BG2 = { 21, 27, 34, 255 };
static const SeColor C_BG3 = { 28, 35, 44, 255 };
static const SeColor C_HEAD = { 32, 40, 50, 255 };
static const SeColor C_LINE = { 44, 54, 66, 255 };
static const SeColor C_LINE_SOFT = { 31, 39, 49, 255 };
static const SeColor C_LINE_HI = { 74, 88, 104, 255 };
static const SeColor C_TXT = { 230, 235, 240, 255 };
static const SeColor C_BRIGHT = { 255, 255, 255, 255 };
static const SeColor C_DIM = { 170, 182, 194, 255 };
static const SeColor C_FAINT = { 127, 140, 154, 255 };
static const SeColor C_OK = { 85, 180, 147, 255 };
static const SeColor C_WARN = { 208, 169, 92, 255 };
static const SeColor C_ERR = { 217, 130, 95, 255 };
static const SeColor C_AMBER = { 200, 167, 106, 255 };
static const SeColor C_STEEL = { 159, 178, 196, 255 };
static const SeColor C_WATER = { 22, 34, 44, 255 };
static const SeColor C_FOREST = { 34, 46, 42, 255 };
static const SeColor C_BLACK = { 0, 0, 0, 255 };

static inline SeColor se_alpha(SeColor c, int a)
{
    c.a = (unsigned char)(a < 0 ? 0 : (a > 255 ? 255 : a));
    return c;
}

static inline SeColor se_mix(SeColor a, SeColor b, float t)
{
    SeColor c;
    c.r = (unsigned char)(a.r + (b.r - a.r) * t);
    c.g = (unsigned char)(a.g + (b.g - a.g) * t);
    c.b = (unsigned char)(a.b + (b.b - a.b) * t);
    c.a = (unsigned char)(a.a + (b.a - a.a) * t);
    return c;
}

#endif /* SE_THEME_H */

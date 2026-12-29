/* SPDX-License-Identifier: AGPL-3.0-or-later
 * SPDX-FileCopyrightText: Copyright (C) 2026 orandzhs
 * Gruvbox dark palette of the web original: warm #282828 surfaces, cream text
 * and the #fe8019 accent, with gruvbox green/yellow/red kept for status only.
 */
#ifndef SE_THEME_H
#define SE_THEME_H

#include "../core/se_math.h"

/* Surfaces, darkest to lightest. */
static const SeColor C_BG0 = { 29, 32, 33, 255 };     /* #1d2021 desk behind panels */
static const SeColor C_BG1 = { 40, 40, 40, 255 };     /* #282828 panel / menu bar */
static const SeColor C_BG2 = { 50, 48, 47, 255 };     /* #32302f raised card */
static const SeColor C_BG3 = { 60, 56, 54, 255 };     /* #3c3836 control fill */
static const SeColor C_HEAD = { 50, 48, 47, 255 };    /* #32302f panel header */
static const SeColor C_LINE = { 80, 73, 69, 255 };    /* #504945 */
static const SeColor C_LINE_SOFT = { 60, 56, 54, 255 }; /* #3c3836 */
static const SeColor C_LINE_HI = { 124, 111, 100, 255 }; /* #7c6f64 */

/* Text. */
static const SeColor C_TXT = { 235, 219, 178, 255 };  /* fg1 #ebdbb2 */
static const SeColor C_BRIGHT = { 251, 241, 199, 255 }; /* fg0 #fbf1c7 */
static const SeColor C_DIM = { 213, 196, 161, 255 };  /* fg2 #d5c4a1 */
static const SeColor C_FAINT = { 168, 153, 132, 255 }; /* fg4 #a89984 */

/* Accent: the orange of the web menu, pills and headings. It stays live so
 * the start screen can swap it for any other gruvbox bright, as the web does. */
#define SE_ACCENT_COUNT 8
extern SeColor C_ACCENT;    /* #fe8019 by default */
extern SeColor C_ACCENT_HI; /* brighter step of the same hue */

/* Status: gruvbox green / yellow / red, blue and aqua for info. */
static const SeColor C_OK = { 184, 187, 38, 255 };    /* #b8bb26 */
static const SeColor C_WARN = { 215, 153, 33, 255 };  /* #d79921 */
static const SeColor C_ERR = { 251, 73, 52, 255 };    /* #fb4934 */
static const SeColor C_AQUA = { 142, 192, 124, 255 }; /* #8ec07c */
static const SeColor C_BLUE = { 131, 165, 152, 255 }; /* #83a598 */
static const SeColor C_PURPLE = { 211, 134, 155, 255 }; /* #d3869b */
static const SeColor C_STEEL = { 131, 165, 152, 255 }; /* masts and metal: #83a598 */
static const SeColor C_WATER = { 45, 62, 74, 255 };
static const SeColor C_FOREST = { 66, 72, 46, 255 };
static const SeColor C_BLACK = { 22, 22, 22, 255 };   /* overlay shadow */
static const SeColor C_GOLD = { 250, 189, 47, 255 };  /* stars: #fabd2f, always */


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

/* Accent wash for selected chips and rows. */
SeColor se_theme_soft(void);
void se_theme_accent(int id);
int se_theme_accent_id(void);
SeColor se_theme_accent_color(int id);
const char *se_theme_accent_name(int id);

#endif /* SE_THEME_H */

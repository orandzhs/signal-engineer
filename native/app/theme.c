/* SPDX-License-Identifier: AGPL-3.0-or-later
 * SPDX-FileCopyrightText: Copyright (C) 2026 orandzhs
 * Live accent of the gruvbox palette, mirroring the web settings picker.
 */
#include "theme.h"

SeColor C_ACCENT = { 254, 128, 25, 255 };    /* #fe8019 */
SeColor C_ACCENT_HI = { 250, 189, 47, 255 }; /* #fabd2f */

typedef struct SeAccentEntry {
    const char *name;
    SeColor color;
} SeAccentEntry;

/* Same eight brights as ACCENTS in the web theme.js. */
static const SeAccentEntry SE_ACCENTS[SE_ACCENT_COUNT] = {
    { "НЕЙТРАЛЬНЫЙ", { 232, 237, 242, 255 } }, /* #e8edf2 */
    { "ЖЁЛТЫЙ", { 250, 189, 47, 255 } },       /* #fabd2f */
    { "ОРАНЖЕВЫЙ", { 254, 128, 25, 255 } },    /* #fe8019 */
    { "КРАСНЫЙ", { 251, 73, 52, 255 } },       /* #fb4934 */
    { "ЗЕЛЁНЫЙ", { 184, 187, 38, 255 } },      /* #b8bb26 */
    { "АКВА", { 142, 192, 124, 255 } },        /* #8ec07c */
    { "СИНИЙ", { 131, 165, 152, 255 } },       /* #83a598 */
    { "ФИОЛЕТОВЫЙ", { 211, 134, 155, 255 } },  /* #d3869b */
};

static int accent_id = 2; /* orange, the web default */

SeColor se_theme_accent_color(int id)
{
    if (id < 0 || id >= SE_ACCENT_COUNT) id = 2;
    return SE_ACCENTS[id].color;
}

const char *se_theme_accent_name(int id)
{
    if (id < 0 || id >= SE_ACCENT_COUNT) id = 2;
    return SE_ACCENTS[id].name;
}

int se_theme_accent_id(void) { return accent_id; }

void se_theme_accent(int id)
{
    SeColor c;
    if (id < 0 || id >= SE_ACCENT_COUNT) id = 2;
    accent_id = id;
    c = SE_ACCENTS[id].color;
    C_ACCENT = c;
    /* Hover / active step: the same hue pulled towards gruvbox cream. */
    C_ACCENT_HI = se_mix(c, (SeColor){ 251, 241, 199, 255 }, 0.42f);
}

SeColor se_theme_soft(void) { return se_mix(C_BG1, C_ACCENT, 0.34f); }

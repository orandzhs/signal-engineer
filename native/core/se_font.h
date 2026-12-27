/* SPDX-License-Identifier: AGPL-3.0-or-later
 * SPDX-FileCopyrightText: Copyright (C) 2026 orandzhs
 * Embedded 5x7 pixel font with Cyrillic (no SDL_ttf / freetype dependency).
 */
#ifndef SE_FONT_H
#define SE_FONT_H_INCLUDED

#include "se_font_data.h"

#define SE_FONT_W 5
#define SE_FONT_H 7
#define SE_FONT_TRACK 1
#define SE_FONT_ADVANCE (SE_FONT_W + SE_FONT_TRACK)

/* Decode one UTF-8 code point, advance *s past it. Returns 0 at end of string. */
unsigned int se_utf8_next(const char **s);

/* Glyph for a code point (falls back to '?'), never NULL. */
const SeGlyph *se_font_glyph(unsigned int cp);

/* Pixel width / line height for a string at an integer scale (1..4 useful). */
int se_text_width(const char *text, int scale);
int se_text_height(int scale);

/* Greedy word wrap. Writes at most max_lines NUL-terminated lines into out. */
typedef struct SeTextLine {
    const char *start;
    int len;
} SeTextLine;

int se_text_wrap(const char *text, int max_width_px, int scale,
                 SeTextLine *out, int max_lines);

#endif /* SE_FONT_H_INCLUDED */

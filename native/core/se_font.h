/* SPDX-License-Identifier: AGPL-3.0-or-later
 * SPDX-FileCopyrightText: Copyright (C) 2026 orandzhs
 * Antialiased proportional font with Cyrillic (no SDL_ttf / freetype at run time).
 */
#ifndef SE_FONT_H
#define SE_FONT_H

#include "se_font_data.h"

/* Decode one UTF-8 code point, advance *s past it. Returns 0 at end of string. */
unsigned int se_utf8_next(const char **s);

/* Face for a UI scale (1..6). Never NULL. */
const SeFontSize *se_font_face(int scale);

/* Glyph for a code point in one face (falls back to '?'), never NULL. */
const SeGlyph *se_font_glyph(const SeFontSize *face, unsigned int cp);

/* Pixel width / capital height for a string at a UI scale (1..6). */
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

/* SPDX-License-Identifier: AGPL-3.0-or-later
 * SPDX-FileCopyrightText: Copyright (C) 2026 orandzhs
 */
#include "se_font.h"

#include <string.h>

unsigned int se_utf8_next(const char **s)
{
    const unsigned char *p = (const unsigned char *)*s;
    unsigned int cp;
    if (*p == 0) return 0;
    if (p[0] < 0x80) {
        *s += 1;
        return p[0];
    }
    if ((p[0] & 0xe0) == 0xc0) {
        cp = ((unsigned int)(p[0] & 0x1f) << 6) | (unsigned int)(p[1] & 0x3f);
        *s += 2;
        return cp;
    }
    if ((p[0] & 0xf0) == 0xe0) {
        cp = ((unsigned int)(p[0] & 0x0f) << 12) | ((unsigned int)(p[1] & 0x3f) << 6) |
             (unsigned int)(p[2] & 0x3f);
        *s += 3;
        return cp;
    }
    if ((p[0] & 0xf8) == 0xf0) {
        cp = ((unsigned int)(p[0] & 0x07) << 18) | ((unsigned int)(p[1] & 0x3f) << 12) |
             ((unsigned int)(p[2] & 0x3f) << 6) | (unsigned int)(p[3] & 0x3f);
        *s += 4;
        return cp;
    }
    *s += 1; /* invalid byte: skip, keep text flowing */
    return '?';
}

const SeGlyph *se_font_glyph(unsigned int cp)
{
    int lo = 0, hi = se_font_glyph_count - 1;
    while (lo <= hi) {
        int mid = (lo + hi) / 2;
        unsigned int v = se_font_glyphs[mid].cp;
        if (v == cp) return &se_font_glyphs[mid];
        if (v < cp) lo = mid + 1;
        else hi = mid - 1;
    }
    if (cp != '?') return se_font_glyph('?');
    return &se_font_glyphs[0];
}

int se_text_width(const char *text, int scale)
{
    int n = 0;
    const char *s = text;
    if (scale < 1) scale = 1;
    while (*s) {
        unsigned int cp = se_utf8_next(&s);
        if (cp < 32) continue; /* control chars take no room */
        n++;
    }
    if (n == 0) return 0;
    return (n * SE_FONT_ADVANCE - SE_FONT_TRACK) * scale;
}

int se_text_height(int scale)
{
    if (scale < 1) scale = 1;
    return SE_FONT_H * scale;
}

int se_text_wrap(const char *text, int max_width_px, int scale,
                 SeTextLine *out, int max_lines)
{
    int used = 0;
    const char *line = text;

    if (scale < 1) scale = 1;
    if (max_lines <= 0) return 0;

    while (*line && used < max_lines) {
        const char *p = line;
        const char *last_break = NULL;
        int len = 0, width = 0;

        while (*p) {
            const char *next = p;
            unsigned int cp = se_utf8_next(&next);
            int adv = SE_FONT_ADVANCE * scale;
            if (cp == '\n') break; /* hard line break, not part of the line */
            if (cp == ' ' || cp == '\t') last_break = p;
            if (cp >= 32) {
                if (width + adv - SE_FONT_TRACK * scale > max_width_px && len > 0) break;
                width += adv;
                len += (int)(next - p);
            }
            p = next;
        }
        if (*p == '\n') {
            p++;
        } else if (*p && last_break && last_break > line) {
            /* Prefer a word boundary, but never emit an empty line. */
            len = (int)(last_break - line);
            p = last_break + 1;
        }
        out[used].start = line;
        out[used].len = len;
        used++;
        line = p;
        while (*line == ' ' || *line == '\t') line++;
    }
    return used;
}

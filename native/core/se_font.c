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

const SeFontSize *se_font_face(int scale)
{
    if (scale < 1) scale = 1;
    if (scale > SE_FONT_SCALES) scale = SE_FONT_SCALES;
    return &se_font_sizes[scale - 1];
}

const SeGlyph *se_font_glyph(const SeFontSize *face, unsigned int cp)
{
    int lo, hi;
    if (!face || face->count <= 0) return NULL;
    lo = 0;
    hi = face->count - 1;
    while (lo <= hi) {
        int mid = (lo + hi) / 2;
        unsigned int v = face->glyphs[mid].cp;
        if (v == cp) return &face->glyphs[mid];
        if (v < cp) lo = mid + 1;
        else hi = mid - 1;
    }
    if (cp == '?') return &face->glyphs[0];
    return se_font_glyph(face, '?');
}

/* Sum of advances: the last glyph keeps its right side bearing, as in a
 * normal text engine, so centring stays visually even. */
int se_text_width(const char *text, int scale)
{
    const SeFontSize *face = se_font_face(scale);
    const char *s = text;
    int w = 0;
    if (!text) return 0;
    while (*s) {
        unsigned int cp = se_utf8_next(&s);
        const SeGlyph *g;
        if (cp < 32) continue; /* control chars take no room */
        g = se_font_glyph(face, cp);
        if (g) w += g->adv;
    }
    return w;
}

int se_text_height(int scale)
{
    return se_font_face(scale)->cap;
}

int se_text_wrap(const char *text, int max_width_px, int scale,
                 SeTextLine *out, int max_lines)
{
    const SeFontSize *face = se_font_face(scale);
    int used = 0;
    const char *line = text;

    if (max_lines <= 0) return 0;

    while (*line && used < max_lines) {
        const char *p = line;
        const char *last_break = NULL;
        int len = 0, width = 0;

        while (*p) {
            const char *next = p;
            unsigned int cp = se_utf8_next(&next);
            const SeGlyph *g;
            int adv;
            if (cp == '\n') break; /* hard line break, not part of the line */
            if (cp == ' ' || cp == '\t') last_break = p;
            if (cp >= 32) {
                g = se_font_glyph(face, cp);
                adv = g ? g->adv : 0;
                if (width + adv > max_width_px && len > 0) break;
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

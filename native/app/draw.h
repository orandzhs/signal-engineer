/* SPDX-License-Identifier: AGPL-3.0-or-later
 * SPDX-FileCopyrightText: Copyright (C) 2026 orandzhs
 * Thin SDL3 drawing layer: shapes, pixel text, streaming textures, PNG shots.
 */
#ifndef SE_DRAW_H
#define SE_DRAW_H

#include <SDL3/SDL.h>

#include "../core/se_font.h"
#include "../core/se_math.h"
#include "theme.h"

typedef struct SeDraw {
    SDL_Renderer *r;
    SDL_Texture *fonts[SE_FONT_SCALES]; /* one antialiased atlas per UI scale */
    int fontW[SE_FONT_SCALES];
    int fontH[SE_FONT_SCALES];
    int atlas_cols;
    SDL_Texture *wf;
    int wfW, wfH;
    SDL_Texture *map;
    int mapW, mapH;
    int mapValid;
    float fontScale; /* UI scale 1.0 .. 1.3 */
} SeDraw;

int se_draw_init(SeDraw *d, SDL_Renderer *r);
void se_draw_shutdown(SeDraw *d);

void se_set(SeDraw *d, SeColor c);
void se_fill(SeDraw *d, SeRect r, SeColor c);
void se_vgrad(SeDraw *d, SeRect r, SeColor top, SeColor bottom); /* soft vertical wash */
void se_fill_round(SeDraw *d, SeRect r, SeColor c); /* small corner cut, instrument look */
void se_frame(SeDraw *d, SeRect r, SeColor c, float thickness);
void se_hline(SeDraw *d, float x0, float x1, float y, SeColor c);
void se_vline(SeDraw *d, float x, float y0, float y1, SeColor c);
void se_line(SeDraw *d, float x0, float y0, float x1, float y1, SeColor c, float thickness);
void se_dashed_rect(SeDraw *d, SeRect r, SeColor c, float dash, float gap);
void se_circle(SeDraw *d, float cx, float cy, float radius, SeColor c);
void se_circle_outline(SeDraw *d, float cx, float cy, float radius, SeColor c, float thickness);
void se_wedge(SeDraw *d, float cx, float cy, float radius, float a0_deg, float a1_deg, SeColor c);
void se_triangle(SeDraw *d, float x0, float y0, float x1, float y1, float x2, float y2, SeColor c);

int se_text(SeDraw *d, const char *text, float x, float y, int scale, SeColor c);
int se_text_centered(SeDraw *d, const char *text, float cx, float y, int scale, SeColor c);
int se_text_right(SeDraw *d, const char *text, float right, float y, int scale, SeColor c);
int se_text_muted(SeDraw *d, const char *text, float x, float y, int scale, SeColor c);
int se_text_box(SeDraw *d, const char *text, SeRect box, int scale, SeColor c, float scroll,
                float *contentHeight);
int se_text_height(int scale);
int se_line_height(int scale);

void se_clip(SeDraw *d, SeRect r);
void se_clip_off(SeDraw *d);
SeRect se_clip_get(SeDraw *d);

/* Streaming waterfall + cached terrain texture. */
void se_draw_waterfall(SeDraw *d, const float rows[][256], int rowCount, int head,
                       SeRect dst, int palette);
void se_draw_map(SeDraw *d, const void *world, int mapLayer, SeRect dst);

/* Save the current render target as a real PNG (stored-deflate, no zlib). */
int se_screenshot_png(SeDraw *d, int logicalW, int logicalH, const char *path, int downscale);

#endif /* SE_DRAW_H */

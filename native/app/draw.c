/* SPDX-License-Identifier: AGPL-3.0-or-later
 * SPDX-FileCopyrightText: Copyright (C) 2026 orandzhs
 */
#include "draw.h"

#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#include "../core/se_world.h"

static SDL_FRect fr(SeRect r)
{
    SDL_FRect o;
    o.x = r.x;
    o.y = r.y;
    o.w = r.w;
    o.h = r.h;
    return o;
}

static SeColor cur_color = { 255, 255, 255, 255 };

void se_set(SeDraw *d, SeColor c)
{
    cur_color = c;
    SDL_SetRenderDrawColor(d->r, c.r, c.g, c.b, c.a);
}

int se_draw_init(SeDraw *d, SDL_Renderer *r)
{
    int i, cols;
    unsigned char *pixels;
    int atlasW, atlasH, rows;
    uint32_t *atlas;

    memset(d, 0, sizeof(*d));
    d->r = r;
    SDL_SetRenderDrawBlendMode(r, SDL_BLENDMODE_BLEND);

    cols = 16;
    rows = (se_font_glyph_count + cols - 1) / cols;
    atlasW = cols * (SE_FONT_W + 1);
    atlasH = rows * (SE_FONT_H + 1);
    atlas = (uint32_t *)calloc((size_t)atlasW * (size_t)atlasH, sizeof(uint32_t));
    if (!atlas) return 0;
    for (i = 0; i < se_font_glyph_count; ++i) {
        int gx = (i % cols) * (SE_FONT_W + 1);
        int gy = (i / cols) * (SE_FONT_H + 1);
        int row, col;
        for (row = 0; row < SE_FONT_H; ++row) {
            unsigned char bits = se_font_glyphs[i].row[row];
            for (col = 0; col < SE_FONT_W; ++col) {
                if (bits & (1u << (SE_FONT_W - 1 - col))) {
                    atlas[(size_t)(gy + row) * atlasW + gx + col] = 0xffffffffu;
                }
            }
        }
    }
    d->glyphs = SDL_CreateTexture(r, SDL_PIXELFORMAT_ARGB8888, SDL_TEXTUREACCESS_STATIC, atlasW,
                                  atlasH);
    if (!d->glyphs) {
        free(atlas);
        return 0;
    }
    SDL_UpdateTexture(d->glyphs, NULL, atlas, atlasW * (int)sizeof(uint32_t));
    SDL_SetTextureBlendMode(d->glyphs, SDL_BLENDMODE_BLEND);
    SDL_SetTextureScaleMode(d->glyphs, SDL_SCALEMODE_NEAREST);
    free(atlas);
    d->atlas_cols = cols;
    d->fontScale = 1.0f;
    d->mapValid = 0;
    (void)pixels;
    return 1;
}

void se_draw_shutdown(SeDraw *d)
{
    if (d->glyphs) SDL_DestroyTexture(d->glyphs);
    if (d->wf) SDL_DestroyTexture(d->wf);
    if (d->map) SDL_DestroyTexture(d->map);
    memset(d, 0, sizeof(*d));
}

void se_fill(SeDraw *d, SeRect r, SeColor c)
{
    SDL_FRect o = fr(r);
    if (o.w <= 0.0f || o.h <= 0.0f) return;
    se_set(d, c);
    SDL_RenderFillRect(d->r, &o);
}

/* Vertical wash: the web original fades #282828 into the desk behind it. */
void se_vgrad(SeDraw *d, SeRect r, SeColor top, SeColor bottom)
{
    float y = r.y;
    float band = 3.0f;
    while (y < r.y + r.h) {
        float k = (y - r.y) / (r.h > 0.0f ? r.h : 1.0f);
        float h = se_minf(band, r.y + r.h - y);
        se_fill(d, (SeRect){ r.x, y, r.w, h }, se_mix(top, bottom, k));
        y += h;
    }
}

void se_fill_round(SeDraw *d, SeRect r, SeColor c)
{
    /* "Chamfered" instrument panels: three rects is enough and stays pixel-crisp. */
    se_fill(d, (SeRect){ r.x + 2, r.y, r.w - 4, r.h }, c);
    se_fill(d, (SeRect){ r.x, r.y + 2, r.w - 2, r.h - 4 }, c);
}

void se_frame(SeDraw *d, SeRect r, SeColor c, float thickness)
{
    if (thickness <= 1.0f) {
        SDL_FRect o = fr(r);
        se_set(d, c);
        SDL_RenderRect(d->r, &o);
        return;
    }
    se_fill(d, (SeRect){ r.x, r.y, r.w, thickness }, c);
    se_fill(d, (SeRect){ r.x, r.y + r.h - thickness, r.w, thickness }, c);
    se_fill(d, (SeRect){ r.x, r.y + thickness, thickness, r.h - 2 * thickness }, c);
    se_fill(d, (SeRect){ r.x + r.w - thickness, r.y + thickness, thickness, r.h - 2 * thickness }, c);
}

void se_hline(SeDraw *d, float x0, float x1, float y, SeColor c)
{
    se_fill(d, (SeRect){ x0, y, x1 - x0, 1.0f }, c);
}

void se_vline(SeDraw *d, float x, float y0, float y1, SeColor c)
{
    se_fill(d, (SeRect){ x, y0, 1.0f, y1 - y0 }, c);
}

void se_line(SeDraw *d, float x0, float y0, float x1, float y1, SeColor c, float thickness)
{
    float dx = x1 - x0, dy = y1 - y0;
    float len = sqrtf(dx * dx + dy * dy);
    float nx, ny;
    SDL_Vertex v[4];
    int idx[6] = { 0, 1, 2, 0, 2, 3 };
    SDL_FColor col;
    if (len < 0.01f) return;
    nx = -dy / len * thickness * 0.5f;
    ny = dx / len * thickness * 0.5f;
    col.r = c.r / 255.0f;
    col.g = c.g / 255.0f;
    col.b = c.b / 255.0f;
    col.a = c.a / 255.0f;
    v[0].position = (SDL_FPoint){ x0 + nx, y0 + ny };
    v[1].position = (SDL_FPoint){ x1 + nx, y1 + ny };
    v[2].position = (SDL_FPoint){ x1 - nx, y1 - ny };
    v[3].position = (SDL_FPoint){ x0 - nx, y0 - ny };
    for (int i = 0; i < 4; ++i) {
        v[i].color = col;
        v[i].tex_coord = (SDL_FPoint){ 0.0f, 0.0f };
    }
    SDL_RenderGeometry(d->r, NULL, v, 4, idx, 6);
}

void se_dashed_rect(SeDraw *d, SeRect r, SeColor c, float dash, float gap)
{
    float x, y;
    for (x = r.x; x < r.x + r.w; x += dash + gap) {
        float w = se_minf(dash, r.x + r.w - x);
        se_fill(d, (SeRect){ x, r.y, w, 1 }, c);
        se_fill(d, (SeRect){ x, r.y + r.h - 1, w, 1 }, c);
    }
    for (y = r.y; y < r.y + r.h; y += dash + gap) {
        float h = se_minf(dash, r.y + r.h - y);
        se_fill(d, (SeRect){ r.x, y, 1, h }, c);
        se_fill(d, (SeRect){ r.x + r.w - 1, y, 1, h }, c);
    }
}

static void fan(SeDraw *d, float cx, float cy, float radius, float a0, float a1, SeColor c)
{
    SDL_Vertex v[40];
    int idx[3 * 38];
    int n = 16, i;
    float stepA = (a1 - a0) / (float)n;
    SDL_FColor col;
    col.r = c.r / 255.0f;
    col.g = c.g / 255.0f;
    col.b = c.b / 255.0f;
    col.a = c.a / 255.0f;
    v[0].position = (SDL_FPoint){ cx, cy };
    v[0].color = col;
    v[0].tex_coord = (SDL_FPoint){ 0, 0 };
    for (i = 0; i <= n; ++i) {
        float a = a0 + stepA * (float)i;
        v[i + 1].position = (SDL_FPoint){ cx + cosf(a) * radius, cy + sinf(a) * radius };
        v[i + 1].color = col;
        v[i + 1].tex_coord = (SDL_FPoint){ 0, 0 };
        if (i < n) {
            idx[i * 3 + 0] = 0;
            idx[i * 3 + 1] = i + 1;
            idx[i * 3 + 2] = i + 2;
        }
    }
    SDL_RenderGeometry(d->r, NULL, v, n + 2, idx, n * 3);
}

void se_circle(SeDraw *d, float cx, float cy, float radius, SeColor c)
{
    fan(d, cx, cy, radius, 0.0f, 6.2831853f, c);
}

void se_circle_outline(SeDraw *d, float cx, float cy, float radius, SeColor c, float thickness)
{
    int i;
    int seg = radius > 24.0f ? 32 : 16;
    for (i = 0; i < seg; ++i) {
        float a0 = 6.2831853f * (float)i / (float)seg;
        float a1 = 6.2831853f * (float)(i + 1) / (float)seg;
        se_line(d, cx + cosf(a0) * radius, cy + sinf(a0) * radius,
                cx + cosf(a1) * radius, cy + sinf(a1) * radius, c, thickness);
    }
}

void se_wedge(SeDraw *d, float cx, float cy, float radius, float a0_deg, float a1_deg, SeColor c)
{
    fan(d, cx, cy, radius, se_deg2rad(a0_deg), se_deg2rad(a1_deg), c);
}

void se_triangle(SeDraw *d, float x0, float y0, float x1, float y1, float x2, float y2, SeColor c)
{
    SDL_Vertex v[3];
    int idx[3] = { 0, 1, 2 };
    SDL_FColor col;
    col.r = c.r / 255.0f;
    col.g = c.g / 255.0f;
    col.b = c.b / 255.0f;
    col.a = c.a / 255.0f;
    v[0].position = (SDL_FPoint){ x0, y0 };
    v[1].position = (SDL_FPoint){ x1, y1 };
    v[2].position = (SDL_FPoint){ x2, y2 };
    for (int i = 0; i < 3; ++i) {
        v[i].color = col;
        v[i].tex_coord = (SDL_FPoint){ 0, 0 };
    }
    SDL_RenderGeometry(d->r, NULL, v, 3, idx, 3);
}

int se_text(SeDraw *d, const char *text, float x, float y, int scale, SeColor c)
{
    const char *s = text;
    int glyphAdvance = (SE_FONT_W + 1);
    float pen = x;
    if (!d->glyphs || !text) return 0;
    if (scale < 1) scale = 1;
    SDL_SetTextureColorMod(d->glyphs, c.r, c.g, c.b);
    SDL_SetTextureAlphaMod(d->glyphs, c.a);
    while (*s) {
        unsigned int cp = se_utf8_next(&s);
        const SeGlyph *g;
        int index, col, row;
        SDL_FRect src, dst;
        if (cp == 0) break;
        if (cp < 32) continue; /* newlines / tabs are layout, not glyphs */
        g = se_font_glyph(cp);
        index = (int)(g - se_font_glyphs);
        col = index % d->atlas_cols;
        row = index / d->atlas_cols;
        src.x = (float)(col * glyphAdvance);
        src.y = (float)(row * (SE_FONT_H + 1));
        src.w = (float)SE_FONT_W;
        src.h = (float)SE_FONT_H;
        dst.x = floorf(pen);
        dst.y = floorf(y);
        dst.w = (float)(SE_FONT_W * scale);
        dst.h = (float)(SE_FONT_H * scale);
        SDL_RenderTexture(d->r, d->glyphs, &src, &dst);
        pen += (float)(glyphAdvance * scale);
    }
    return (int)(pen - x - (float)scale);
}

int se_text_centered(SeDraw *d, const char *text, float cx, float y, int scale, SeColor c)
{
    int w = se_text_width(text, scale);
    return se_text(d, text, floorf(cx - (float)w * 0.5f), y, scale, c);
}

int se_text_right(SeDraw *d, const char *text, float right, float y, int scale, SeColor c)
{
    int w = se_text_width(text, scale);
    return se_text(d, text, floorf(right - (float)w), y, scale, c);
}

/* SDL reports an empty rect for "clip disabled", so remember whether one was set. */
static int clip_save(SeDraw *d, SeRect *out)
{
    SDL_Rect s;
    if (!SDL_RenderClipEnabled(d->r)) return 0;
    if (!SDL_GetRenderClipRect(d->r, &s)) return 0;
    out->x = (float)s.x;
    out->y = (float)s.y;
    out->w = (float)s.w;
    out->h = (float)s.h;
    return 1;
}

int se_line_height(int scale)
{
    return (SE_FONT_H + 3) * (scale < 1 ? 1 : scale);
}

int se_text_box(SeDraw *d, const char *text, SeRect box, int scale, SeColor c, float scroll,
                float *contentHeight)
{
    SeTextLine lines[196];
    int maxLines, i, n;
    int lh, total, visible;
    SeRect prev;
    int hadClip = clip_save(d, &prev);

    maxLines = (int)(sizeof(lines) / sizeof(lines[0]));
    n = se_text_wrap(text, (int)box.w, scale, lines, maxLines);
    lh = se_line_height(scale);
    total = n * lh;
    if (contentHeight) *contentHeight = (float)total;

    se_clip(d, box);
    for (i = 0; i < n; ++i) {
        float y = box.y + (float)i * (float)lh - scroll;
        if (y + (float)lh < box.y || y > box.y + box.h) continue;
        char buf[256];
        int len = lines[i].len;
        if (len > (int)sizeof(buf) - 1) len = (int)sizeof(buf) - 1;
        memcpy(buf, lines[i].start, (size_t)len);
        buf[len] = 0;
        se_text(d, buf, box.x, y, scale, c);
    }
    if (hadClip) se_clip(d, prev);
    else se_clip_off(d);
    visible = 0;
    (void)visible;
    return total;
}

void se_clip(SeDraw *d, SeRect r)
{
    SDL_Rect s;
    s.x = (int)floorf(r.x);
    s.y = (int)floorf(r.y);
    s.w = (int)ceilf(r.w);
    s.h = (int)ceilf(r.h);
    if (s.w < 0) s.w = 0;
    if (s.h < 0) s.h = 0;
    SDL_SetRenderClipRect(d->r, &s);
}

void se_clip_off(SeDraw *d)
{
    SDL_SetRenderClipRect(d->r, NULL);
}

SeRect se_clip_get(SeDraw *d)
{
    SDL_Rect s;
    SeRect r;
    if (!SDL_RenderClipEnabled(d->r) || !SDL_GetRenderClipRect(d->r, &s)) {
        return (SeRect){ 0, 0, 1440, 900 };
    }
    r.x = (float)s.x;
    r.y = (float)s.y;
    r.w = (float)s.w;
    r.h = (float)s.h;
    return r;
}

/* ------------------------------------------------------------- waterfall */

/* Gruvbox ramps: the noise floor stays on the desk colour and every carrier
 * climbs through brown into the accent, never into magenta. */
typedef struct SeRampStop {
    float t;
    int r, g, b;
} SeRampStop;

static void ramp_pick(const SeRampStop *stops, int n, float v, int *r, int *g, int *b)
{
    int i;
    v = se_clampf(v, 0.0f, 1.0f);
    for (i = 0; i < n - 1; ++i) {
        if (v <= stops[i + 1].t) {
            float k = (v - stops[i].t) / (stops[i + 1].t - stops[i].t);
            *r = (int)(stops[i].r + (float)(stops[i + 1].r - stops[i].r) * k);
            *g = (int)(stops[i].g + (float)(stops[i + 1].g - stops[i].g) * k);
            *b = (int)(stops[i].b + (float)(stops[i + 1].b - stops[i].b) * k);
            return;
        }
    }
    *r = stops[n - 1].r;
    *g = stops[n - 1].g;
    *b = stops[n - 1].b;
}

static void palette_lookup(int palette, float v, int *r, int *g, int *b)
{
    /* Warm graphite: stays neutral under any of the eight accents, the way the
     * web field keeps its own palette. */
    static const SeRampStop gruvbox[] = {
        { 0.00f, 26, 27, 28 },   { 0.30f, 46, 43, 40 },   { 0.55f, 90, 80, 70 },
        { 0.74f, 150, 135, 118 }, { 0.90f, 205, 190, 168 }, { 1.00f, 251, 241, 199 },
    };
    static const SeRampStop phosphor[] = {
        { 0.00f, 26, 27, 28 },   { 0.30f, 44, 47, 38 },   { 0.54f, 88, 90, 30 },
        { 0.72f, 121, 116, 14 }, { 0.90f, 184, 187, 38 }, { 1.00f, 214, 219, 149 },
    };
    static const SeRampStop amber[] = {
        { 0.00f, 26, 27, 28 },   { 0.30f, 44, 42, 40 },   { 0.52f, 90, 74, 52 },
        { 0.70f, 152, 84, 24 },  { 0.88f, 215, 153, 33 }, { 1.00f, 250, 189, 47 },
    };
    float t = powf(v, 1.12f);
    if (palette == 1) ramp_pick(phosphor, 6, t, r, g, b);
    else if (palette == 2) ramp_pick(amber, 6, t, r, g, b);
    else ramp_pick(gruvbox, 6, t, r, g, b);
}

void se_draw_waterfall(SeDraw *d, const float rows[][256], int rowCount, int head, SeRect dst,
                       int palette)
{
    static uint32_t pixels[256 * 160];
    int x, y;
    if (!d->wf) {
        d->wf = SDL_CreateTexture(d->r, SDL_PIXELFORMAT_ARGB8888, SDL_TEXTUREACCESS_STREAMING, 256,
                                  160);
        if (!d->wf) return;
        SDL_SetTextureScaleMode(d->wf, SDL_SCALEMODE_LINEAR);
    }
    for (y = 0; y < 160; ++y) {
        int srcRow = (head - y % rowCount + rowCount * 2) % rowCount;
        for (x = 0; x < 256; ++x) {
            int r, g, b;
            /* Soft knee keeps the loudest carriers from turning into flat white,
             * and a little per-cell grain gives the field an instrument texture. */
            float v = rows[srcRow][x];
            float grain = (float)(((x * 37) & 31) - 15) * 0.0013f +
                          (float)(((srcRow * 101) & 7) - 3) * 0.0006f;
            v = 1.0f - expf(-v * 1.9f);
            palette_lookup(palette, v + grain, &r, &g, &b);
            pixels[y * 256 + x] = 0xff000000u | ((uint32_t)r << 16) | ((uint32_t)g << 8) |
                                  (uint32_t)b;
        }
    }
    SDL_UpdateTexture(d->wf, NULL, pixels, 256 * (int)sizeof(uint32_t));
    SDL_RenderTexture(d->r, d->wf, NULL, &(SDL_FRect){ dst.x, dst.y, dst.w, dst.h });
}

/* ------------------------------------------------------------------ map */

static uint32_t map_pixels[720 * 540];

static void map_plot(int x, int y, SeColor c)
{
    if (x < 0 || y < 0 || x >= 720 || y >= 540) return;
    map_pixels[y * 720 + x] = 0xff000000u | ((uint32_t)c.r << 16) | ((uint32_t)c.g << 8) |
                              (uint32_t)c.b;
}

static void map_line(float x0, float y0, float x1, float y1, SeColor c, int thickness)
{
    float dx = x1 - x0, dy = y1 - y0;
    int steps = (int)(se_maxf(fabsf(dx), fabsf(dy)) * 1.6f) + 1;
    int i, ox, oy;
    for (i = 0; i <= steps; ++i) {
        float t = (float)i / (float)steps;
        int px = (int)(x0 + dx * t);
        int py = (int)(y0 + dy * t);
        for (oy = -thickness; oy <= thickness; ++oy)
            for (ox = -thickness; ox <= thickness; ++ox) {
                if (ox * ox + oy * oy <= thickness * thickness + 1) map_plot(px + ox, py + oy, c);
            }
    }
}

static SeColor terrain_color(const SeWorld *w, int gx, int gy, float *shade)
{
    const SeCell *c = &w->grid[gy][gx];
    SeColor col;
    float t;
    if (c->water) return C_WATER;
    t = se_clampf((c->h - 4.0f) / 230.0f, 0.0f, 1.0f);
    /* Warm gruvbox relief: low ground is desk-dark, ridges go to line-hi brown. */
    col = se_mix((SeColor){ 38, 37, 35, 255 }, (SeColor){ 106, 94, 80, 255 }, t);
    if (c->forest) col = se_mix(col, C_FOREST, 0.55f);
    if (c->urban) col = se_mix(col, (SeColor){ 92, 78, 66, 255 }, 0.55f);

    /* Cheap hillshade: light from the north-west. */
    {
        float hL = w->grid[gy][gx > 0 ? gx - 1 : gx].h;
        float hU = w->grid[gy > 0 ? gy - 1 : gy][gx].h;
        float dx = c->h - hL;
        float dy = c->h - hU;
        *shade = se_clampf(1.0f + (dx + dy) * 0.035f, 0.6f, 1.22f);
    }
    return col;
}

void se_draw_map(SeDraw *d, const void *worldPtr, int mapLayer, SeRect dst)
{
    const SeWorld *w = (const SeWorld *)worldPtr;
    int gx, gy;
    (void)mapLayer;
    if (!w) return;

    if (!d->map) {
        d->map = SDL_CreateTexture(d->r, SDL_PIXELFORMAT_ARGB8888, SDL_TEXTUREACCESS_STREAMING, 720,
                                   540);
        if (!d->map) return;
        SDL_SetTextureScaleMode(d->map, SDL_SCALEMODE_LINEAR);
        d->mapValid = 0;
    }
    if (!d->mapValid) {
        int cell = 12;
        for (gy = 0; gy < SE_GRID_H; ++gy) {
            for (gx = 0; gx < SE_GRID_W; ++gx) {
                float shade = 1.0f;
                SeColor base = terrain_color(w, gx, gy, &shade);
                SeColor col;
                int px, py;
                col.r = (unsigned char)se_clampf((float)base.r * shade, 0.0f, 255.0f);
                col.g = (unsigned char)se_clampf((float)base.g * shade, 0.0f, 255.0f);
                col.b = (unsigned char)se_clampf((float)base.b * shade, 0.0f, 255.0f);
                col.a = 255;
                for (py = 0; py < cell; ++py) {
                    for (px = 0; px < cell; ++px) {
                        int x = gx * cell + px;
                        int y = (SE_GRID_H - 1 - gy) * cell + py;
                        /* Slight dither keeps large flat areas from banding. */
                        int dither = ((x * 7 + y * 13) & 3) - 2;
                        SeColor c2 = col;
                        int rr = (int)c2.r + dither;
                        int gg = (int)c2.g + dither;
                        int bb = (int)c2.b + dither;
                        c2.r = (unsigned char)se_clampi(rr, 0, 255);
                        c2.g = (unsigned char)se_clampi(gg, 0, 255);
                        c2.b = (unsigned char)se_clampi(bb, 0, 255);
                        map_plot(x, y, c2);
                    }
                }
            }
        }
        /* Roads. */
        for (int i = 0; i < w->roadCount; ++i) {
            const SePolyline *r = &w->roads[i];
            for (int k = 1; k < r->n; ++k) {
                float x0 = r->x[k - 1] * 720.0f / SE_MAP_W;
                float y0 = (SE_MAP_H - r->y[k - 1]) * 540.0f / SE_MAP_H;
                float x1 = r->x[k] * 720.0f / SE_MAP_W;
                float y1 = (SE_MAP_H - r->y[k]) * 540.0f / SE_MAP_H;
                map_line(x0, y0, x1, y1, (SeColor){ 124, 111, 100, 255 }, 1);
            }
        }
        /* Buildings. */
        for (int i = 0; i < w->buildingCount; ++i) {
            const SeBuilding *b = &w->buildings[i];
            int x0 = (int)(b->x * 720.0f / SE_MAP_W - b->w * 0.5f * 720.0f / SE_MAP_W);
            int y0 = (int)((SE_MAP_H - b->y) * 540.0f / SE_MAP_H - b->h * 0.5f * 540.0f / SE_MAP_H);
            int bw = (int)(b->w * 720.0f / SE_MAP_W);
            int bh = (int)(b->h * 540.0f / SE_MAP_H);
            if (bw < 2) bw = 2;
            if (bh < 2) bh = 2;
            for (int yy = 0; yy < bh; ++yy)
                for (int xx = 0; xx < bw; ++xx) map_plot(x0 + xx, y0 + yy, (SeColor){ 168, 153, 132, 255 });
        }
        SDL_UpdateTexture(d->map, NULL, map_pixels, 720 * (int)sizeof(uint32_t));
        d->mapValid = 1;
    }
    SDL_RenderTexture(d->r, d->map, NULL, &(SDL_FRect){ dst.x, dst.y, dst.w, dst.h });
}

/* ------------------------------------------------------------------- PNG */

static uint32_t crc_table[256];
static int crc_ready = 0;

static void crc_init(void)
{
    uint32_t c;
    int n, k;
    for (n = 0; n < 256; ++n) {
        c = (uint32_t)n;
        for (k = 0; k < 8; ++k) c = (c & 1u) ? 0xedb88320u ^ (c >> 1) : c >> 1;
        crc_table[n] = c;
    }
    crc_ready = 1;
}

static uint32_t crc32_buf(const unsigned char *buf, size_t len)
{
    uint32_t c = 0xffffffffu;
    size_t i;
    if (!crc_ready) crc_init();
    for (i = 0; i < len; ++i) c = crc_table[(c ^ buf[i]) & 0xffu] ^ (c >> 8);
    return c ^ 0xffffffffu;
}

static uint32_t adler32_buf(const unsigned char *buf, size_t len)
{
    uint32_t a = 1, b = 0;
    size_t i;
    for (i = 0; i < len; ++i) {
        a = (a + buf[i]) % 65521u;
        b = (b + a) % 65521u;
    }
    return (b << 16) | a;
}

static void put_u32be(unsigned char *p, uint32_t v)
{
    p[0] = (unsigned char)(v >> 24);
    p[1] = (unsigned char)(v >> 16);
    p[2] = (unsigned char)(v >> 8);
    p[3] = (unsigned char)v;
}

static int write_chunk(FILE *f, const char *type, const unsigned char *data, size_t len)
{
    unsigned char hdr[8];
    unsigned char crcbuf[4];
    uint32_t crc;
    put_u32be(hdr, (uint32_t)len);
    memcpy(hdr + 4, type, 4);
    if (fwrite(hdr, 1, 8, f) != 8) return 0;
    if (len && fwrite(data, 1, len, f) != len) return 0;
    /* CRC covers type + data */
    {
        unsigned char *tmp = (unsigned char *)malloc(len + 4);
        if (!tmp) return 0;
        memcpy(tmp, type, 4);
        if (len) memcpy(tmp + 4, data, len);
        crc = crc32_buf(tmp, len + 4);
        free(tmp);
    }
    put_u32be(crcbuf, crc);
    return fwrite(crcbuf, 1, 4, f) == 4;
}

/* Screenshots are usually written into build/shots/…; make the path real. */
static void ensure_dirs(const char *path)
{
    char dir[512];
    char *p;
    const char *slash = strrchr(path, '/');
    size_t n;
    if (!slash) return;
    n = (size_t)(slash - path);
    if (n == 0 || n >= sizeof(dir)) return;
    memcpy(dir, path, n);
    dir[n] = 0;
    for (p = dir + 1; *p; ++p) {
        if (*p == '/') {
            *p = 0;
            SDL_CreateDirectory(dir);
            *p = '/';
        }
    }
    SDL_CreateDirectory(dir);
}

static int png_write_rgb(const char *path, const unsigned char *rgb, int w, int h)
{
    FILE *f;
    size_t rawSize = (size_t)(w * 3 + 1) * (size_t)h;
    unsigned char *raw = (unsigned char *)malloc(rawSize);
    int y, ok = 1;
    if (!raw) return 0;
    for (y = 0; y < h; ++y) {
        unsigned char *row = raw + (size_t)y * (size_t)(w * 3 + 1);
        row[0] = 1; /* Sub filter: fewer long runs of zero bytes, still simple */
        for (int x = 0; x < w; ++x) {
            const unsigned char *src = rgb + ((size_t)y * (size_t)w + (size_t)x) * 3;
            unsigned char *dst = row + 1 + x * 3;
            const unsigned char *prev = x > 0 ? src - 3 : NULL;
            for (int k = 0; k < 3; ++k) dst[k] = (unsigned char)(src[k] - (prev ? prev[k] : 0));
        }
    }

    ensure_dirs(path);
    f = fopen(path, "wb");
    if (!f) {
        free(raw);
        return 0;
    }
    fwrite("\x89PNG\r\n\x1a\n", 1, 8, f);
    {
        unsigned char ihdr[13];
        put_u32be(ihdr, (uint32_t)w);
        put_u32be(ihdr + 4, (uint32_t)h);
        ihdr[8] = 8;
        ihdr[9] = 2;
        ihdr[10] = 0;
        ihdr[11] = 0;
        ihdr[12] = 0;
        ok &= write_chunk(f, "IHDR", ihdr, 13);
    }
    {
        /* zlib stream: header, stored deflate blocks, adler32 */
        size_t total = 2 + rawSize + (rawSize / 65535 + 1) * 5 + 4;
        unsigned char *z = (unsigned char *)malloc(total);
        size_t pos = 0, off = 0;
        if (!z) {
            fclose(f);
            free(raw);
            return 0;
        }
        z[pos++] = 0x78;
        z[pos++] = 0x01;
        while (off < rawSize) {
            size_t block = rawSize - off;
            int final;
            if (block > 65535) block = 65535;
            final = (off + block >= rawSize);
            z[pos++] = (unsigned char)(final ? 1 : 0);
            z[pos++] = (unsigned char)(block & 0xff);
            z[pos++] = (unsigned char)((block >> 8) & 0xff);
            z[pos++] = (unsigned char)(~block & 0xff);
            z[pos++] = (unsigned char)((~block >> 8) & 0xff);
            memcpy(z + pos, raw + off, block);
            pos += block;
            off += block;
        }
        {
            uint32_t ad = adler32_buf(raw, rawSize);
            z[pos++] = (unsigned char)(ad >> 24);
            z[pos++] = (unsigned char)(ad >> 16);
            z[pos++] = (unsigned char)(ad >> 8);
            z[pos++] = (unsigned char)ad;
        }
        ok &= write_chunk(f, "IDAT", z, pos);
        free(z);
    }
    ok &= write_chunk(f, "IEND", NULL, 0);
    fclose(f);
    free(raw);
    return ok;
}

int se_screenshot_png(SeDraw *d, int logicalW, int logicalH, const char *path, int downscale)
{
    SDL_Surface *shot;
    unsigned char *rgb;
    int w, h, x, y, outW, outH, scale;

    shot = SDL_RenderReadPixels(d->r, NULL);
    if (!shot) return 0;
    SDL_Surface *conv = SDL_ConvertSurface(shot, SDL_PIXELFORMAT_ARGB8888);
    SDL_DestroySurface(shot);
    if (!conv) return 0;
    w = conv->w;
    h = conv->h;
    if (w <= 0 || h <= 0) {
        SDL_DestroySurface(conv);
        return 0;
    }
    if (downscale < 1) downscale = 1;
    scale = downscale;
    outW = w / scale;
    outH = h / scale;
    rgb = (unsigned char *)malloc((size_t)outW * (size_t)outH * 3);
    if (!rgb) {
        SDL_DestroySurface(conv);
        return 0;
    }
    for (y = 0; y < outH; ++y) {
        for (x = 0; x < outW; ++x) {
            int sx, sy, n = 0, r = 0, g = 0, b = 0;
            for (sy = 0; sy < scale; ++sy) {
                for (sx = 0; sx < scale; ++sx) {
                    int px = x * scale + sx;
                    int py = y * scale + sy;
                    Uint32 *row = (Uint32 *)((Uint8 *)conv->pixels + (size_t)py * conv->pitch);
                    Uint32 v = row[px];
                    r += (int)((v >> 16) & 0xff);
                    g += (int)((v >> 8) & 0xff);
                    b += (int)(v & 0xff);
                    n++;
                }
            }
            rgb[((size_t)y * outW + x) * 3 + 0] = (unsigned char)(r / n);
            rgb[((size_t)y * outW + x) * 3 + 1] = (unsigned char)(g / n);
            rgb[((size_t)y * outW + x) * 3 + 2] = (unsigned char)(b / n);
        }
    }
    (void)logicalW;
    (void)logicalH;
    {
        int ok = png_write_rgb(path, rgb, outW, outH);
        free(rgb);
        SDL_DestroySurface(conv);
        return ok;
    }
}

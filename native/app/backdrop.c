/* SPDX-License-Identifier: AGPL-3.0-or-later
 * SPDX-FileCopyrightText: Copyright (C) 2026 orandzhs
 *
 * The web title screen stacks three layers behind the menu: the Primorye
 * landscape photo (filter: brightness(.78) saturate(.8) blur(5px)), a procedural
 * waterfall canvas masked to the sky, and the same photo cut out as the
 * foreground of bare bushes. `tools/gen_bg.py` bakes the two photos into
 * palette + alpha tables, so the native build needs no image decoder.
 */
#include <math.h>
#include <stdlib.h>

#include "backdrop.h"
#include "theme.h"

#include "../core/se_bg_data.h"

#define WF_W 512
#define WF_H 160

static SDL_Texture *land_tex;
static SDL_Texture *fg_tex;
static SDL_Texture *wf_tex;
static SDL_Texture *baked;   /* whole backdrop composited once per size */
static int baked_w, baked_h;
static int ready;

static float sky_mask(float t);

static SDL_Texture *make_texture(SeDraw *d, int use_alpha)
{
    unsigned char *px = (unsigned char *)malloc((size_t)SE_BG_W * SE_BG_H * 4);
    SDL_Surface *surf;
    SDL_Texture *tex;
    int i;

    if (!px) return NULL;
    for (i = 0; i < SE_BG_W * SE_BG_H; ++i) {
        unsigned char idx = se_bg_index[i];
        unsigned char a = 255;
        if (use_alpha) {
            unsigned char packed = se_bg_alpha[i / 2];
            a = (unsigned char)((i % 2 == 0 ? (packed >> 4) : (packed & 0x0f)) * 17);
        }
        px[i * 4 + 0] = se_bg_palette[idx * 3 + 2]; /* BGRA order */
        px[i * 4 + 1] = se_bg_palette[idx * 3 + 1];
        px[i * 4 + 2] = se_bg_palette[idx * 3];
        px[i * 4 + 3] = a;
    }
    surf = SDL_CreateSurfaceFrom(SE_BG_W, SE_BG_H, SDL_PIXELFORMAT_BGRA32, px,
                                 SE_BG_W * 4);
    if (!surf) {
        free(px);
        return NULL;
    }
    tex = SDL_CreateTextureFromSurface(d->r, surf);
    SDL_DestroySurface(surf);
    free(px);
    if (tex) {
        SDL_SetTextureScaleMode(tex, SDL_SCALEMODE_LINEAR);
        SDL_SetTextureBlendMode(tex, SDL_BLENDMODE_BLEND);
    }
    return tex;
}

/* Deterministic noise, the native stand-in for mulberry32 in the web build. */
static unsigned int rng_state = 80416u;

static float rnd(void)
{
    rng_state ^= rng_state << 13;
    rng_state ^= rng_state >> 17;
    rng_state ^= rng_state << 5;
    return (float)(rng_state & 0xffffffu) / 16777215.0f;
}

/* The waterfall of start-screen.js: seven carriers on a noise floor, three-stop
 * blue ramp, baked with the CSS mask (opaque to 25% height, gone by 58%). */
static SDL_Texture *make_waterfall(SeDraw *d)
{
    static const float carriers[7][6] = {
        { 0.075f, 1.15f, 0.86f, 0.21f, 0.9f, 0.4f }, { 0.215f, 0.95f, 0.66f, 0.17f, 0.6f, 2.1f },
        { 0.355f, 1.45f, 0.95f, 0.13f, 0.8f, 1.2f }, { 0.490f, 0.85f, 0.58f, 0.25f, 1.1f, 3.7f },
        { 0.640f, 1.25f, 0.88f, 0.15f, 0.7f, 4.4f }, { 0.790f, 0.90f, 0.62f, 0.19f, 0.5f, 5.2f },
        { 0.910f, 1.35f, 0.92f, 0.12f, 0.85f, 2.8f },
    };
    unsigned char *px = (unsigned char *)malloc((size_t)WF_W * WF_H * 4);
    SDL_Surface *surf;
    SDL_Texture *tex;
    int x, row;

    if (!px) return NULL;
    for (row = 0; row < WF_H; ++row) {
        float t = -(float)row / (float)WF_H * 20.0f;
        float pulse = 0.015f * sinf(t * 0.65f);
        float arcX = (float)WF_W * (0.5f + 0.35f * sinf(t * 0.23f));
        float arcAmp = 0.10f * se_maxf(0.0f, sinf(t * 0.7f));
        float mask = sky_mask(((float)row + 0.5f) / (float)WF_H);
        for (x = 0; x < WF_W; ++x) {
            float v = 0.10f + 0.045f * sinf((float)x * 0.11f + t * 0.8f) +
                      0.035f * sinf((float)x * 0.037f - t * 0.5f) + (rnd() - 0.5f) * 0.09f + pulse;
            float da, q, r8, g8, b8;
            int i;
            for (i = 0; i < 7; ++i) {
                float cx = (carriers[i][0] + 0.006f * sinf(t * carriers[i][3] + carriers[i][5])) *
                           (float)WF_W;
                float amp = carriers[i][2] * (0.72f + 0.28f * sinf(t * carriers[i][4] + carriers[i][5]));
                float dx = ((float)x - cx) / (carriers[i][1] * 2.0f);
                if (fabsf(dx) < 3.2f) v += amp * expf(-dx * dx) * (0.88f + rnd() * 0.2f);
            }
            da = ((float)x - arcX) / 14.0f;
            v = se_clampf(v + arcAmp * expf(-da * da), 0.0f, 1.12f);
            q = se_clampf(v, 0.0f, 1.0f);
            if (q < 0.25f) {
                float k = q / 0.25f;
                r8 = 7.0f + (19.0f - 7.0f) * k;
                g8 = 12.0f + (30.0f - 12.0f) * k;
                b8 = 19.0f + (44.0f - 19.0f) * k;
            } else if (q < 0.65f) {
                float k = (q - 0.25f) / 0.40f;
                r8 = 19.0f + (94.0f - 19.0f) * k;
                g8 = 30.0f + (142.0f - 30.0f) * k;
                b8 = 44.0f + (181.0f - 44.0f) * k;
            } else {
                float k = (q - 0.65f) / 0.35f;
                r8 = 94.0f + (205.0f - 94.0f) * k;
                g8 = 142.0f + (233.0f - 142.0f) * k;
                b8 = 181.0f + (255.0f - 181.0f) * k;
            }
            /* filter: contrast(1.15) brightness(1.35) */
            r8 = se_clampf((r8 - 128.0f) * 1.15f + 128.0f, 0.0f, 255.0f) * 1.30f;
            g8 = se_clampf((g8 - 128.0f) * 1.15f + 128.0f, 0.0f, 255.0f) * 1.30f;
            b8 = se_clampf((b8 - 128.0f) * 1.15f + 128.0f, 0.0f, 255.0f) * 1.30f;
            px[(row * WF_W + x) * 4 + 0] = (unsigned char)se_clampf(b8, 0.0f, 255.0f);
            px[(row * WF_W + x) * 4 + 1] = (unsigned char)se_clampf(g8, 0.0f, 255.0f);
            px[(row * WF_W + x) * 4 + 2] = (unsigned char)se_clampf(r8, 0.0f, 255.0f);
            px[(row * WF_W + x) * 4 + 3] = (unsigned char)(mask * 0.95f * 255.0f);
        }
    }
    surf = SDL_CreateSurfaceFrom(WF_W, WF_H, SDL_PIXELFORMAT_BGRA32, px, WF_W * 4);
    if (!surf) {
        free(px);
        return NULL;
    }
    tex = SDL_CreateTextureFromSurface(d->r, surf);
    SDL_DestroySurface(surf);
    free(px);
    if (tex) {
        SDL_SetTextureScaleMode(tex, SDL_SCALEMODE_LINEAR);
        SDL_SetTextureBlendMode(tex, SDL_BLENDMODE_BLEND);
    }
    return tex;
}

void se_backdrop_shutdown(SeDraw *d)
{
    (void)d;
    if (land_tex) SDL_DestroyTexture(land_tex);
    if (fg_tex) SDL_DestroyTexture(fg_tex);
    if (wf_tex) SDL_DestroyTexture(wf_tex);
    if (baked) SDL_DestroyTexture(baked);
    land_tex = fg_tex = wf_tex = baked = NULL;
    baked_w = baked_h = 0;
    ready = 0;
}

/* object-fit: cover; object-position: center bottom -- the photo fills the
 * window and the horizon stays glued to the bottom edge. */
static void cover_rect(SeRect area, float *x, float *y, float *w, float *h)
{
    float scale = se_maxf(area.w / (float)SE_BG_W, area.h / (float)SE_BG_H);
    *w = (float)SE_BG_W * scale;
    *h = (float)SE_BG_H * scale;
    *x = area.x + (area.w - *w) * 0.5f;
    *y = area.y + area.h - *h;
}

/* The canvas mask: opaque to 25% of the height, 70% at 40%, gone by 58%. */
static float sky_mask(float t)
{
    if (t <= 0.25f) return 1.0f;
    if (!(t < 0.58f)) return 0.0f;
    if (t < 0.40f) return 1.0f + (0.7f - 1.0f) * ((t - 0.25f) / 0.15f);
    return 0.7f * (1.0f - (t - 0.40f) / 0.18f);
}

/* Everything below is static -- the browser only animates it with "живой фон"
 * on, which the native build does not port -- so the stack is composited once
 * into one texture and each frame costs a single quad. */
static void composite(SeDraw *d, SeRect area)
{
    float x, y, w, h;
    int i;

    se_fill(d, area, (SeColor){ 11, 14, 18, 255 });
    cover_rect(area, &x, &y, &w, &h);
    if (land_tex) SDL_RenderTexture(d->r, land_tex, NULL, &(SDL_FRect){ x, y, w, h });
    if (wf_tex) SDL_RenderTexture(d->r, wf_tex, NULL, &(SDL_FRect){ area.x, area.y, area.w, area.h });

    /* Canvas shading: rgba(11,14,18) .06 -> .30 -> .90 down the window. It
     * belongs to the canvas, so the same sky mask fades it out too -- below the
     * horizon the photo keeps its own brightness. */
    for (i = 0; i < 120; ++i) {
        float t = ((float)i + 0.5f) / 120.0f;
        float a = t < 0.5f ? 0.06f + 0.24f * (t / 0.5f) : 0.30f + 0.60f * ((t - 0.5f) / 0.5f);
        se_fill(d, (SeRect){ area.x, area.y + area.h * t, area.w, area.h / 120.0f + 1.0f },
                se_alpha((SeColor){ 11, 14, 18, 255 }, (int)(a * sky_mask(t) * 255.0f)));
    }

    if (fg_tex) SDL_RenderTexture(d->r, fg_tex, NULL, &(SDL_FRect){ x, y, w, h });

    /* .start-screen::before: darker on the text side, darker at the bottom. */
    for (i = 0; i < 96; ++i) {
        float t = (float)i / 95.0f;
        float a = t < 0.75f ? 0.62f + (0.12f - 0.62f) * (t / 0.75f) : 0.12f;
        se_fill(d, (SeRect){ area.x + area.w * t, area.y, area.w / 96.0f + 1.0f, area.h },
                se_alpha((SeColor){ 5, 9, 12, 255 }, (int)(a * 255.0f)));
    }
    for (i = 0; i < 48; ++i) {
        float t = (float)i / 47.0f; /* 0 at the bottom edge, 1 at 35% from the top */
        float a = 0.40f * se_clampf(t / 0.35f, 0.0f, 1.0f);
        se_fill(d, (SeRect){ area.x, area.y + area.h - (float)(i + 1) * area.h / 48.0f, area.w,
                             area.h / 48.0f + 1.0f },
                se_alpha((SeColor){ 5, 9, 12, 255 }, (int)(a * 255.0f)));
    }

    /* 64 px engineering grid, as .start-screen::before, faded at both ends. */
    for (x = area.x; x < area.x + area.w; x += 64.0f) {
        for (i = 0; i < 24; ++i) {
            float t0 = (float)i / 24.0f, t1 = (float)(i + 1) / 24.0f;
            float mid = (t0 + t1) * 0.5f;
            float fade = mid < 0.14f ? mid / 0.14f : (mid > 0.86f ? (1.0f - mid) / 0.14f : 1.0f);
            se_fill(d, (SeRect){ x, area.y + area.h * t0, 1, area.h * (t1 - t0) },
                    se_alpha((SeColor){ 216, 220, 225, 255 }, (int)(0.044f * 255.0f * fade)));
        }
    }
    for (y = area.y; y < area.y + area.h; y += 64.0f) {
        for (i = 0; i < 24; ++i) {
            float t0 = (float)i / 24.0f, t1 = (float)(i + 1) / 24.0f;
            float fade = t0 < 0.14f ? t0 / 0.14f : (t0 > 0.86f ? (1.0f - t0) / 0.14f : 1.0f);
            se_fill(d, (SeRect){ area.x + area.w * t0, y, area.w * (t1 - t0), 1 },
                    se_alpha((SeColor){ 216, 220, 225, 255 }, (int)(0.044f * 255.0f * fade)));
        }
    }
}

void se_backdrop_draw(SeDraw *d, SeRect area)
{
    if (!ready) {
        land_tex = make_texture(d, 0);
        fg_tex = make_texture(d, 1);
        wf_tex = make_waterfall(d);
        ready = 1;
    }

    if (!baked || baked_w != (int)area.w || baked_h != (int)area.h) {
        SDL_Texture *target;
        if (baked) {
            SDL_DestroyTexture(baked);
            baked = NULL;
        }
        target = SDL_CreateTexture(d->r, SDL_PIXELFORMAT_ARGB8888, SDL_TEXTUREACCESS_TARGET,
                                   (int)area.w, (int)area.h);
        if (target && SDL_SetRenderTarget(d->r, target)) {
            composite(d, (SeRect){ 0, 0, area.w, area.h });
            SDL_SetRenderTarget(d->r, NULL);
            baked = target;
            baked_w = (int)area.w;
            baked_h = (int)area.h;
            SDL_SetTextureBlendMode(baked, SDL_BLENDMODE_NONE);
        } else {
            if (target) SDL_DestroyTexture(target);
            /* No render targets on this driver: paint the stack directly. */
            composite(d, area);
            return;
        }
    }
    SDL_RenderTexture(d->r, baked, NULL, &(SDL_FRect){ area.x, area.y, area.w, area.h });
}

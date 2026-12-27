/* SPDX-License-Identifier: AGPL-3.0-or-later
 * SPDX-FileCopyrightText: Copyright (C) 2026 orandzhs
 */
#include "ui.h"

#include <math.h>
#include <stdio.h>
#include <string.h>

void se_ui_begin(SeUi *ui, SeDraw *d, float mx, float my, int down, int clicked, int scroll,
                 float time)
{
    memset(ui, 0, sizeof(*ui));
    ui->d = d;
    ui->mx = mx;
    ui->my = my;
    ui->down = down;
    ui->clicked = clicked;
    ui->scroll = scroll;
    ui->time = time;
}

/* Shrink the pixel font until the label fits: Russian labels are long. */
static int fit_scale(const char *s, float w, float pad, int preferred)
{
    int sc = preferred;
    if (!s) return 1;
    while (sc > 1 && (float)se_text_width(s, sc) + pad > w) sc--;
    return sc;
}

int se_ui_hover(SeUi *ui, SeRect r)
{
    if (ui->blocked) return 0;
    return se_rect_contains(r, ui->mx, ui->my);
}

int se_ui_take_click(SeUi *ui, SeRect r)
{
    if (ui->blocked) return 0;
    if (ui->clicked && !ui->consumedClick && se_rect_contains(r, ui->mx, ui->my)) {
        ui->consumedClick = 1;
        ui->clickUsed = 1;
        return 1;
    }
    return 0;
}

void se_ui_panel(SeUi *ui, SeRect r, const char *title, const char *right)
{
    SeDraw *d = ui->d;
    se_fill(d, r, C_BG1);
    se_frame(d, r, C_LINE, 1.0f);
    /* Web module head: warm bar, accent dot, accent letterspaced caption. */
    se_fill(d, (SeRect){ r.x + 1, r.y + 1, r.w - 2, 30 }, C_HEAD);
    se_hline(d, r.x + 1, r.x + r.w - 1, r.y + 31, C_LINE);
    se_fill(d, (SeRect){ r.x + 1, r.y + 1, 3, 30 }, C_ACCENT);
    if (title) {
        float room = r.w - 32.0f - (right ? (float)se_text_width(right, 1) + 18.0f : 0.0f);
        int ts = fit_scale(title, room, 0.0f, 2);
        se_text(d, title, r.x + 14, r.y + 9 + (ts == 2 ? 0.0f : 2.0f), ts, C_ACCENT);
    }
    if (right) se_text_right(d, right, r.x + r.w - 10, r.y + 11, 1, C_FAINT);
}

SeRect se_ui_panel_body(SeRect panel)
{
    return (SeRect){ panel.x + 1, panel.y + 32, panel.w - 2, panel.h - 33 };
}

int se_ui_button(SeUi *ui, SeRect r, const char *label, int enabled)
{
    SeDraw *d = ui->d;
    int hover = enabled && se_ui_hover(ui, r);
    int clicked = enabled && se_ui_take_click(ui, r);
    SeColor bg = hover ? C_BG3 : C_BG2;
    SeColor border = hover ? C_ACCENT : C_LINE;
    SeColor fg = enabled ? (hover ? C_ACCENT_HI : C_ACCENT) : C_FAINT;
    int scale = fit_scale(label, r.w, 24.0f, r.h >= 40.0f ? 2 : 2);
    se_fill(d, r, bg);
    se_frame(d, r, border, 1.0f);
    if (hover) se_fill(d, (SeRect){ r.x, r.y, 3, r.h }, C_ACCENT);
    se_text(d, label, r.x + 12, r.y + floorf((r.h - (float)se_text_height(scale)) * 0.5f), scale, fg);
    return clicked;
}

int se_ui_primary(SeUi *ui, SeRect r, const char *label, int enabled)
{
    SeDraw *d = ui->d;
    int hover = enabled && se_ui_hover(ui, r);
    int clicked = enabled && se_ui_take_click(ui, r);
    SeColor bg = enabled ? (hover ? C_ACCENT_HI : C_ACCENT) : C_BG3;
    SeColor fg = enabled ? C_BG1 : C_FAINT;
    int scale = fit_scale(label, r.w, 32.0f, 2);
    se_fill(d, r, bg);
    se_frame(d, r, enabled ? bg : C_LINE, 1.0f);
    se_text_centered(d, label, r.x + r.w * 0.5f,
                     r.y + floorf((r.h - (float)se_text_height(scale)) * 0.5f), scale, fg);
    return clicked;
}

int se_ui_primary_wide(SeUi *ui, SeRect r, const char *label, int scale, int enabled)
{
    SeDraw *d = ui->d;
    int hover = enabled && se_ui_hover(ui, r);
    int clicked = enabled && se_ui_take_click(ui, r);
    SeColor bg = enabled ? (hover ? C_ACCENT_HI : C_ACCENT) : C_BG3;
    SeColor fg = enabled ? C_BG1 : C_FAINT;
    float h;
    if (scale < 1) scale = 1;
    scale = fit_scale(label, r.w, 40.0f, scale);
    h = (float)se_text_height(scale);
    se_fill(d, r, bg);
    se_frame(d, r, enabled ? bg : C_LINE, 1.0f);
    se_text(d, label, r.x + 18, floorf(r.y + (r.h - h) * 0.5f), scale, fg);
    return clicked;
}

int se_ui_chip(SeUi *ui, SeRect r, const char *label, int selected, int enabled)
{
    SeDraw *d = ui->d;
    int hover = enabled && se_ui_hover(ui, r);
    int clicked = enabled && se_ui_take_click(ui, r);
    SeColor bg = selected ? se_theme_soft() : (hover ? C_BG3 : C_BG2);
    SeColor border = selected ? C_ACCENT : (hover ? C_LINE_HI : C_LINE);
    SeColor fg = !enabled ? C_FAINT : (selected ? C_ACCENT_HI : C_DIM);
    se_fill(d, r, bg);
    se_frame(d, r, border, 1.0f);
    int scale = fit_scale(label, r.w, 14.0f, 2);
    if (selected) se_fill(d, (SeRect){ r.x + 1, r.y + r.h - 3, r.w - 2, 2 }, C_ACCENT);
    se_text_centered(d, label, r.x + r.w * 0.5f,
                     r.y + floorf((r.h - (float)se_text_height(scale)) * 0.5f), scale, fg);
    return clicked;
}

int se_ui_card(SeUi *ui, SeRect r, const char *title, const char *sub, int state, const char *badge)
{
    SeDraw *d = ui->d;
    int hover = se_ui_hover(ui, r);
    int clicked = se_ui_take_click(ui, r);
    SeColor border = hover ? C_LINE_HI : C_LINE;
    SeColor titleColor = C_TXT;
    if (state == 1) border = C_OK;      /* done */
    if (state == 2) border = C_WARN;    /* attention */
    if (state == 3) border = C_ERR;     /* fault */
    se_fill(d, r, hover ? C_BG3 : C_BG2);
    se_frame(d, r, border, 1.0f);
    if (state == 1) se_fill(d, (SeRect){ r.x, r.y, 3, r.h }, C_OK);
    if (state == 2) se_fill(d, (SeRect){ r.x, r.y, 3, r.h }, C_WARN);
    if (state == 3) se_fill(d, (SeRect){ r.x, r.y, 3, r.h }, C_ERR);
    {
        float room = r.w - 20.0f - (badge ? 34.0f : 0.0f);
        int ts = fit_scale(title, room, 0.0f, 2);
        se_text(d, title, r.x + 10, r.y + 6, ts, titleColor);
    }
    if (sub) se_text(d, sub, r.x + 10, r.y + 24, 1, C_FAINT);
    if (badge) se_text_right(d, badge, r.x + r.w - 10, r.y + 8, 2, C_ACCENT);
    return clicked;
}

int se_ui_slider(SeUi *ui, SeRect r, float *value, float lo, float hi, const char *label)
{
    SeDraw *d = ui->d;
    int hover = se_ui_hover(ui, r);
    int changed = 0;
    float t;
    SeRect track = { r.x, r.y + r.h * 0.5f - 3, r.w, 6 };
    SeRect knob;

    if (ui->clicked && hover) ui->activeSlider = value;
    if (ui->activeSlider == value) {
        if (!ui->down) {
            ui->activeSlider = NULL;
        } else {
            t = se_clampf((ui->mx - track.x) / track.w, 0.0f, 1.0f);
            *value = lo + (hi - lo) * t;
            changed = 1;
        }
    }
    t = se_clampf((*value - lo) / (hi - lo), 0.0f, 1.0f);
    se_fill(d, track, C_BG3);
    se_frame(d, track, hover ? C_LINE_HI : C_LINE, 1.0f);
    se_fill(d, (SeRect){ track.x + 1, track.y + 1, (track.w - 2) * t, track.h - 2 }, C_ACCENT);
    knob = (SeRect){ track.x + (track.w - 12) * t, r.y + r.h * 0.5f - 8, 12, 16 };
    se_fill(d, knob, (hover || ui->activeSlider == value) ? C_ACCENT_HI : C_ACCENT);
    se_frame(d, knob, C_BG0, 1.0f);
    if (label) se_text(d, label, r.x, r.y - 18, 1, C_FAINT);
    return changed;
}

void se_ui_stat(SeUi *ui, SeRect r, const char *label, const char *value, SeColor color)
{
    SeDraw *d = ui->d;
    se_fill(d, r, C_BG2);
    se_frame(d, r, C_LINE_SOFT, 1.0f);
    se_text(d, label, r.x + 8, r.y + 6, 1, C_FAINT);
    se_text(d, value, r.x + 8, r.y + 18, 2, color);
}

void se_ui_progress(SeUi *ui, SeRect r, float value, SeColor color, const char *label)
{
    SeDraw *d = ui->d;
    se_fill(d, r, C_BG3);
    se_frame(d, r, C_LINE, 1.0f);
    value = se_clampf(value, 0.0f, 1.0f);
    se_fill(d, (SeRect){ r.x + 1, r.y + 1, (r.w - 2) * value, r.h - 2 }, color);
    if (label) se_text(d, label, r.x + 8, r.y + (r.h - 14.0f) * 0.5f - 1.0f, 2, C_BG0);
}

void se_ui_label(SeUi *ui, float x, float y, const char *text, SeColor color)
{
    se_text(ui->d, text, x, y, 1, color);
}

void se_ui_kv(SeUi *ui, float x, float y, float width, const char *key, const char *value,
              SeColor valueColor)
{
    SeDraw *d = ui->d;
    se_text(d, key, x, y, 1, C_FAINT);
    se_text_right(d, value, x + width, y, 1, valueColor);
}

float se_ui_scroll_text(SeUi *ui, SeRect box, const char *text, int scale, SeColor color,
                        float scroll)
{
    SeDraw *d = ui->d;
    float content = 0.0f;
    se_text_box(d, text, box, scale, color, scroll, &content);
    if (content > box.h) {
        float trackH = box.h;
        float thumbH = se_maxf(24.0f, trackH * box.h / content);
        float maxScroll = content - box.h;
        float t = maxScroll > 0.0f ? se_clampf(scroll / maxScroll, 0.0f, 1.0f) : 0.0f;
        SeRect thumb = { box.x + box.w - 5, box.y + (trackH - thumbH) * t, 3, thumbH };
        se_fill(d, (SeRect){ box.x + box.w - 6, box.y, 5, box.h }, C_BG0);
        se_fill(d, thumb, C_LINE_HI);
        if (se_ui_hover(ui, box)) {
            scroll = se_clampf(scroll - (float)ui->scroll * 42.0f, 0.0f, maxScroll);
        }
    }
    return scroll;
}

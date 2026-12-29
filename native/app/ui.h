/* SPDX-License-Identifier: AGPL-3.0-or-later
 * SPDX-FileCopyrightText: Copyright (C) 2026 orandzhs
 * Immediate-mode widgets for the instrument console (no state kept in widgets).
 */
#ifndef SE_UI_H
#define SE_UI_H

#include "draw.h"

typedef struct SeUi {
    SeDraw *d;
    float mx, my;
    int down;
    int clicked;
    int released;
    int scroll;
    int key;
    float time;
    void *activeSlider;
    int consumedClick;
    int clickUsed;
    int blocked; /* a modal owns the pointer: widgets below ignore clicks */
} SeUi;

void se_ui_begin(SeUi *ui, SeDraw *d, float mx, float my, int down, int clicked, int scroll,
                 float time);
int se_ui_hover(SeUi *ui, SeRect r);
int se_ui_take_click(SeUi *ui, SeRect r);

void se_ui_panel(SeUi *ui, SeRect r, const char *title, const char *right);
SeRect se_ui_panel_body(SeRect panel);

int se_ui_button(SeUi *ui, SeRect r, const char *label, int enabled);
int se_ui_primary(SeUi *ui, SeRect r, const char *label, int enabled);
int se_ui_primary_wide(SeUi *ui, SeRect r, const char *label, int scale, int enabled);
int se_ui_chip(SeUi *ui, SeRect r, const char *label, int selected, int enabled);
int se_ui_card(SeUi *ui, SeRect r, const char *title, const char *sub, int state, const char *badge);
int se_ui_slider(SeUi *ui, SeRect r, float *value, float lo, float hi, const char *label);

void se_ui_stat(SeUi *ui, SeRect r, const char *label, const char *value, SeColor color);
void se_ui_progress(SeUi *ui, SeRect r, float value, SeColor color, const char *label);
void se_ui_label(SeUi *ui, float x, float y, const char *text, SeColor color);
void se_ui_kv(SeUi *ui, float x, float y, float width, const char *key, const char *value,
              SeColor valueColor);

/* Scrollable text block: returns new scroll offset; draws a slim scrollbar. */
float se_ui_scroll_text(SeUi *ui, SeRect box, const char *text, int scale, SeColor color,
                        float scroll);

#endif /* SE_UI_H */

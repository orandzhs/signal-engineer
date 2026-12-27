/* SPDX-License-Identifier: AGPL-3.0-or-later
 * SPDX-FileCopyrightText: Copyright (C) 2026 orandzhs
 * Screens and docks of the native console.
 */
#include "views.h"

#include <stdarg.h>
#include <stdlib.h>
#include <stdio.h>
#include <string.h>

#include "../core/se_world.h"
#include "backdrop.h"
#include "format.h"
#include "scene.h"

#define L_W 1440.0f
#define L_H 900.0f
#define TOP_H 44.0f

/* Web menu metrics: 66 px bar, 1280 px content box, clamp(16px,3.2vw,44px). */
#define START_BAR 66.0f
#define START_PAD 44.0f
#define START_MAXW 1280.0f

static const SeMissionInfo SANDBOX_INFO = {
    "ПЕСОЧНИЦА · КОНСТРУКТОР ЭФИРА",
    "Свободный полигон",
    "До 6 БС без потолка сметы: трафик, погода, «серый» репитер и аварии",
    "Конструктор экспериментов: меняй диапазон, наклон и мощность, крути вечернюю "
    "нагрузку и смотри, где кончается качество.",
    "Ставь станции на сопки, выбирай диапазон и следи за покрытием, качеством и ёмкостью.",
    "Перенеси репитер ближе к школе или дачам: RSRP почти не изменится, а SINR просядет.",
    "Исследователь радиоэфира",
    "До 6 вышек · нагрузка 50–200% · сохранение раскладки",
};

static SeColor kind_color(int kind)
{
    switch (kind) {
    case SE_LOG_OK: return C_OK;
    case SE_LOG_WARN: return C_WARN;
    case SE_LOG_ERR: return C_ERR;
    default: return C_DIM;
    }
}

static const SeMissionInfo *current_info(const SeGame *g)
{
    switch (g->mode) {
    case SE_MODE_M1: return &SE_MISSIONS[0];
    case SE_MODE_M2: return &SE_MISSIONS[1];
    case SE_MODE_M3: return &SE_MISSIONS[2];
    default: return &SANDBOX_INFO;
    }
}

static const char *site_short(const SeSite *s)
{
    if (strcmp(s->id, "sosnovaya") == 0) return "СОСН";
    if (strcmp(s->id, "vetrov") == 0) return "ВЕТР";
    if (strcmp(s->id, "east") == 0) return "ВОСТ";
    if (strcmp(s->id, "school") == 0) return "ШКОЛ";
    if (strcmp(s->id, "central") == 0) return "ЦЕНТР";
    return "ПОРТ";
}

/* ---------------------------------------------------------------- backdrop */

/* The web original fades a warm #282828 sheen into the dark desk behind it. */
static void page_bg(SeDraw *d, SeRect area)
{
    se_vgrad(d, area, (SeColor){ 39, 37, 35, 255 }, (SeColor){ 22, 22, 23, 255 });
}

/* ----------------------------------------------------------------- top bar */

/* Web menubar: the brand is a button back to the start screen. */
static void topbar_brand(SeDraw *d, SeUi *ui, SeGame *g, float barH)
{
    static const float heights[4] = { 10.0f, 17.0f, 26.0f, 21.0f };
    static const int alphas[4] = { 140, 190, 255, 235 };
    SeRect hit = { 8, 0, 250, barH };
    int i;
    for (i = 0; i < 4; ++i) {
        se_fill(d, (SeRect){ 14.0f + (float)i * 7.0f, barH - 14.0f - heights[i], 5.0f, heights[i] },
                se_alpha(C_ACCENT, alphas[i]));
    }
    se_text(d, "SIGNAL ENGINEER", 48, floorf((barH - (float)se_text_height(2)) * 0.5f), 2,
            C_BRIGHT);
    if (se_ui_take_click(ui, hit)) {
        if (g->screen != SE_SCREEN_START) {
            g->overlay = SE_OVERLAY_NONE;
            g->screen = SE_SCREEN_START;
            g->menuStep = SE_MENU_MAIN;
            if (g->savePath[0]) se_game_save(g);
        } else {
            g->menuStep = SE_MENU_MAIN;
        }
    }
}

/* Which section the bar labels; empty on the title screen, as in the web build. */
static const char *section_title(const SeGame *g)
{
    switch (g->screen) {
    case SE_SCREEN_MISSIONS: return "СМЕНЫ";
    case SE_SCREEN_TRAINING: return "ОБУЧЕНИЕ";
    case SE_SCREEN_PROFESSION: return "ПРОФЕССИЯ";
    case SE_SCREEN_PROJECT: return "О ПРОЕКТЕ";
    case SE_SCREEN_DEBRIEF: return "ИТОГИ СМЕНЫ";
    case SE_SCREEN_GAME: return se_game_mode_code(g);
    default: return "";
    }
}

static void topbar(SeDraw *d, SeUi *ui, SeGame *g)
{
    /* The web title bar keeps its 66 px strip on the photo with only a hairline
     * (its .start-topbar is display:none); console screens get a solid bar. */
    int title = (g->screen == SE_SCREEN_START);
    float barH = title ? START_BAR : TOP_H;
    float x;
    int i;
    if (!title) se_fill(d, (SeRect){ 0, 0, L_W, barH }, C_BG1);
    se_hline(d, 0, L_W, barH - 1, title ? se_alpha(C_LINE_HI, 70) : C_LINE);

    topbar_brand(d, ui, g, barH);
    x = 48.0f + (float)se_text_width("SIGNAL ENGINEER", 2) + 16.0f;
    if (!title) {
        se_vline(d, x, barH * 0.22f, barH * 0.78f, C_LINE);
        x += 14.0f;
        se_text(d, section_title(g), x, floorf((barH - (float)se_text_height(1)) * 0.5f), 1, C_DIM);
    }

    /* Right side: build tag and the ☰ game menu of the web menubar. */
    {
        SeRect menu = { L_W - 40.0f, floorf((barH - 30.0f) * 0.5f), 30, 30 };
        int hover = se_ui_hover(ui, menu);
        se_text_right(d, "C99 · SDL3", menu.x - 14.0f, floorf(barH * 0.5f - 5.0f), 1, C_FAINT);
        se_fill(d, menu, hover ? C_BG3 : C_BG2);
        se_frame(d, menu, hover ? C_ACCENT : C_LINE, 1.0f);
        for (i = 0; i < 3; ++i)
            se_fill(d, (SeRect){ menu.x + 8, menu.y + 9 + (float)i * 5, 14, 2 }, C_TXT);
        if (se_ui_take_click(ui, menu))
            g->overlay = (g->overlay == SE_OVERLAY_GAME) ? SE_OVERLAY_NONE : SE_OVERLAY_GAME;
    }
}

/* -------------------------------------------------------------- start view */

static void stars_text(char *buf, size_t size, int stars)
{
    int i, n = 0;
    for (i = 0; i < 3; ++i) {
        const char *s = i < stars ? "★" : "☆";
        n += snprintf(buf + n, (size_t)(size - (size_t)n), "%s", s);
        if (n >= (int)size - 1) break;
    }
}

/* Shrink a label until it fits: the same rule the widgets use. */
static int fit_text(const char *s, float w, float pad, int preferred)
{
    int sc = preferred;
    if (!s) return 1;
    while (sc > 1 && (float)se_text_width(s, sc) + pad > w) sc--;
    return sc;
}

/* -------------------------------------------------- title-menu widgets */

/* Web .st-menu-button: a full-width bar of the four-entry title menu. */
static int st_menu_button(SeUi *ui, SeRect r, const char *label, int enabled, int primary)
{
    SeDraw *d = ui->d;
    int hover = enabled && se_ui_hover(ui, r);
    int clicked = enabled && se_ui_take_click(ui, r);
    SeColor fill = primary ? (hover ? C_ACCENT_HI : C_ACCENT) : (hover ? C_BG3 : C_BG2);
    SeColor fg = primary ? C_BG1 : (enabled ? (hover ? C_ACCENT_HI : C_ACCENT) : C_FAINT);
    int scale = fit_text(label, r.w, 24.0f, 2);

    se_fill(d, r, fill);
    se_frame(d, r, primary ? fill : (hover ? C_ACCENT : C_LINE), 1.0f);
    if (!primary) se_fill(d, (SeRect){ r.x + 1, r.y + 1, r.w - 2, 1 }, se_alpha(C_LINE_HI, 70));
    se_text_centered(d, label, r.x + r.w * 0.5f,
                     r.y + floorf((r.h - (float)se_text_height(scale)) * 0.5f), scale, fg);
    return clicked;
}

/* Framed column of the title menu, as #start-main-menu in the web build. */
static void st_menu_frame(SeDraw *d, SeRect r)
{
    se_fill(d, r, se_alpha(C_BG1, 246));
    se_frame(d, r, C_LINE, 1.0f);
    se_fill(d, (SeRect){ r.x + 1, r.y + 1, r.w - 2, 1 }, se_alpha(C_LINE_HI, 120));
}

/* Web .st-shift card: index and stars, mission title, best result. */
static int st_shift_card(SeUi *ui, SeRect r, int index, int stars, const char *title, const char *note,
                         int next)
{
    SeDraw *d = ui->d;
    char head[32];
    int hover = se_ui_hover(ui, r);
    int clicked = se_ui_take_click(ui, r);
    snprintf(head, sizeof(head), "0%d · %s%s%s", index + 1, stars > 0 ? "★" : "☆",
             stars > 1 ? "★" : "☆", stars > 2 ? "★" : "☆");
    se_fill(d, r, hover ? C_BG3 : C_BG2);
    se_frame(d, r, hover ? C_LINE_HI : C_LINE, 1.0f);
    if (stars >= 3) se_fill(d, (SeRect){ r.x, r.y, 3, r.h }, C_OK);
    if (next) se_fill(d, (SeRect){ r.x + 1, r.y + r.h - 3, r.w - 2, 2 }, C_ACCENT);
    se_text(d, head, r.x + 10, r.y + 6, 1, stars > 0 ? C_GOLD : C_FAINT);
    se_text(d, title, r.x + 10, r.y + 20, 2, C_TXT);
    if (note) {
        /* Long tags (shift 3) would run past the card edge: clip, don't shrink. */
        se_clip(d, (SeRect){ r.x + 8, r.y + 30, r.w - 16, 24 });
        se_text(d, note, r.x + 10, r.y + 39, 1, C_FAINT);
        se_clip_off(d);
    }
    return clicked;
}

static void st_menu_heading(SeDraw *d, SeRect r, const char *text)
{
    se_text(d, text, r.x, r.y, 1, C_ACCENT);
    se_text_right(d, "ESC · НАЗАД", r.x + r.w, r.y, 1, C_FAINT);
}


/* Caption above the hero title: a 22x2 accent bar plus tracked caps. */
static void start_eyebrow(SeDraw *d, float x, float y, const char *text)
{
    se_fill(d, (SeRect){ x, y + 3, 22, 2 }, C_ACCENT);
    se_text(d, text, x + 32, y - 4, 1, C_ACCENT);
}

/* Right-hand analyzer of the web menu: live spectrum, band chips, big readout. */
static void start_analyzer(SeDraw *d, SeUi *ui, SeGame *g, SeRect r)
{
    SeSpectrum *sp = &g->spectrum;
    char buf[96];
    float chipsY, chipW, readY;
    int i;

    se_fill(d, r, se_alpha(C_BG1, 238));
    se_frame(d, r, C_LINE, 1.0f);
    se_fill(d, (SeRect){ r.x + 1, r.y + 1, r.w - 2, 1 }, se_alpha(C_LINE_HI, 140));

    se_text(d, "АНАЛИЗАТОР ЭФИРА", r.x + 16, r.y + 16, 2, C_TXT);
    se_fill(d, (SeRect){ r.x + 16, r.y + 42, 6, 6 }, C_OK);
    se_text(d, "ЭФИР ЖИВОЙ · УЧЕБНАЯ МОДЕЛЬ", r.x + 28, r.y + 40, 1, C_OK);

    se_scene_meter(d, sp, (SeRect){ r.x + 12, r.y + 58, r.w - 24, 172 });

    chipsY = r.y + 246;
    chipW = (r.w - 24.0f - 12.0f) / 3.0f;
    for (i = 0; i < SE_SDR_BANDS; ++i) {
        int band = SE_SDR_CHIP_BANDS[i];
        int locked = !se_spectrum_band_unlocked(band, g->progress.dampsUnlocked);
        SeRect chip = { r.x + 12 + (float)(i % 3) * (chipW + 6.0f),
                        chipsY + (float)(i / 3) * 42.0f, chipW, 36 };
        if (se_ui_chip(ui, chip, se_spectrum_chip_label(i), sp->band == band, !locked))
            se_spectrum_tune(sp, band);
        if (locked)
            se_fill(d, (SeRect){ chip.x + chip.w - 10, chip.y + 9, 4, 6 }, C_WARN);
    }

    readY = chipsY + 86.0f;
    se_hline(d, r.x + 12, r.x + r.w - 12, readY, C_LINE_SOFT);
    se_text(d, "ЧАСТОТА", r.x + 14, readY + 12, 1, C_FAINT);
    {
        const char *freq = se_fmt_freq(buf, sizeof(buf), sp->vfoMHz);
        int fw = se_text_width(freq, 4);
        se_text(d, freq, r.x + 14, readY + 26, 4, C_BRIGHT);
        se_text(d, "МГц", r.x + 16 + (float)fw, readY + 42, 2, C_FAINT);
    }
    se_text_right(d, se_fmt_db1(buf, sizeof(buf), sp->snrDb), r.x + r.w - 16, readY + 34, 2,
                  sp->snrDb > 10.0f ? C_OK : C_DIM);
    se_text_right(d, "СИГНАЛ / ШУМ", r.x + r.w - 16, readY + 12, 1, C_FAINT);
}

void se_view_start(SeDraw *d, SeUi *ui, SeGame *g)
{
    SeRect area = { 0, START_BAR, L_W, L_H - START_BAR };
    float cw = L_W - 2.0f * START_PAD;
    float x0, leftW, rightX, rightW, y;
    char buf[160];
    int i, next = SE_SHIFT_COUNT, shiftsDone = 0, stars = 0;

    if (cw > START_MAXW) cw = START_MAXW;
    x0 = floorf((L_W - cw) * 0.5f);
    rightW = 452;
    leftW = cw - rightW - 58.0f;
    rightX = x0 + leftW + 58.0f;

    for (i = 0; i < SE_SHIFT_COUNT; ++i) {
        if (g->progress.stars[i] > 0) shiftsDone++;
        stars += g->progress.stars[i];
        if (next == SE_SHIFT_COUNT && g->progress.stars[i] == 0) next = i;
    }

    /* The web title screen backdrop: landscape photo, waterfall over the sky,
     * foreground bushes and the grid -- all in app/backdrop.c. */
    se_backdrop_draw(d, (SeRect){ 0, 0, L_W, L_H });

    /* ------------------------------------------------------------ hero */
    y = area.y + 38;
    start_eyebrow(d, x0, y, next < SE_SHIFT_COUNT ? SE_MISSIONS[next].code
                                                 : "СМЕНЫ ПРОЙДЕНЫ · СВОБОДНЫЙ ЭФИР");
    y += 26;
    se_text(d, "SIGNAL ENGINEER", x0, y, 6, C_BRIGHT);
    y += (float)se_text_height(6) + 26;

    /* Title menu, mirroring #start-main-menu / #start-play-options of the web:
     * a framed column whose first entry opens the play submenu. */
    {
        float mw = 372.0f;
        float bx = x0 + 10.0f;
        float bw = mw - 20.0f;
        float h;

        if (g->menuStep == SE_MENU_MAIN) {
            h = 20.0f + 4.0f * 44.0f + 3.0f * 7.0f;
            st_menu_frame(d, (SeRect){ x0, y, mw, h });
            if (st_menu_button(ui, (SeRect){ bx, y + 10, bw, 44 }, "Играть", 1, 0))
                g->menuStep = SE_MENU_PLAY;
            if (st_menu_button(ui, (SeRect){ bx, y + 61, bw, 44 }, "Настройки", 1, 0))
                g->overlay = SE_OVERLAY_SETTINGS;
            if (st_menu_button(ui, (SeRect){ bx, y + 112, bw, 44 }, "О проекте", 1, 0))
                g->screen = SE_SCREEN_PROJECT;
            if (st_menu_button(ui, (SeRect){ bx, y + 163, bw, 44 }, "Выход", 1, 0))
                g->overlay = SE_OVERLAY_QUIT;
        } else if (g->menuStep == SE_MENU_PLAY) {
            h = 20.0f + 5.0f * 44.0f + 4.0f * 7.0f + 22.0f;
            st_menu_frame(d, (SeRect){ x0, y, mw, h });
            st_menu_heading(d, (SeRect){ bx, y + 10, bw, 12 }, "ИГРАТЬ");
            if (st_menu_button(ui, (SeRect){ bx, y + 32, bw, 44 }, "Продолжить", g->session, 0))
                g->screen = SE_SCREEN_GAME;
            if (st_menu_button(ui, (SeRect){ bx, y + 83, bw, 44 }, "Новая игра", 1, 0))
                g->menuStep = SE_MENU_NEW;
            if (st_menu_button(ui, (SeRect){ bx, y + 134, bw, 44 }, "Загрузить", 1, 0)) {
                if (g->savePath[0] && se_game_load(g))
                    se_game_log(g, SE_LOG_OK, "Прогресс прочитан из файла сохранения.");
                else
                    se_game_log(g, SE_LOG_WARN, "Файла сохранения нет — играем с чистого прогресса.");
            }
            if (st_menu_button(ui, (SeRect){ bx, y + 185, bw, 44 }, "Обучение", 1, 0))
                g->screen = SE_SCREEN_TRAINING;
            if (st_menu_button(ui, (SeRect){ bx, y + 236, bw, 44 }, "Назад", 1, 0))
                g->menuStep = SE_MENU_MAIN;
        } else {
            float by = y + 32.0f;
            h = 32.0f + 44.0f + 51.0f + 2.0f * 63.0f + 63.0f + 51.0f + 10.0f;
            st_menu_frame(d, (SeRect){ x0, y, mw, h });
            st_menu_heading(d, (SeRect){ bx, y + 10, bw, 12 }, "НОВАЯ ИГРА");
            if (next >= SE_SHIFT_COUNT)
                snprintf(buf, sizeof(buf), "▶ ИГРАТЬ · ПЕСОЧНИЦА");
            else
                snprintf(buf, sizeof(buf), "▶ %s ОБУЧЕНИЕ · УРОВЕНЬ 0%d",
                         shiftsDone ? "ПРОДОЛЖИТЬ" : "НАЧАТЬ", next + 1);
            if (st_menu_button(ui, (SeRect){ bx, by, bw, 44 }, buf, 1, 1)) {
                if (next >= SE_SHIFT_COUNT) se_game_start(g, SE_MODE_SANDBOX);
                else se_game_start(g, (SeMode)next);
            }
            by += 51.0f;
            for (i = 0; i < SE_SHIFT_COUNT; ++i) {
                int st = g->progress.stars[i];
                if (g->progress.best[i] > 0.0f)
                    snprintf(buf, sizeof(buf), "лучший %.0f б.", (double)g->progress.best[i]);
                else
                    snprintf(buf, sizeof(buf), "%s", SE_MISSIONS[i].tags);
                if (st_shift_card(ui, (SeRect){ bx, by, bw, 56 }, i, st, SE_MISSIONS[i].title, buf,
                                  i == next))
                    se_game_start(g, (SeMode)i);
                by += 63.0f;
            }
            if (st_menu_button(ui, (SeRect){ bx, by, bw, 44 }, "Песочница · конструктор", 1, 0))
                se_game_start(g, SE_MODE_SANDBOX);
            by += 51.0f;
            if (st_menu_button(ui, (SeRect){ bx, by, bw, 44 }, "Назад", 1, 0))
                g->menuStep = SE_MENU_PLAY;
            by += 51.0f;
            (void)by;
        }
        y += h + 18.0f;
    }

    {
        float span = (float)se_text_width("СМЕНЫ 0/3 · ЗВЁЗД 0/9 · АРХИВ D-AMPS: ЗАКРЫТ", 1);
        (void)span;
        snprintf(buf, sizeof(buf), "СМЕНЫ %d/3 · ЗВЁЗД %d/9 · АРХИВ D-AMPS: %s", shiftsDone, stars,
                 g->progress.dampsUnlocked ? "ОТКРЫТ" : "ЗАКРЫТ");
        se_text(d, buf, x0, y, 1, g->progress.dampsUnlocked ? C_ACCENT : C_DIM);
        se_text(d, "МЫШЬ ИЛИ ПАЛЕЦ · ESC НАЗАД · M ЗВУК · F11 ЭКРАН · H ПОДСКАЗКА", x0, y + 16, 1,
                C_FAINT);
    }

    /* Briefing of the shift that is next in line: goal and coach line. */
    {
        const SeMissionInfo *m = next < SE_SHIFT_COUNT ? &SE_MISSIONS[next] : &SANDBOX_INFO;
        /* Anchored to the footer: the menu column stays top-aligned. */
        SeRect brief = { x0, L_H - 58.0f - 104.0f, cw, 104 };
        se_fill(d, brief, se_alpha(C_BG1, 210));
        se_frame(d, brief, C_LINE, 1.0f);
        se_fill(d, (SeRect){ brief.x, brief.y, 3, brief.h }, C_ACCENT);
        se_text(d, m->code, brief.x + 18, brief.y + 14, 1, C_ACCENT);
        se_text(d, m->title, brief.x + 18, brief.y + 30, 3, C_TXT);
        se_text(d, m->goal, brief.x + 18, brief.y + 62, 2, C_DIM);
        se_text_box(d, m->hint, (SeRect){ brief.x + 18, brief.y + 83, brief.w - 36, 16 }, 1,
                    C_FAINT, 0, NULL);
    }

    /* ------------------------------------------------------ analyzer */
    {
        SeRect panel = { rightX, area.y + 38, rightW, 410 };
        start_analyzer(d, ui, g, panel);
        snprintf(buf, sizeof(buf), "ИСПЫТАТЬ %s НА КАРТЕ ▸", SE_BANDS[g->spectrum.band].label);
        if (se_ui_primary(ui, (SeRect){ rightX, panel.y + panel.h + 14, rightW, 46 }, buf, 1)) {
            se_game_start(g, SE_MODE_M2);
            se_game_log(g, SE_LOG_INFO, "Стенд: %s. Проверь, как формат держит дальность и ёмкость.",
                        SE_BANDS[g->spectrum.band].label);
        }
        se_text_box(d, "ЭФИР НА ЭКРАНЕ — УЧЕБНАЯ СИМУЛЯЦИЯ ПО ВАШИМ СТАНЦИЯМ, А НЕ ЗАПИСЬ РЕАЛЬНОГО ОПЕРАТОРА.",
                    (SeRect){ rightX, panel.y + panel.h + 72, rightW, 40 }, 1, C_FAINT, 0, NULL);
    }

    /* --------------------------------------------------------- footer */
    {
        float fy = L_H - 42.0f;
        se_hline(d, 0, L_W, fy, C_LINE);
        se_text(d, "СПРАВКА · О ПРОЕКТЕ · AGPL-3.0-OR-LATER", START_PAD, fy + 14, 1, C_FAINT);
        snprintf(buf, sizeof(buf), "СМЕНЫ %d/3 · ЗВЁЗД %d/9 · АРХИВ D-AMPS: %s", shiftsDone, stars,
                 g->progress.dampsUnlocked ? "ОТКРЫТ" : "ЗАКРЫТ");
        se_text_right(d, buf, L_W - START_PAD, fy + 14, 1,
                      g->progress.dampsUnlocked ? C_ACCENT : C_FAINT);
    }
}

/* ------------------------------------------------------------ station dock */

static void station_editor(SeDraw *d, SeUi *ui, SeGame *g, SeRect r, SeStation *st, int sandbox)
{
    char buf[96];
    float y;
    float cw;

    se_fill(d, r, C_BG1);
    se_frame(d, r, C_LINE, 1.0f);
    se_fill(d, (SeRect){ r.x + 1, r.y + 1, r.w - 2, 28 }, C_HEAD);
    snprintf(buf, sizeof(buf), "БС%d · %s · %d Б.",
             (int)(st - (sandbox ? g->sb.stations : g->m2.stations) + 1),
             g->world.sites[st->site].name, se_rf_station_cost(st, &g->world));
    se_text(d, buf, r.x + 10, r.y + 9, 2, C_TXT);
    y = r.y + 34;

    /* Height. */
    se_text(d, "ОПОРА", r.x + 10, y + 6, 1, C_FAINT);
    cw = (r.w - 96) / 2.0f;
    if (se_ui_chip(ui, (SeRect){ r.x + 84, y, cw - 4, 24 }, "30 М", st->height == 30, 1))
        sandbox ? se_game_sandbox_edit(g, SE_EDIT_HEIGHT, 30) : se_game_m2_edit(g, SE_EDIT_HEIGHT, 30);
    if (se_ui_chip(ui, (SeRect){ r.x + 84 + cw, y, cw - 4, 24 }, "40 М", st->height == 40, 1))
        sandbox ? se_game_sandbox_edit(g, SE_EDIT_HEIGHT, 40) : se_game_m2_edit(g, SE_EDIT_HEIGHT, 40);
    y += 32;

    /* Tilt. */
    se_text(d, "НАКЛОН", r.x + 10, y + 6, 1, C_FAINT);
    cw = (r.w - 96) / 3.0f;
    for (int i = 0; i < 3; ++i) {
        int tilt = i == 0 ? 2 : (i == 1 ? 5 : 8);
        snprintf(buf, sizeof(buf), "%d°", tilt);
        if (se_ui_chip(ui, (SeRect){ r.x + 84 + (float)i * cw, y, cw - 4, 24 }, buf, st->tilt == tilt, 1))
            sandbox ? se_game_sandbox_edit(g, SE_EDIT_TILT, tilt) : se_game_m2_edit(g, SE_EDIT_TILT, tilt);
    }
    y += 32;

    /* Azimuth. */
    se_text(d, "АЗИМУТ", r.x + 10, y + 6, 1, C_FAINT);
    cw = (r.w - 96) / 3.0f;
    if (se_ui_chip(ui, (SeRect){ r.x + 84, y, cw - 4, 24 }, "−15°", 0, 1))
        sandbox ? se_game_sandbox_edit(g, SE_EDIT_AZIMUTH, -15) : se_game_m2_edit(g, SE_EDIT_AZIMUTH, -15);
    if (se_ui_chip(ui, (SeRect){ r.x + 84 + cw, y, cw - 4, 24 }, "К ДОМАМ", 0, 1)) {
        float bearing = se_world_bearing(st->x, st->y, g->world.pois[0].x, g->world.pois[0].y);
        int target = (int)(bearing / 15.0f + 0.5f) * 15 % 360;
        int delta = target - st->azimuth;
        while (delta < -7) delta += 360;
        while (delta > 7) delta -= 360;
        if (delta == 0) delta = 15;
        sandbox ? se_game_sandbox_edit(g, SE_EDIT_AZIMUTH, delta)
                : se_game_m2_edit(g, SE_EDIT_AZIMUTH, delta);
    }
    if (se_ui_chip(ui, (SeRect){ r.x + 84 + 2 * cw, y, cw - 4, 24 }, "+15°", 0, 1))
        sandbox ? se_game_sandbox_edit(g, SE_EDIT_AZIMUTH, 15) : se_game_m2_edit(g, SE_EDIT_AZIMUTH, 15);
    y += 32;

    /* Band: six chips in two rows. */
    se_text(d, "ДИАПАЗОН", r.x + 10, y + 6, 1, C_FAINT);
    cw = (r.w - 96) / 3.0f;
    for (int i = 0; i < SE_BAND_COUNT; ++i) {
        int col = i % 3;
        int row = i / 3;
        int locked = SE_BANDS[i].needsUnlock && !g->progress.dampsUnlocked;
        SeRect chip = { r.x + 84 + (float)col * cw, y + (float)row * 28, cw - 4, 24 };
        const char *label = i == 5 ? "800" : (i == 0 ? "900" : (i == 1 ? "1800" : (i == 2 ? "2100" : (i == 3 ? "2600" : "3500"))));
        if (se_ui_chip(ui, chip, label, st->band == i, !locked)) {
            sandbox ? se_game_sandbox_edit(g, SE_EDIT_BAND, i) : se_game_m2_edit(g, SE_EDIT_BAND, i);
        }
        if (locked) {
            se_fill(d, (SeRect){ chip.x + chip.w - 6, chip.y + 5, 3, 5 }, C_WARN);
            se_frame(d, chip, se_alpha(C_WARN, 120), 1.0f);
        }
    }
    y += 60;

    /* Power. */
    se_text(d, "МОЩНОСТЬ", r.x + 10, y + 6, 1, C_FAINT);
    cw = (r.w - 96) / 3.0f;
    for (int i = 0; i < 3; ++i) {
        int power = i == 0 ? 43 : (i == 1 ? 46 : 49);
        snprintf(buf, sizeof(buf), "%d", power);
        if (se_ui_chip(ui, (SeRect){ r.x + 84 + (float)i * cw, y, cw - 4, 24 }, buf, st->power == power, 1))
            sandbox ? se_game_sandbox_edit(g, SE_EDIT_POWER, power) : se_game_m2_edit(g, SE_EDIT_POWER, power);
    }
    y += 32;

    /* Transport. */
    se_text(d, "КАНАЛ", r.x + 10, y + 6, 1, C_FAINT);
    cw = (r.w - 96) / 4.0f;
    for (int i = 0; i < SE_TRANSPORT_COUNT; ++i) {
        const char *labels[4] = { "АВТО", "РРЛ", "ОПТИКА", "ОБХОД" };
        if (se_ui_chip(ui, (SeRect){ r.x + 84 + (float)i * cw, y, cw - 4, 24 }, labels[i],
                       st->transport == i, 1))
            sandbox ? se_game_sandbox_edit(g, SE_EDIT_TRANSPORT, i) : se_game_m2_edit(g, SE_EDIT_TRANSPORT, i);
    }
    y += 26;
    se_text_box(d, SE_BANDS[st->band].note, (SeRect){ r.x + 10, y, r.w - 20, 20 }, 1, C_FAINT, 0,
                NULL);
}

/* ------------------------------------------------------------------- docks */

static void log_panel(SeDraw *d, SeGame *g, SeRect r, int maxLines)
{
    int i, shown = 0;
    float bottom = r.y + r.h - 6.0f;
    se_fill(d, r, C_BG1);
    se_frame(d, r, C_LINE, 1.0f);
    se_fill(d, (SeRect){ r.x + 1, r.y + 1, r.w - 2, 22 }, C_HEAD);
    se_text(d, "ЖУРНАЛ РАДИООБМЕНА", r.x + 10, r.y + 8, 1, C_DIM);

    /* Newest entry at the bottom, older ones stack upwards and get cut off. */
    for (i = g->logCount - 1; i >= 0 && shown < maxLines; --i, ++shown) {
        SeTextLine tmp[16];
        int n = se_text_wrap(g->log[i].text, (int)(r.w - 20.0f), 1, tmp, 16);
        float h = (float)(n * se_line_height(1));
        if (bottom - h < r.y + 26.0f) break;
        se_fill(d, (SeRect){ r.x + 4, bottom - h, 2, h - 3 }, kind_color(g->log[i].kind));
        se_text_box(d, g->log[i].text, (SeRect){ r.x + 12, bottom - h, r.w - 20.0f, h - 2.0f }, 1,
                    kind_color(g->log[i].kind), 0.0f, NULL);
        bottom -= h + 4.0f;
    }
}

static void sdr_dock(SeDraw *d, SeUi *ui, SeGame *g, SeRect area)
{
    SeRect panel = { area.x, area.y, area.w, 520 };
    se_ui_panel(ui, panel, "РАДИОЭФИР · SDR", "УЧЕБНАЯ МОДЕЛЬ");
    se_scene_sdr(d, ui, g, (SeRect){ panel.x + 12, panel.y + 40, panel.w - 24, 470 });
}

static void knowledge_dock(SeDraw *d, SeUi *ui, SeGame *g, SeRect area)
{
    static const char *ids[] = { "bars", "bands", "sectors", "repeater", "rrl", "otdr" };
    static const char *labels[] = { "ПАЛОЧКИ БЕЗ СЕТИ", "ФОРМАТЫ БС", "СЕКТОРЫ", "РЕПИТЕР", "РРЛ", "OTDR" };
    int i;
    (void)d; /* the panel draws itself through the UI context */
    se_ui_panel(ui, area, "ПОЧЕМУ ТАК?", "СПРАВКА");
    for (i = 0; i < 6; ++i) {
        SeRect chip = { area.x + 10 + (float)(i % 2) * ((area.w - 30) / 2.0f),
                        area.y + 40 + (float)(i / 2) * 30, (area.w - 34) / 2.0f, 26 };
        if (se_ui_chip(ui, chip, labels[i], 0, 1)) {
            g->whyTopic = se_game_find_knowledge(ids[i]);
            g->knowledgeScroll = 0;
        }
    }
}

void se_view_console(SeDraw *d, SeUi *ui, SeGame *g)
{
    SeRect left = { 8, TOP_H + 10, 384, L_H - TOP_H - 46 };
    SeRect center = { 400, TOP_H + 10, 592, L_H - TOP_H - 46 };
    SeRect right = { 1000, TOP_H + 10, 432, L_H - TOP_H - 46 };
    SeRect scene, hint;
    const SeMissionInfo *info = current_info(g);
    char buf[128];

    page_bg(d, (SeRect){ 0, TOP_H, L_W, L_H - TOP_H });

    /* Left dock: SDR + knowledge. */
    sdr_dock(d, ui, g, left);
    knowledge_dock(d, ui, g, (SeRect){ left.x, left.y + 528, left.w, 128 });

    /* Center: tabs + scene + mentor hint. */
    {
        static const char *labels_m1[] = { "МАЧТА И ШКАФ", "КАРТА" };
        static const char *labels_m2[] = { "КАРТА", "ПРОФИЛЬ ЛУЧА" };
        static const char *labels_m3[] = { "КАРТА", "ПРИБОР" };
        const char *l0 = (g->mode == SE_MODE_M1) ? labels_m1[0] : labels_m2[0];
        const char *l1 = (g->mode == SE_MODE_M1) ? labels_m1[1]
                          : (g->mode == SE_MODE_M3 ? labels_m3[1] : labels_m2[1]);
        SeRect t0 = { center.x, center.y, (center.w - 6) / 2.0f, 32 };
        SeRect t1 = { center.x + (center.w + 6) / 2.0f, center.y, (center.w - 6) / 2.0f, 32 };
        if (se_ui_chip(ui, t0, l0, g->tab == 0, 1)) g->tab = 0;
        if (se_ui_chip(ui, t1, l1, g->tab == 1, 1)) g->tab = 1;
        se_text_right(d, se_game_mode_code(g), center.x + center.w, center.y + 38, 1, C_FAINT);
    }
    scene = (SeRect){ center.x, center.y + 48, center.w, center.h - 48 - 76 };
    if (g->tab == 0) {
        if (g->mode == SE_MODE_M1) se_scene_mast(d, ui, g, scene);
        else se_scene_map(d, ui, g, scene);
    } else {
        if (g->mode == SE_MODE_M3 && g->m3.current == 0) se_scene_sdr(d, ui, g, scene);
        else se_scene_profile(d, ui, g, scene);
    }
    se_frame(d, scene, C_LINE, 1.0f);

    /* Mentor hint strip. */
    hint = (SeRect){ center.x, center.y + center.h - 82, center.w, 82 };
    se_fill(d, hint, C_BG1);
    se_frame(d, hint, C_LINE, 1.0f);
    se_fill(d, (SeRect){ hint.x, hint.y + 1, 3, hint.h - 2 }, C_ACCENT);
    se_text(d, "ТИМУР · НАСТАВНИК", hint.x + 12, hint.y + 8, 1, C_ACCENT);
    {
        const char *text = (g->hintLevel > 0) ? info->hint : info->coach;
        se_text_box(d, text, (SeRect){ hint.x + 12, hint.y + 22, hint.w - 122, 56 }, 1, C_DIM, 0, NULL);
    }
    if (se_ui_chip(ui, (SeRect){ hint.x + hint.w - 104, hint.y + 24, 92, 26 }, g->hintLevel ? "ПОДСКАЗКА ✓" : "ПОДСКАЗКА", g->hintLevel > 0, 1)) {
        g->hintLevel = g->hintLevel ? 0 : 1;
    }

    /* Right dock. */
    {
        SeRect head = { right.x, right.y, right.w, 132 };
        se_fill(d, head, C_BG1);
        se_frame(d, head, C_LINE, 1.0f);
        se_fill(d, (SeRect){ head.x + 1, head.y + 1, head.w - 2, 3 }, C_ACCENT);
        se_text(d, info->code, head.x + 12, head.y + 10, 1, C_ACCENT);
        se_text_box(d, info->title, (SeRect){ head.x + 12, head.y + 24, head.w - 24, 40 }, 2, C_TXT, 0, NULL);
        se_text_box(d, info->goal, (SeRect){ head.x + 12, head.y + 68, head.w - 24, 56 }, 1, C_DIM, 0, NULL);
        (void)buf;
    }

    if (g->mode == SE_MODE_M1) {
        SeRect nodes = { right.x, right.y + 140, right.w, 32 + 6 * 42 };
        SeRect links = { right.x, right.y + 140 + nodes.h + 8, right.w, 32 + 4 * 38 };
        SeRect button = { right.x, right.y + right.h - 160, right.w, 48 };
        SeRect log = { right.x, right.y + right.h - 104, right.w, 104 };
        int i;
        se_ui_panel(ui, nodes, "УЗЛЫ НА ПЛОЩАДКЕ", "6");
        for (i = 0; i < SE_NODE_COUNT; ++i) {
            SeRect card = { nodes.x + 8, nodes.y + 38 + (float)i * 42, nodes.w - 16, 38 };
            char num[8];
            snprintf(num, sizeof(num), "%d", i + 1);
            if (se_ui_card(ui, card, SE_M1_NODES[i].name, SE_M1_NODES[i].sub,
                           g->m1.nodes[i] ? 1 : 0, g->m1.nodes[i] ? "✓" : num)) {
                se_game_m1_install(g, i);
            }
        }
        se_ui_panel(ui, links, "ЗВЕНЬЯ", "4");
        for (i = 0; i < SE_LINK_COUNT; ++i) {
            SeRect card = { links.x + 8, links.y + 38 + (float)i * 38, links.w - 16, 34 };
            if (se_ui_card(ui, card, SE_M1_LINKS[i].name, SE_M1_LINKS[i].loss,
                           g->m1.links[i] ? 1 : 0, g->m1.links[i] ? "✓" : "○")) {
                se_game_m1_link(g, i);
            }
        }
        if (se_ui_primary(ui, button, "ПРОВЕРИТЬ И ВКЛЮЧИТЬ", 1)) {
            se_game_m1_check(g);
        }
        log_panel(d, g, log, 4);
    } else if (g->mode == SE_MODE_M2) {
        SeRect metrics = { right.x, right.y + 140, right.w, 88 };
        SeRect editor = { right.x, right.y + 236, right.w, 314 };
        SeRect sites = { right.x, editor.y + editor.h + 8, right.w, 64 };
        SeRect button = { right.x, right.y + right.h - 156, right.w, 48 };
        SeRect log = { right.x, right.y + right.h - 100, right.w, 100 };
        const SeEval *e = &g->eval;
        char cov[16], qual[16], budget[24], cap[40];
        se_fill(d, metrics, C_BG1);
        se_frame(d, metrics, C_LINE, 1.0f);
        se_ui_stat(ui, (SeRect){ metrics.x + 10, metrics.y + 8, 130, 50 }, "ПОКРЫТИЕ",
                   se_fmt_pct(cov, sizeof(cov), e->coverage), e->coverage >= 0.9f ? C_OK : C_WARN);
        se_ui_stat(ui, (SeRect){ metrics.x + 148, metrics.y + 8, 130, 50 }, "КАЧЕСТВО",
                   se_fmt_pct(qual, sizeof(qual), e->quality), e->quality >= 0.85f ? C_OK : C_WARN);
        se_ui_stat(ui, (SeRect){ metrics.x + 286, metrics.y + 8, 136, 50 }, "СМЕТА",
                   se_fmt_int(budget, sizeof(budget), se_game_m2_cost(g)), C_DIM);
        snprintf(cap, sizeof(cap), "ТРАФИК %.0f / %.0f МБИТ/С", (double)e->offeredMbps, (double)e->capacityMbps);
        se_text(d, cap, metrics.x + 10, metrics.y + 66, 1, C_FAINT);
        se_text_right(d, "ШКОЛА", metrics.x + metrics.w - 10, metrics.y + 66, 1,
                      e->schoolOnline ? C_OK : C_ERR);
        se_text_right(d, "ФАП", metrics.x + metrics.w - 70, metrics.y + 66, 1,
                      e->fapOnline ? C_OK : C_ERR);

        se_ui_panel(ui, editor, "КАТЕГОРИИ СТАНЦИИ", g->m2.count > 0 ? "4" : "—");
        if (g->m2.selected >= 0 && g->m2.selected < g->m2.count) {
            station_editor(d, ui, g, (SeRect){ editor.x + 1, editor.y + 32, editor.w - 2, editor.h - 33 },
                           &g->m2.stations[g->m2.selected], 0);
        } else {
            se_text_box(d, "Выбери БС на карте или поставь новую:", (SeRect){ editor.x + 12, editor.y + 44, editor.w - 24, 34 }, 2, C_DIM, 0, NULL);
            se_text(d, "Нажми «+» на сопке или чип площадки ниже.", editor.x + 12, editor.y + 88, 1, C_FAINT);
            se_text(d, "Смета 100 б. Сосновая и Восточная — 67 б.", editor.x + 12, editor.y + 102, 1, C_FAINT);
        }
        /* Site chips for placement. */
        {
            int i;
            float cw = (sites.w - 20) / 6.0f;
            se_text(d, "ПОСТАВИТЬ БС", sites.x, sites.y, 1, C_FAINT);
            for (i = 0; i < g->world.siteCount; ++i) {
                SeRect chip = { sites.x + (float)i * cw, sites.y + 14, cw - 3, 26 };
                if (se_ui_chip(ui, chip, site_short(&g->world.sites[i]), 0, 1)) se_game_m2_place(g, i);
            }
        }
        if (se_ui_primary(ui, button, "ПРОВЕРИТЬ И ВКЛЮЧИТЬ", 1)) se_game_m2_check(g);
        log_panel(d, g, log, 4);
    } else if (g->mode == SE_MODE_M3) {
        const SeM3Case *c = &SE_M3_CASES[g->m3.current < 3 ? g->m3.current : 2];
        SeRect caseBox = { right.x, right.y + 140, right.w, 156 };
        SeRect instrument = { right.x, right.y + 304, right.w, 40 };
        SeRect actions = { right.x, right.y + 352, right.w, 232 };
        SeRect status = { right.x, right.y + 592, right.w, 62 };
        SeRect log = { right.x, right.y + right.h - 150, right.w, 150 };
        int i;

        se_fill(d, caseBox, C_BG1);
        se_frame(d, caseBox, C_LINE, 1.0f);
        se_fill(d, (SeRect){ caseBox.x, caseBox.y, 3, caseBox.h }, C_WARN);
        se_text(d, c->code, caseBox.x + 12, caseBox.y + 10, 1, C_WARN);
        se_text_box(d, c->title, (SeRect){ caseBox.x + 12, caseBox.y + 24, caseBox.w - 24, 40 }, 2,
                    C_TXT, 0, NULL);
        se_text_box(d, c->clue, (SeRect){ caseBox.x + 12, caseBox.y + 70, caseBox.w - 24, 78 }, 1,
                    C_DIM, 0, NULL);

        if (se_ui_button(ui, instrument,
                         g->m3.inspected[g->m3.current] ? "ПРИБОР СНЯТ ✓" : c->inspectLabel,
                         !g->m3.inspected[g->m3.current])) {
            se_game_m3_inspect(g);
        }
        for (i = 0; i < c->actionCount; ++i) {
            SeRect card = { actions.x, actions.y + (float)i * 58, actions.w, 52 };
            char num[8];
            snprintf(num, sizeof(num), "%d", i + 1);
            if (se_ui_card(ui, card, c->actions[i].label, NULL, 0, num)) {
                se_game_m3_action(g, i);
            }
        }
        {
            SeRect st = status;
            se_fill(d, st, C_BG1);
            se_frame(d, st, C_LINE_SOFT, 1.0f);
            char mbuf[80];
            snprintf(mbuf, sizeof(mbuf), "ДЕЛА %d/3 · ОШИБКИ %d · БАЛЛ %.0f",
                     g->m3.solved[0] + g->m3.solved[1] + g->m3.solved[2], g->m3.mistakes,
                     (double)se_clampf(100.0f - 10.0f * (float)g->m3.mistakes, 55.0f, 100.0f));
            se_text(d, mbuf, st.x + 10, st.y + 10, 1, C_TXT);
            se_text(d, "СНАЧАЛА ИНСТРУМЕНТ, ПОТОМ ОДНО ДЕЙСТВИЕ", st.x + 10, st.y + 26, 1, C_FAINT);
            se_text(d, "ОДНА ОШИБКА = −10 БАЛЛОВ", st.x + 10, st.y + 40, 1, C_FAINT);
        }
        log_panel(d, g, log, 5);
    } else {
        /* Sandbox: station editor + experiments panel. */
        SeRect tabs = { right.x, right.y + 140, right.w, 30 };
        SeRect editor = { right.x, right.y + 178, right.w, 300 };
        SeRect presets = { right.x, right.y + 486, right.w, 66 };
        SeRect load = { right.x, right.y + 558, right.w, 34 };
        SeRect log = { right.x, right.y + right.h - 118, right.w, 118 };
        static int sandboxTab = 0;
        char sbuf[96];
        if (se_ui_chip(ui, (SeRect){ tabs.x, tabs.y, (tabs.w - 6) / 2.0f, 28 }, "СТАНЦИЯ", sandboxTab == 0, 1)) sandboxTab = 0;
        if (se_ui_chip(ui, (SeRect){ tabs.x + (tabs.w + 6) / 2.0f, tabs.y, (tabs.w - 6) / 2.0f, 28 }, "ОПЫТЫ", sandboxTab == 1, 1)) sandboxTab = 1;

        if (sandboxTab == 0) {
            se_ui_panel(ui, editor, "КАТЕГОРИИ СТАНЦИИ", "СМЕТА");
            if (g->sb.selected >= 0 && g->sb.selected < g->sb.count) {
                station_editor(d, ui, g, (SeRect){ editor.x + 1, editor.y + 32, editor.w - 2, editor.h - 33 },
                               &g->sb.stations[g->sb.selected], 1);
            } else {
                se_text_box(d, "Выбери станцию на карте или поставь новую:",
                            (SeRect){ editor.x + 12, editor.y + 44, editor.w - 24, 34 }, 2, C_DIM, 0, NULL);
                se_text(d, "«+» на сопке или чип площадки ниже.", editor.x + 12, editor.y + 88, 1, C_FAINT);
                {
                    SeRect steps = { editor.x + 12, editor.y + 120, editor.w - 24, 150 };
                    se_dashed_rect(d, steps, C_LINE, 4.0f, 4.0f);
                    se_text(d, "КАК СОБРАТЬ СЕТЬ", steps.x + 12, steps.y + 12, 1, C_ACCENT);
                    se_text(d, "1. ЧИП ПЛОЩАДКИ — ПОСТАВИТЬ БС", steps.x + 12, steps.y + 34, 1, C_DIM);
                    se_text(d, "2. ВЫБРАТЬ БС НА КАРТЕ ИЛИ В СПИСКЕ", steps.x + 12, steps.y + 54, 1, C_DIM);
                    se_text(d, "3. НАСТРОИТЬ ВЫСОТУ, СЕКТОР, КАНАЛ", steps.x + 12, steps.y + 74, 1, C_DIM);
                    se_text(d, "4. ДОБАВИТЬ РЕПИТЕР В ПЕСОЧНИЦЕ", steps.x + 12, steps.y + 94, 1, C_DIM);
                    se_text(d, "5. СМОТРЕТЬ ПОКРЫТИЕ И КАЧЕСТВО", steps.x + 12, steps.y + 114, 1, C_DIM);
                }
            }
            {
                int i;
                float cw = (presets.w - 20) / 6.0f;
                se_text(d, "ПОСТАВИТЬ БС · ДО 6", presets.x, presets.y, 1, C_FAINT);
                for (i = 0; i < g->world.siteCount; ++i) {
                    SeRect chip = { presets.x + (float)i * cw, presets.y + 14, cw - 3, 26 };
                    if (se_ui_chip(ui, chip, site_short(&g->world.sites[i]), 0, 1)) se_game_sandbox_place(g, i);
                }
            }
            {
                float bw = (load.w - 16) / 3.0f;
                se_text(d, "ПРЕСЕТЫ", load.x, load.y - 14, 1, C_FAINT);
                if (se_ui_button(ui, (SeRect){ load.x, load.y, bw, 32 }, "2 БС", 1)) se_game_sandbox_reset(g, 0);
                if (se_ui_button(ui, (SeRect){ load.x + bw + 8, load.y, bw, 32 }, "ПУСТО", 1)) se_game_sandbox_reset(g, 1);
                if (se_ui_button(ui, (SeRect){ load.x + (bw + 8) * 2, load.y, bw, 32 }, "ГОРОД", 1)) se_game_sandbox_reset(g, 2);
            }
            snprintf(sbuf, sizeof(sbuf), "СПРАВОЧНАЯ СМЕТА: %d Б. · ТРАФИК %.0f%%",
                     se_game_m2_cost(g), (double)(g->sb.traffic * 100.0f));
            se_text(d, sbuf, right.x, right.y + 600, 1, C_FAINT);
        } else {
            SeRect panel = { editor.x, editor.y, editor.w, 380 };
            se_ui_panel(ui, panel, "НАГРУЗКА, ПОГОДА, ПОМЕХА", "LIVE");
            /* Traffic slider. */
            {
                SeRect s = { panel.x + 16, panel.y + 78, panel.w - 32, 18 };
                float traffic = g->sb.traffic;
                if (se_ui_slider(ui, s, &traffic, 0.5f, 2.0f, NULL)) se_game_sandbox_set_traffic(g, traffic);
                snprintf(sbuf, sizeof(sbuf), "ВЕЧЕРНИЙ ТРАФИК: %.0f%% · %.0f / %.0f МБИТ/С",
                         (double)(g->sb.traffic * 100.0f), (double)g->eval.offeredMbps,
                         (double)g->eval.capacityMbps);
                se_text(d, sbuf, panel.x + 16, panel.y + 44, 1, C_TXT);
            }
            /* Weather. */
            se_text(d, "ПОГОДА", panel.x + 16, panel.y + 112, 1, C_FAINT);
            if (se_ui_chip(ui, (SeRect){ panel.x + 110, panel.y + 106, 92, 26 }, "СУХО", g->sb.weather == 0, 1))
                se_game_sandbox_weather(g, 0);
            if (se_ui_chip(ui, (SeRect){ panel.x + 206, panel.y + 106, 92, 26 }, "ДОЖДЬ", g->sb.weather == 1, 1))
                se_game_sandbox_weather(g, 1);
            if (se_ui_chip(ui, (SeRect){ panel.x + 302, panel.y + 106, 110, 26 }, "МОКРЫЙ СНЕГ", g->sb.weather == 2, 1))
                se_game_sandbox_weather(g, 2);
            /* Repeater. */
            se_text(d, "«СЕРЫЙ» РЕПИТЕР", panel.x + 16, panel.y + 150, 1, C_FAINT);
            if (se_ui_chip(ui, (SeRect){ panel.x + 170, panel.y + 144, 90, 26 }, g->sb.repeater.active ? "ВКЛ" : "ВЫКЛ",
                           g->sb.repeater.active, 1)) {
                se_game_sandbox_repeater(g, !g->sb.repeater.active);
            }
            if (se_ui_chip(ui, (SeRect){ panel.x + 266, panel.y + 144, 76, 26 }, "1800", g->sb.repeater.band == SE_BAND_1800, 1))
                se_game_sandbox_repeater_band(g, SE_BAND_1800);
            if (se_ui_chip(ui, (SeRect){ panel.x + 346, panel.y + 144, 76, 26 }, "2600", g->sb.repeater.band == SE_BAND_2600, 1))
                se_game_sandbox_repeater_band(g, SE_BAND_2600);
            se_text(d, "МЕСТО", panel.x + 16, panel.y + 186, 1, C_FAINT);
            {
                static const char *spots[] = { "ЖК", "ШКОЛА", "ДАЧИ", "ФАП", "ЦЕНТР" };
                for (int i = 0; i < 5; ++i) {
                    if (se_ui_chip(ui, (SeRect){ panel.x + 80 + (float)i * 62, panel.y + 180, 58, 26 },
                                   spots[i], g->sb.repeaterSpot == i, 1)) {
                        se_game_sandbox_repeater_spot(g, i);
                    }
                }
            }
            /* Incidents. */
            se_text(d, "АВАРИИ НА ВЫБРАННОЙ БС", panel.x + 16, panel.y + 224, 1, C_FAINT);
            if (se_ui_button(ui, (SeRect){ panel.x + 16, panel.y + 238, 186, 32 }, "ПИТАНИЕ", 1))
                se_game_sandbox_incident(g, 0);
            if (se_ui_button(ui, (SeRect){ panel.x + 210, panel.y + 238, 186, 32 }, "ТРАНСПОРТ", 1))
                se_game_sandbox_incident(g, 1);
            if (se_ui_button(ui, (SeRect){ panel.x + 16, panel.y + 276, 380, 32 }, "СБРОСИТЬ АВАРИИ И АКБ", 1))
                se_game_sandbox_reset_incidents(g);
            se_text(d, "ПЕРЕНОС РЕПИТЕРА — ЧИПАМИ МЕСТА; СЕТКА ДО 6 БС", panel.x + 16, panel.y + 320, 1, C_FAINT);
            /* Save / load. */
            {
                SeRect saveBox = { panel.x, panel.y + 348, panel.w, 32 };
                (void)saveBox;
            }
            {
                float bw = (panel.w - 32) / 2.0f;
                if (se_ui_button(ui, (SeRect){ panel.x + 16, panel.y + 344, bw - 6, 32 }, "СОХРАНИТЬ РАСКЛАДКУ", 1)) {
                    if (se_game_save(g)) se_game_log(g, SE_LOG_OK, "Раскладка сохранена в %s", g->savePath);
                    else se_game_log(g, SE_LOG_ERR, "Не удалось сохранить раскладку.");
                }
                if (se_ui_button(ui, (SeRect){ panel.x + 26 + bw, panel.y + 344, bw - 6, 32 }, "ЗАГРУЗИТЬ", 1)) {
                    if (se_game_load(g)) se_game_log(g, SE_LOG_OK, "Раскладка загружена.");
                    else se_game_log(g, SE_LOG_ERR, "Сохранения нет или файл повреждён.");
                }
            }
        }
        log_panel(d, g, log, 5);
    }
}

/* ---------------------------------------------------------------- overlays */

static void screen_panel(SeDraw *d, SeRect panel, const char *kicker, const char *title,
                         const char *closeLabel)
{
    se_fill(d, panel, C_BG1);
    se_frame(d, panel, C_LINE_HI, 1.0f);
    se_fill(d, (SeRect){ panel.x + 1, panel.y + 1, panel.w - 2, 3 }, C_ACCENT);
    if (kicker) se_text(d, kicker, panel.x + 28, panel.y + 20, 1, C_ACCENT);
    if (title) {
        int sc = 4;
        while (sc > 2 && se_text_width(title, sc) > (int)panel.w - 260) sc--;
        se_text(d, title, panel.x + 28, panel.y + 38 + (sc == 4 ? 0.0f : 4.0f), sc, C_TXT);
    }
    if (closeLabel) se_text(d, closeLabel, panel.x + panel.w - 120, panel.y + 20, 1, C_FAINT);
}

/* Full-screen page: dim only the play area, the top bar keeps working. */
static void screen_shell(SeDraw *d, SeRect panel, const char *kicker, const char *title,
                         const char *closeLabel)
{
    se_fill(d, (SeRect){ 0, TOP_H, L_W, L_H - TOP_H }, se_alpha(C_BLACK, 140));
    screen_panel(d, panel, kicker, title, closeLabel);
}

void se_view_missions(SeDraw *d, SeUi *ui, SeGame *g)
{
    SeRect panel = { 120, 90, 1200, 640 };
    int i;
    char buf[96];
    screen_shell(d, panel, "КАМПАНИЯ", "СМЕНЫ", "ESC — ЗАКРЫТЬ");
    for (i = 0; i < SE_SHIFT_COUNT; ++i) {
        SeRect card = { panel.x + 28, panel.y + 100 + (float)i * 154, 700, 140 };
        const SeMissionInfo *m = &SE_MISSIONS[i];
        int stars = g->progress.stars[i];
        se_fill(d, card, C_BG2);
        se_frame(d, card, stars > 0 ? C_OK : C_LINE, 1.0f);
        se_text(d, m->code, card.x + 14, card.y + 12, 1, C_FAINT);
        se_text(d, m->title, card.x + 14, card.y + 28, 3, C_TXT);
        se_text_box(d, m->goal, (SeRect){ card.x + 14, card.y + 62, card.w - 28, 40 }, 1, C_DIM, 0, NULL);
        se_text(d, m->role, card.x + 14, card.y + 104, 1, C_FAINT);
        {
            char st[16];
            stars_text(st, sizeof(st), stars);
            se_text(d, st, card.x + card.w - 110, card.y + 16, 3,
                    stars > 0 ? C_GOLD : C_FAINT);
            snprintf(buf, sizeof(buf), "РЕКОРД %.0f", (double)g->progress.best[i]);
            se_text_right(d, buf, card.x + card.w - 14, card.y + 54, 1, C_DIM);
        }
        if (se_ui_button(ui, (SeRect){ card.x + card.w - 150, card.y + 80, 136, 40 },
                         stars > 0 ? "ПОВТОРИТЬ ▸" : "НАЧАТЬ ▸", 1)) {
            se_game_start(g, (SeMode)i);
        }
    }
    {
        SeRect side = { panel.x + 750, panel.y + 100, 420, 300 };
        se_fill(d, side, C_BG2);
        se_frame(d, side, C_LINE, 1.0f);
        se_text(d, "ПЕСОЧНИЦА", side.x + 16, side.y + 14, 2, C_TXT);
        se_text_box(d, SANDBOX_INFO.desc, (SeRect){ side.x + 16, side.y + 40, side.w - 32, 120 }, 1,
                    C_DIM, 0, NULL);
        if (se_ui_button(ui, (SeRect){ side.x + 16, side.y + 170, side.w - 32, 40 }, "▧ ОТКРЫТЬ ПОЛИГОН", 1))
            se_game_start(g, SE_MODE_SANDBOX);
        snprintf(buf, sizeof(buf), "D-AMPS: %s", g->progress.dampsUnlocked ? "ОТКРЫТ" : "ЗАКРЫТ");
        se_text(d, buf, side.x + 16, side.y + 226, 2, g->progress.dampsUnlocked ? C_ACCENT : C_FAINT);
        se_text(d, "Открывается после 3/3 смен", side.x + 16, side.y + 252, 1, C_FAINT);
    }
    {
        SeRect side = { panel.x + 750, panel.y + 420, 420, 140 };
        se_fill(d, side, C_BG2);
        se_frame(d, side, C_LINE, 1.0f);
        se_text(d, "ПРОГРЕСС", side.x + 16, side.y + 14, 2, C_TXT);
        {
            int done = (g->progress.stars[0] > 0) + (g->progress.stars[1] > 0) + (g->progress.stars[2] > 0);
            int total = g->progress.stars[0] + g->progress.stars[1] + g->progress.stars[2];
            snprintf(buf, sizeof(buf), "СМЕНЫ %d/3 · ЗВЁЗДЫ %d/9", done, total);
            se_text(d, buf, side.x + 16, side.y + 44, 2, C_DIM);
        }
        if (se_ui_button(ui, (SeRect){ side.x + 16, side.y + 80, 180, 36 }, "СБРОСИТЬ ЗВЁЗДЫ", 1)) {
            se_game_reset_progress(g);
        }
        if (se_ui_button(ui, (SeRect){ side.x + 210, side.y + 80, 194, 36 }, "ОБУЧЕНИЕ ▸", 1))
            g->screen = SE_SCREEN_TRAINING;
    }
    if (se_ui_button(ui, (SeRect){ panel.x + panel.w - 160, panel.y + 20, 132, 34 }, "ЗАКРЫТЬ ▸", 1))
        g->screen = SE_SCREEN_START;
}

void se_view_debrief(SeDraw *d, SeUi *ui, SeGame *g)
{
    SeRect panel = { 260, 130, 920, 600 };
    char buf[128];
    int stars = 0;
    float score = 0.0f;
    const char *role = "";
    int i;

    if (g->mode == SE_MODE_M1) {
        stars = g->m1.stars;
        score = g->m1.score;
        role = SE_MISSIONS[0].role;
    } else if (g->mode == SE_MODE_M2) {
        stars = g->progress.stars[1];
        score = g->m2.score;
        role = SE_MISSIONS[1].role;
    } else {
        stars = g->m3.stars;
        score = g->m3.score;
        role = SE_MISSIONS[2].role;
    }

    se_fill(d, (SeRect){ 0, TOP_H, L_W, L_H - TOP_H }, se_alpha(C_BLACK, 150));
    se_fill(d, panel, C_BG1);
    se_frame(d, panel, C_LINE_HI, 1.0f);
    se_fill(d, (SeRect){ panel.x + 1, panel.y + 1, panel.w - 2, 3 }, C_ACCENT);
    se_text(d, "СМЕНА ЗАКРЫТА", panel.x + 32, panel.y + 26, 1, C_ACCENT);
    se_text(d, current_info(g)->title, panel.x + 32, panel.y + 44, 4, C_TXT);

    stars_text(buf, sizeof(buf), stars);
    se_text(d, buf, panel.x + 32, panel.y + 100, 6, C_GOLD);
    snprintf(buf, sizeof(buf), "%.0f Б.", (double)score);
    se_text(d, buf, panel.x + 300, panel.y + 96, 5, C_TXT);
    se_text(d, "БАЛЛ", panel.x + 300, panel.y + 140, 1, C_FAINT);

    {
        const char *text = "";
        if (g->mode == SE_MODE_M1) {
            text = "Ты собрал цепочку БС: опора, панели, RRH, шкаф с BBU, АКБ и радиомост. "
                   "Теперь сектор в эфире, а КСВ и RSL в норме.\n\nДальше — планирование сети "
                   "в посёлке.";
        } else if (g->mode == SE_MODE_M2) {
            text = "Сеть включена: покрытие и качество в цели, школа и ФАП онлайн. Помни: "
                   "ёмкость 1800 ~190 Мбит/с на станцию, а 2600/3500 добавляют полосу.\n\n"
                   "Следующая смена — ночное дежурство и три реальные аварии.";
            (void)i;
        } else {
            text = "Три дела закрыты: нелегальный репитер, кран в зоне Френеля и шторм с "
                   "обрывом оптики. Ты разделил радио, транспорт и питание — это и есть "
                   "работа дежурного ЦУС.";
        }
        se_text_box(d, text, (SeRect){ panel.x + 32, panel.y + 168, panel.w - 64, 180 }, 2, C_DIM,
                    0, NULL);
    }
    snprintf(buf, sizeof(buf), "РОЛЬ: %s", role);
    se_text(d, buf, panel.x + 32, panel.y + 344, 1, C_FAINT);

    if (g->progress.dampsUnlocked) {
        SeRect banner = { panel.x + 32, panel.y + 366, panel.w - 64, 60 };
        se_fill(d, banner, se_alpha(C_ACCENT, 22));
        se_frame(d, banner, C_ACCENT, 1.0f);
        se_text(d, "АРХИВ ЧАСТОТ ОТКРЫТ: D-AMPS 800/1900 МГЦ", banner.x + 14, banner.y + 12, 2, C_ACCENT);
        se_text(d, "3/3 СМЕН · ТЕПЕРЬ ДОСТУПЕН ЧИП 800 И РЕТРО-ФОРМАТ В ПЕСОЧНИЦЕ",
                banner.x + 14, banner.y + 38, 1, C_ACCENT);
    }
    if (g->mode == SE_MODE_M3) {
        se_text(d, "ТЕПЕРЬ ЗАГЛЯНИ В ПЕСОЧНИЦУ: ТАМ МОЖНО ВКЛЮЧИТЬ РЕПИТЕР И ПОСМОТРЕТЬ, КАК ПАДАЕТ SINR.",
                panel.x + 32, panel.y + 440, 1, C_FAINT);
    }

    if (se_ui_primary(ui, (SeRect){ panel.x + 32, panel.y + 466, 300, 52 }, "▧ В ПЕСОЧНИЦУ", 1)) {
        se_game_start(g, SE_MODE_SANDBOX);
    }
    if (se_ui_button(ui, (SeRect){ panel.x + 348, panel.y + 466, 240, 52 }, "▦ К СМЕНАМ", 1)) {
        g->screen = SE_SCREEN_MISSIONS;
    }
    if (se_ui_button(ui, (SeRect){ panel.x + 604, panel.y + 466, 240, 52 }, "⌂ НА СТАРТ", 1)) {
        se_game_close_debrief(g);
    }
    se_text(d, "ОШИБКИ: НАСТАВНИК ОБЪЯСНЯЕТ КАЖДУЮ, НО НЕ БЛОКИРУЕТ СМЕНУ.", panel.x + 32,
            panel.y + 552, 1, C_FAINT);
    se_text_right(d, "ENTER — В ПЕСОЧНИЦУ", panel.x + panel.w - 32, panel.y + 552, 1, C_FAINT);
}

void se_view_training(SeDraw *d, SeUi *ui, SeGame *g)
{
    SeRect panel = { 110, 80, 1220, 740 };
    int i;
    const SeLesson *lesson = &SE_LESSONS[g->trainingLesson];
    char buf[128];

    screen_shell(d, panel, "ОБУЧЕНИЕ · 9–11 КЛАСС", "ТРИ КОРОТКИХ УРОКА", "ESC — ЗАКРЫТЬ");

    for (i = 0; i < 3; ++i) {
        SeRect b = { panel.x + 28, panel.y + 92 + (float)i * 66, 340, 58 };
        int cur = g->trainingLesson == i;
        se_fill(d, b, cur ? C_BG3 : C_BG2);
        se_frame(d, b, cur ? C_TXT : C_LINE, 1.0f);
        if (cur) se_fill(d, (SeRect){ b.x, b.y, 3, b.h }, C_ACCENT);
        if (se_ui_take_click(ui, b)) {
            g->trainingLesson = i;
            g->trainingPick = -1;
            g->trainingAnswered[i] = 0;
        }
        snprintf(buf, sizeof(buf), "%d", i + 1);
        se_text(d, buf, b.x + 10, b.y + 10, 3, cur ? C_ACCENT : C_FAINT);
        se_text_box(d, SE_LESSONS[i].title, (SeRect){ b.x + 40, b.y + 6, b.w - 54, 26 }, 1,
                    C_TXT, 0, NULL);
        se_text(d, SE_LESSONS[i].tag, b.x + 40, b.y + 36, 1, C_FAINT);
        if (g->progress.lessons[i]) se_text_right(d, "✓", b.x + b.w - 10, b.y + 6, 2, C_OK);
    }
    if (se_ui_button(ui, (SeRect){ panel.x + 28, panel.y + panel.h - 72, 340, 44 },
                     "◀ К СМЕНАМ", 1)) {
        g->screen = SE_SCREEN_MISSIONS;
    }

    {
        SeRect body = { panel.x + 396, panel.y + 92, panel.w - 424, panel.h - 120 };
        se_fill(d, body, C_BG2);
        se_frame(d, body, C_LINE, 1.0f);
        se_text(d, lesson->title, body.x + 20, body.y + 18, 3, C_TXT);
        se_text(d, lesson->tag, body.x + 20, body.y + 50, 1, C_ACCENT);
        se_text_box(d, lesson->body, (SeRect){ body.x + 20, body.y + 74, body.w - 40, 300 }, 2,
                    C_DIM, 0, NULL);
    }
    {
        SeRect quiz = { panel.x + 396, panel.y + 470, panel.w - 424, 250 };
        se_fill(d, quiz, C_BG2);
        se_frame(d, quiz, C_LINE, 1.0f);
        se_text(d, "САМОПРОВЕРКА", quiz.x + 20, quiz.y + 14, 1, C_FAINT);
        se_text_box(d, lesson->question, (SeRect){ quiz.x + 20, quiz.y + 32, quiz.w - 40, 50 }, 2,
                    C_TXT, 0, NULL);
        for (i = 0; i < 3; ++i) {
            SeRect ans = { quiz.x + 20, quiz.y + 82 + (float)i * 40, quiz.w - 40, 34 };
            int answered = g->trainingAnswered[g->trainingLesson];
            SeColor border = C_LINE;
            if (answered && i == lesson->correct) border = C_OK;
            if (answered && i == g->trainingPick && i != lesson->correct) border = C_ERR;
            se_fill(d, ans, C_BG1);
            se_frame(d, ans, border, 1.0f);
            se_text(d, lesson->answers[i], ans.x + 12, ans.y + 9, 2,
                    answered && i == lesson->correct ? C_OK : C_TXT);
            if (se_ui_take_click(ui, ans) && !answered) {
                g->trainingAnswered[g->trainingLesson] = 1;
                g->trainingPick = i;
                if (i == lesson->correct) {
                    g->progress.lessons[g->trainingLesson] = 1;
                    se_game_log(g, SE_LOG_OK, "Урок %d пройден.", g->trainingLesson + 1);
                    if (g->savePath[0]) se_game_save(g);
                }
            }
        }
        if (g->trainingAnswered[g->trainingLesson]) {
            se_text_box(d, lesson->explain, (SeRect){ quiz.x + 20, quiz.y + 208, quiz.w - 250, 40 },
                        1, C_DIM, 0, NULL);
        }
        {
            SeRect practice = { quiz.x + quiz.w - 220, quiz.y + 206, 200, 34 };
            if (se_ui_primary(ui, practice, "ПРАКТИКА ▸", 1)) {
                se_game_start(g, (SeMode)lesson->practiceMode);
            }
        }
    }
    snprintf(buf, sizeof(buf), "УРОК %d/3", g->trainingLesson + 1);
    se_text_right(d, buf, panel.x + panel.w - 28, panel.y + 20, 1, C_FAINT);
}

void se_view_profession(SeDraw *d, SeUi *ui, SeGame *g)
{
    SeRect panel = { 90, 80, 1260, 730 };
    int i;
    screen_shell(d, panel, "ПРОФЕССИЯ", "ШКОЛА → СПО → РОЛЬ В ТЕЛЕКОМЕ", "ESC — ЗАКРЫТЬ");
    for (i = 0; i < 4; ++i) {
        SeRect card = { panel.x + 28 + (float)(i % 2) * 604, panel.y + 92 + (float)(i / 2) * 272,
                        580, 252 };
        se_fill(d, card, C_BG2);
        se_frame(d, card, C_LINE, 1.0f);
        se_fill(d, (SeRect){ card.x, card.y, 3, card.h }, i == 0 ? C_ACCENT : C_LINE_HI);
        se_text_box(d, SE_CAREERS[i].role, (SeRect){ card.x + 18, card.y + 12, card.w - 36, 42 }, 2,
                    C_TXT, 0, NULL);
        se_text(d, SE_CAREERS[i].base, card.x + 18, card.y + 64, 1, C_ACCENT);
        se_text(d, "ЧТО ДЕЛАЕТ", card.x + 18, card.y + 88, 1, C_FAINT);
        se_text_box(d, SE_CAREERS[i].does, (SeRect){ card.x + 18, card.y + 100, card.w - 36, 54 }, 1,
                    C_DIM, 0, NULL);
        se_text(d, "КУДА ИДТИ", card.x + 18, card.y + 160, 1, C_FAINT);
        se_text_box(d, SE_CAREERS[i].study, (SeRect){ card.x + 18, card.y + 172, card.w - 36, 36 }, 1,
                    C_FAINT, 0, NULL);
        if (se_ui_button(ui, (SeRect){ card.x + 18, card.y + 208, 200, 34 }, "ПОПРОБОВАТЬ ▸", 1)) {
            se_game_start(g, i == 0 ? SE_MODE_M1 : (i == 1 ? SE_MODE_M3 : SE_MODE_M2));
        }
    }
    se_text(d, "ВСЕ ЧЕТЫРЕ РОЛИ ВСТРЕЧАЮТСЯ В СМЕНАХ: МОНТАЖ, ТРАНСПОРТ, РАДИОПЛАНИРОВАНИЕ И ЦУС.",
            panel.x + 28, panel.y + panel.h - 34, 1, C_FAINT);
}

void se_view_project(SeDraw *d, SeUi *ui, SeGame *g)
{
    SeRect panel = { 210, 100, 1020, 660 };
    screen_shell(d, panel, "О ПРОЕКТЕ", "SIGNAL ENGINEER · НАТИВНЫЙ ПОРТ", NULL);
    se_text_box(d, SE_PROJECT_TEXT, (SeRect){ panel.x + 32, panel.y + 96, panel.w - 64, 300 }, 2,
                C_DIM, 0, NULL);
    {
        const char *facts[] = {
            "ЯДРО: C99 БЕЗ SDL — ТЕСТИРУЕТСЯ БЕЗ ОКНА (make test)",
            "ГРАФИКА: SDL3 RENDERER, СВОЙ ПИКСЕЛЬНЫЙ ШРИФТ С КИРИЛЛИЦЕЙ",
            "ЗВУК: СИНТЕЗ В РЕАЛЬНОМ ВРЕМЕНИ, ПО УМОЛЧАНИЮ МЬЮТ",
            "СОХРАНЕНИЕ: ТЕКСТОВЫЙ ФАЙЛ В КАТАЛОГЕ ПОЛЬЗОВАТЕЛЯ",
            "ЛИЦЕНЗИЯ: AGPL-3.0-OR-LATER, КАК И ВЕБ-ВЕРСИЯ",
        };
        for (int i = 0; i < 5; ++i) {
            se_text(d, facts[i], panel.x + 32, panel.y + 430 + (float)i * 18, 1, C_FAINT);
        }
    }
    if (se_ui_button(ui, (SeRect){ panel.x + panel.w - 172, panel.y + 24, 140, 36 }, "ЗАКРЫТЬ ▸", 1)) {
        g->screen = (g->screenBeforeOverlay == SE_SCREEN_KNOWLEDGE) ? SE_SCREEN_START
                                                                    : g->screenBeforeOverlay;
    }
}

void se_view_knowledge(SeDraw *d, SeUi *ui, SeGame *g)
{
    SeRect panel = { 180, 100, 1080, 400 };
    const SeKnowledge *k;
    SeTextLine lines[48];
    int nLines;
    if (g->whyTopic < 0 || g->whyTopic >= SE_KNOWLEDGE_COUNT) return;
    k = &SE_KNOWLEDGE[g->whyTopic];
    nLines = se_text_wrap(k->text, (int)panel.w - 120, 2, lines, 48);
    panel.h = 110.0f + (float)(nLines * se_line_height(2)) + 130.0f;
    if (panel.h < 360.0f) panel.h = 360.0f;
    panel.y = 100.0f + (L_H - 120.0f - panel.h) * 0.5f;
    if (panel.y < TOP_H + 20.0f) panel.y = TOP_H + 20.0f;
    se_fill(d, (SeRect){ 0, 0, L_W, L_H }, se_alpha(C_BLACK, 150));
    screen_panel(d, panel, k->tag, k->title, NULL);
    se_text_box(d, k->text, (SeRect){ panel.x + 32, panel.y + 110, panel.w - 120,
                                      (float)(nLines * se_line_height(2)) }, 2, C_DIM,
                g->knowledgeScroll, NULL);
    se_text(d, k->role, panel.x + 32, panel.y + panel.h - 76, 1, C_ACCENT);
    se_text(d, "СПРАВКА НЕ ОСТАНАВЛИВАЕТ СМЕНУ", panel.x + 32, panel.y + panel.h - 48, 1, C_FAINT);
    if (se_ui_button(ui, (SeRect){ panel.x + panel.w - 172, panel.y + 24, 140, 36 }, "ЗАКРЫТЬ ▸", 1)) {
        g->whyTopic = -1;
    }
    if (se_ui_hover(ui, panel)) {
        g->knowledgeScroll =
            se_maxf(0.0f, g->knowledgeScroll - (float)ui->scroll * 44.0f);
    }
}

/* -------------------------------------------------------------- overlays */


/* Shared dialog of the web build: scrim, accent-topped panel, title block.
 * Returns the body rect the caller fills with rows and buttons. */
static SeRect modal_frame(SeDraw *d, float w, float h, const char *title, const char *sub)
{
    SeRect r = { floorf((L_W - w) * 0.5f), floorf((L_H - h) * 0.5f), w, h };
    se_fill(d, (SeRect){ 0, 0, L_W, L_H }, se_alpha(C_BLACK, 172));
    se_fill(d, r, C_BG1);
    se_frame(d, r, C_LINE_HI, 1.0f);
    se_fill(d, (SeRect){ r.x, r.y, r.w, 3 }, C_ACCENT);
    se_text(d, title, r.x + 22, r.y + 24, 3, C_BRIGHT);
    if (sub) se_text(d, sub, r.x + 22, r.y + 52, 1, C_FAINT);
    return (SeRect){ r.x + 22, r.y + (sub ? 80.0f : 66.0f), w - 44,
                     h - (sub ? 100.0f : 86.0f) };
}

/* «Меню» из игрового пульта: те же пункты, что в ☰ веб-версии. */
static void overlay_game_menu(SeDraw *d, SeUi *ui, SeGame *g)
{
    SeRect body = modal_frame(d, 400, 470, "МЕНЮ", section_title(g));
    float bw = body.w, by = body.y;

    if (st_menu_button(ui, (SeRect){ body.x, by, bw, 44 }, "Продолжить", 1, 1))
        g->overlay = SE_OVERLAY_NONE;
    by += 51.0f;
    if (st_menu_button(ui, (SeRect){ body.x, by, bw, 44 }, "Настройки", 1, 0))
        g->overlay = SE_OVERLAY_SETTINGS;
    by += 51.0f;
    if (st_menu_button(ui, (SeRect){ body.x, by, bw, 44 }, "Как играть", 1, 0)) {
        g->overlay = SE_OVERLAY_NONE;
        g->screen = SE_SCREEN_TRAINING;
    }
    by += 51.0f;
    if (st_menu_button(ui, (SeRect){ body.x, by, bw, 44 }, "Профессия", 1, 0)) {
        g->overlay = SE_OVERLAY_NONE;
        g->screen = SE_SCREEN_PROFESSION;
    }
    by += 51.0f;
    if (st_menu_button(ui, (SeRect){ body.x, by, bw, 44 }, "О проекте", 1, 0)) {
        g->overlay = SE_OVERLAY_NONE;
        g->screen = SE_SCREEN_PROJECT;
    }
    by += 51.0f;
    if (st_menu_button(ui, (SeRect){ body.x, by, bw, 44 }, "Смену заново", g->session, 0)) {
        g->overlay = SE_OVERLAY_NONE;
        se_game_start(g, g->mode);
    }
    by += 51.0f;
    if (st_menu_button(ui, (SeRect){ body.x, by, bw, 44 }, "Выйти в главное меню", 1, 0)) {
        g->overlay = SE_OVERLAY_NONE;
        g->screen = SE_SCREEN_START;
        g->menuStep = SE_MENU_MAIN;
        if (g->savePath[0]) se_game_save(g);
    }
}

/* «Настройки» веб-версии: пульт, покрытие на воде, акцентный цвет. */
static void overlay_settings(SeDraw *d, SeUi *ui, SeGame *g)
{
    static const char *rows[2] = { "Звуки пульта", "Показывать покрытие на воде" };
    static const char *notes[2] = {
        "Клики и сигналы · прослушка VFO включается отдельной кнопкой у SDR",
        "Только заливка карты: расчёт сигнала и замеры над морем не меняются"
    };
    SeRect body = modal_frame(d, 660, 436, "НАСТРОЙКИ", "ИГРОВОЙ ПУЛЬТ И СТАРТОВЫЙ ЭКРАН");
    float y = body.y;
    int i;

    for (i = 0; i < 2; ++i) {
        int on = i == 0 ? g->sound : g->showWater;
        se_text(d, rows[i], body.x, y, 2, C_TXT);
        se_text(d, notes[i], body.x, y + 21, 1, C_FAINT);
        if (st_menu_button(ui, (SeRect){ body.x + body.w - 96, y + 4, 96, 30 }, on ? "Вкл" : "Выкл",
                           1, 0)) {
            if (i == 0) g->sound = !g->sound;
            else g->showWater = !g->showWater;
            if (g->savePath[0]) se_game_save(g);
        }
        y += 56.0f;
    }

    se_hline(d, body.x, body.x + body.w, y + 2, C_LINE_SOFT);
    se_text(d, "АКЦЕНТНЫЙ ЦВЕТ · GRUVBOX", body.x, y + 14, 1, C_ACCENT);
    y += 30.0f;
    for (i = 0; i < SE_ACCENT_COUNT; ++i) {
        float bw = (body.w - 18.0f) / 4.0f;
        SeRect b = { body.x + (float)(i % 4) * (bw + 6.0f), y + (float)(i / 4) * 40.0f, bw, 34 };
        int active = se_theme_accent_id() == i;
        int hover = se_ui_hover(ui, b);
        se_fill(d, b, active ? C_BG3 : (hover ? C_BG3 : C_BG2));
        se_frame(d, b, active ? C_ACCENT : (hover ? C_LINE_HI : C_LINE), active ? 2.0f : 1.0f);
        se_fill(d, (SeRect){ b.x + 8, b.y + 10, 14, 14 }, se_theme_accent_color(i));
        se_frame(d, (SeRect){ b.x + 8, b.y + 10, 14, 14 }, C_BG0, 1.0f);
        se_text(d, se_theme_accent_name(i), b.x + 30, b.y + 11, 1, active ? C_BRIGHT : C_DIM);
        if (se_ui_take_click(ui, b)) {
            se_theme_accent(i);
            g->progress.accent = i;
            if (g->savePath[0]) se_game_save(g);
        }
    }
    y += 2.0f * 40.0f + 6.0f;

    se_hline(d, body.x, body.x + body.w, y, C_LINE_SOFT);
    se_text(d, "МАСШТАБ ИНТЕРФЕЙСА", body.x, y + 12, 1, C_ACCENT);
    se_text_box(d,
                "Окно можно растягивать: картинка масштабируется с чёрными полями, текст "
                "остаётся 1:1. F11 — полный экран.",
                (SeRect){ body.x, y + 30, body.w, 34 }, 1, C_FAINT, 0, NULL);

    if (st_menu_button(ui, (SeRect){ body.x, body.y + body.h - 44, body.w, 44 }, "Готово", 1, 1))
        g->overlay = SE_OVERLAY_NONE;
}

/* «Выйти из игры?» — прогресс уходит в файл, как в веб-версии. */
static void overlay_quit(SeDraw *d, SeUi *ui, SeGame *g)
{
    SeRect body = modal_frame(d, 540, 236, "ВЫЙТИ ИЗ ИГРЫ?", NULL);
    se_text_box(d, "Прогресс сохранится в файл: звёзды, рекорды, уроки, песочница и акцент.",
                (SeRect){ body.x, body.y, body.w, 44 }, 2, C_DIM, 0, NULL);
    if (st_menu_button(ui, (SeRect){ body.x, body.y + body.h - 44, 220, 44 }, "Отмена", 1, 0))
        g->overlay = SE_OVERLAY_NONE;
    if (st_menu_button(ui, (SeRect){ body.x + body.w - 260, body.y + body.h - 44, 260, 44 },
                       "Сохранить и выйти", 1, 1)) {
        if (g->savePath[0]) se_game_save(g);
        g->overlay = SE_OVERLAY_NONE;
        g->quit = 1;
    }
}

void se_view_overlay(SeDraw *d, SeUi *ui, SeGame *g)
{
    int blocked;
    if (g->overlay == SE_OVERLAY_NONE) return;
    blocked = ui->blocked;
    ui->blocked = 0;
    ui->consumedClick = 0;
    switch (g->overlay) {
    case SE_OVERLAY_GAME: overlay_game_menu(d, ui, g); break;
    case SE_OVERLAY_SETTINGS: overlay_settings(d, ui, g); break;
    case SE_OVERLAY_QUIT: overlay_quit(d, ui, g); break;
    default: break;
    }
    ui->blocked = blocked;
}

void se_view_topbar(SeDraw *d, SeUi *ui, SeGame *g) { topbar(d, ui, g); }

/* SPDX-License-Identifier: AGPL-3.0-or-later
 * SPDX-FileCopyrightText: Copyright (C) 2026 orandzhs
 */
#include "se_game.h"

#include <stdarg.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

/* ------------------------------------------------------------------ basics */

void se_game_log(SeGame *g, int kind, const char *fmt, ...)
{
    va_list ap;
    SeLogEntry *e;
    int i;
    if (g->logCount < SE_MAX_LOG) {
        e = &g->log[g->logCount++];
    } else {
        for (i = 1; i < SE_MAX_LOG; ++i) g->log[i - 1] = g->log[i];
        e = &g->log[SE_MAX_LOG - 1];
    }
    va_start(ap, fmt);
    vsnprintf(e->text, sizeof(e->text), fmt, ap);
    va_end(ap);
    e->kind = kind;
}

static void set_banner(SeGame *g, const char *text)
{
    snprintf(g->banner, sizeof(g->banner), "%s", text);
    g->bannerTimer = 6.0f;
}

static void station_defaults(SeGame *g, SeStation *st, int site)
{
    const SeSite *s = &g->world.sites[site];
    float bearing;

    memset(st, 0, sizeof(*st));
    st->active = 1;
    st->site = site;
    st->band = SE_BAND_1800;
    st->power = 46;
    st->height = 30;
    st->tilt = 5;
    st->transport = SE_TRANSPORT_AUTO;
    st->battery = 100;
    st->offline = 0;
    bearing = se_world_bearing(s->x, s->y, g->world.pois[0].x, g->world.pois[0].y);
    st->azimuth = ((int)(bearing / 15.0f + 0.5f)) * 15 % 360;
    st->x = s->x;
    st->y = s->y;
}

static void mark_dirty(SeGame *g)
{
    g->evalDirty = 1;
}

/* ------------------------------------------------------------- mode queries */

static void active_stations(SeGame *g, SeStation **stations, int *count)
{
    switch (g->mode) {
    case SE_MODE_M2:
        *stations = g->m2.stations;
        *count = g->m2.count;
        break;
    case SE_MODE_M3:
        *stations = g->m3.stations;
        *count = g->m3.stationCount;
        break;
    case SE_MODE_SANDBOX:
        *stations = g->sb.stations;
        *count = g->sb.count;
        break;
    default:
        *stations = NULL;
        *count = 0;
        break;
    }
}

const SeStation *se_game_stations(const SeGame *g, int *count)
{
    SeGame *m = (SeGame *)g;
    static SeStation empty[1];
    SeStation *stations = NULL;
    int n = 0;
    active_stations(m, &stations, &n);
    if (count) *count = n;
    if (!stations) {
        memset(empty, 0, sizeof(empty));
        return empty;
    }
    return stations;
}

int se_game_station_count(const SeGame *g)
{
    int n = 0;
    (void)se_game_stations(g, &n);
    return n;
}

int se_game_selected(const SeGame *g)
{
    if (g->mode == SE_MODE_M2) return g->m2.selected;
    if (g->mode == SE_MODE_SANDBOX) return g->sb.selected;
    return -1;
}

void se_game_fill_air(const SeGame *g, SeAir *air)
{
    memset(air, 0, sizeof(*air));
    air->seed = g->world.seed;
    air->dampsUnlocked = g->progress.dampsUnlocked;
    air->stations = se_game_stations(g, &air->stationCount);
    if (g->mode == SE_MODE_M1) air->beaconVisible = 1;
    if (g->mode == SE_MODE_M3 && g->m3.current == 0 && !g->m3.solved[0]) {
        air->repeater = &g->m3.repeater;
        air->rogueCase = 1;
    }
    if (g->mode == SE_MODE_SANDBOX && g->sb.repeater.active) air->repeater = &g->sb.repeater;
}

const SeEval *se_game_eval(const SeGame *g) { return &g->eval; }
const SePointResult *se_game_points(const SeGame *g) { return g->evalPoints; }

int se_game_budget_left(const SeGame *g)
{
    return SE_M2_BUDGET - se_game_m2_cost(g);
}

int se_game_m2_cost(const SeGame *g)
{
    int i, cost = 0;
    for (i = 0; i < g->m2.count; ++i) cost += se_rf_station_cost(&g->m2.stations[i], &g->world);
    return cost;
}

static void recompute_eval(SeGame *g)
{
    SeRfQuery q;
    SeStation *stations = NULL;
    int count = 0;

    memset(&q, 0, sizeof(q));
    q.world = &g->world;
    q.weather = 0;
    q.traffic = 1.0f;

    active_stations(g, &stations, &count);
    q.stations = stations;
    q.stationCount = count;
    if (g->mode == SE_MODE_SANDBOX) {
        q.weather = g->sb.weather;
        q.traffic = g->sb.traffic;
        if (g->sb.repeater.active) q.repeater = &g->sb.repeater;
    }
    if (g->mode == SE_MODE_M3 && g->m3.current == 0 && !g->m3.solved[0]) {
        q.repeater = &g->m3.repeater;
    }
    memset(&g->eval, 0, sizeof(g->eval));
    memset(g->evalPoints, 0, sizeof(g->evalPoints));
    if (count > 0) {
        se_rf_evaluate(&q, &g->eval, g->evalPoints, g->world.demandCount);
    }
    g->evalDirty = 0;
}

/* ------------------------------------------------------------- progression */

void se_game_award(SeGame *g, int shift, float score)
{
    int stars = score >= 88.0f ? 3 : (score >= 74.0f ? 2 : 1);
    int i, all = 1;

    if (score > g->progress.best[shift]) g->progress.best[shift] = score;
    if (stars > g->progress.stars[shift]) g->progress.stars[shift] = stars;

    for (i = 0; i < SE_SHIFT_COUNT; ++i) {
        if (g->progress.stars[i] <= 0) all = 0;
    }
    if (all && !g->progress.dampsUnlocked) {
        g->progress.dampsUnlocked = 1;
        set_banner(g, "Архив частот открыт: D-AMPS 800/1900");
        se_game_log(g, SE_LOG_OK, "3/3 смен закрыто — диапазон 800 · D-AMPS открыт.");
    }
    if (g->savePath[0]) se_game_save(g);
}

/* ------------------------------------------------------------------- init */

void se_game_init_world(SeGame *g)
{
    se_world_init(&g->world, 20260401u);
    se_spectrum_init(&g->spectrum);
}

void se_game_init(SeGame *g, const char *savePath)
{
    memset(g, 0, sizeof(*g));
    g->savePath[0] = 0;
    if (savePath && savePath[0]) snprintf(g->savePath, sizeof(g->savePath), "%s", savePath);
    g->whyTopic = -1;
    g->trainingLesson = 0;
    g->progress.accent = 2; /* gruvbox orange, as in the web default */
    g->showWater = 1;
    g->menuStep = SE_MENU_MAIN;
    g->overlay = SE_OVERLAY_NONE;
    g->screen = SE_SCREEN_START;
    g->screenBeforeOverlay = SE_SCREEN_START;
    se_game_init_world(g);
    g->mode = SE_MODE_M1;
    g->mapLayer = 0;
    se_game_start(g, SE_MODE_M1);
    g->screen = SE_SCREEN_START;
    g->session = 0; /* the boot state is a title screen, not a running shift */
    se_game_log(g, SE_LOG_INFO, "Signal Engineer · нативный порт C99 + SDL3. Учебная модель эфира.");
}

void se_game_start(SeGame *g, SeMode mode)
{
    g->mode = mode;
    g->session = 1;
    g->overlay = SE_OVERLAY_NONE;
    g->menuStep = SE_MENU_MAIN;
    g->tab = SE_TAB_MAST;
    g->hintLevel = 0;
    g->mapLayer = 0;
    g->whyTopic = -1;
    g->screen = SE_SCREEN_GAME;

    switch (mode) {
    case SE_MODE_M1: {
        int i;
        memset(&g->m1, 0, sizeof(g->m1));
        for (i = 0; i < SE_NODE_COUNT; ++i) g->m1.nodes[i] = 0;
        se_game_log(g, SE_LOG_INFO, "%s", SE_MISSIONS[0].coach);
        se_spectrum_tune(&g->spectrum, SE_BAND_1800);
        break;
    }
    case SE_MODE_M2:
        memset(&g->m2, 0, sizeof(g->m2));
        g->m2.selected = -1;
        g->tab = SE_TAB_MAP;
        se_game_log(g, SE_LOG_INFO, "%s", SE_MISSIONS[1].coach);
        se_game_log(g, SE_LOG_INFO, "Смета: %d б. Покрытие ≥ 90%%, качество ≥ 85%%, школа и ФАП онлайн.",
                    SE_M2_BUDGET);
        se_spectrum_tune(&g->spectrum, SE_BAND_1800);
        break;
    case SE_MODE_M3:
        memset(&g->m3, 0, sizeof(g->m3));
        g->m3.battery = 38.0f;
        g->m3.impulseKm = 1.8f;
        g->m3.stationCount = 2;
        station_defaults(g, &g->m3.stations[0], 0);
        station_defaults(g, &g->m3.stations[1], 1);
        g->m3.repeater.active = 1;
        g->m3.repeater.band = SE_BAND_1800;
        g->m3.repeater.power = 38;
        g->m3.repeater.x = 3120.0f;
        g->m3.repeater.y = 1120.0f;
        g->tab = SE_TAB_MAP;
        se_game_log(g, SE_LOG_WARN, "%s", SE_M3_CASES[0].clue);
        se_game_log(g, SE_LOG_INFO, "%s", SE_MISSIONS[2].coach);
        se_spectrum_tune(&g->spectrum, SE_BAND_1800);
        break;
    case SE_MODE_SANDBOX:
        if (g->sb.count == 0) se_game_sandbox_reset(g, 0);
        g->tab = SE_TAB_MAP;
        se_game_log(g, SE_LOG_INFO,
                    "Песочница: до %d БС без потолка сметы. Трафик, погода, репитер и аварии.",
                    SE_SANDBOX_MAX);
        break;
    }
    mark_dirty(g);
}

/* -------------------------------------------------------------- shift one */

static const int NODE_PREREQ[SE_NODE_COUNT] = { -1, 0, 1, -1, 3, 3 };
static const int LINK_PREREQ[SE_LINK_COUNT][2] = { { 1, 2 }, { 2, 3 }, { 5, 3 }, { 3, 4 } };

void se_game_m1_install(SeGame *g, int node)
{
    int pre;
    if (node < 0 || node >= SE_NODE_COUNT) return;
    if (g->m1.nodes[node]) {
        se_game_log(g, SE_LOG_INFO, "«%s» уже стоит на площадке.", SE_M1_NODES[node].name);
        return;
    }
    pre = NODE_PREREQ[node];
    if (pre >= 0 && !g->m1.nodes[pre]) {
        g->m1.mistakes++;
        se_game_log(g, SE_LOG_WARN, "Сначала «%s» — иначе «%s» некуда крепить.",
                    SE_M1_NODES[pre].name, SE_M1_NODES[node].name);
        return;
    }
    g->m1.nodes[node] = 1;
    g->m1.score = 0.0f;
    se_game_log(g, SE_LOG_OK, "%s — на месте. %s", SE_M1_NODES[node].name, SE_M1_NODES[node].why);
}

void se_game_m1_link(SeGame *g, int link)
{
    int i;
    if (link < 0 || link >= SE_LINK_COUNT) return;
    if (g->m1.links[link]) {
        se_game_log(g, SE_LOG_INFO, "«%s» уже подключено.", SE_M1_LINKS[link].name);
        return;
    }
    for (i = 0; i < 2; ++i) {
        int need = LINK_PREREQ[link][i];
        if (!g->m1.nodes[need]) {
            g->m1.mistakes++;
            se_game_log(g, SE_LOG_WARN, "«%s» пока не к чему подключить: нет «%s».",
                        SE_M1_LINKS[link].name, SE_M1_NODES[need].name);
            return;
        }
    }
    g->m1.links[link] = 1;
    se_game_log(g, SE_LOG_OK, "%s: %s. %s", SE_M1_LINKS[link].name, SE_M1_LINKS[link].loss,
                SE_M1_LINKS[link].why);
}

int se_game_m1_check(SeGame *g)
{
    int i, nodes = 0, links = 0;
    for (i = 0; i < SE_NODE_COUNT; ++i) nodes += g->m1.nodes[i] ? 1 : 0;
    for (i = 0; i < SE_LINK_COUNT; ++i) links += g->m1.links[i] ? 1 : 0;

    if (nodes < SE_NODE_COUNT) {
        g->m1.mistakes++;
        se_game_log(g, SE_LOG_ERR, "Не хватает %d узлов из %d. Подсказка: %s", SE_NODE_COUNT - nodes,
                    SE_NODE_COUNT, SE_MISSIONS[0].hint);
        return 0;
    }
    if (links < SE_LINK_COUNT) {
        g->m1.mistakes++;
        se_game_log(g, SE_LOG_ERR, "Узлы стоят, но %d звеньев не подключено: нет канала до ядра — нет связи.",
                    SE_LINK_COUNT - links);
        return 0;
    }
    if (!g->m1.checked) {
        float score = 100.0f - 6.0f * (float)g->m1.mistakes;
        g->m1.checked = 1;
        g->m1.score = se_clampf(score, 55.0f, 100.0f);
        g->m1.stars = g->m1.score >= 88.0f ? 3 : (g->m1.score >= 74.0f ? 2 : 1);
        se_game_log(g, SE_LOG_OK, "КСВ 1,2 · оптика −0,3 дБ · RSL −48 dBm · АКБ 100%%. Станция в эфире!");
        se_game_award(g, 0, g->m1.score);
        g->screen = SE_SCREEN_DEBRIEF;
        g->session = 0;
    }
    return 1;
}

/* -------------------------------------------------------------- shift two */

static int station_fits_budget(SeGame *g, const SeStation *candidate, int replacingIndex)
{
    int i, total = 0;
    for (i = 0; i < g->m2.count; ++i) {
        if (i == replacingIndex) continue;
        total += se_rf_station_cost(&g->m2.stations[i], &g->world);
    }
    total += se_rf_station_cost(candidate, &g->world);
    return total <= SE_M2_BUDGET;
}

int se_game_m2_place(SeGame *g, int site)
{
    SeStation st;
    int i;
    if (site < 0 || site >= g->world.siteCount) return 0;
    if (g->m2.count >= 3) {
        se_game_log(g, SE_LOG_WARN, "В смене 02 хватает трёх опор: смета 100 б. Дальше — в песочницу.");
        return 0;
    }
    for (i = 0; i < g->m2.count; ++i) {
        if (g->m2.stations[i].site == site) {
            se_game_log(g, SE_LOG_WARN, "На «%s» уже стоит станция.", g->world.sites[site].name);
            return 0;
        }
    }
    station_defaults(g, &st, site);
    if (!station_fits_budget(g, &st, -1)) {
        g->m2.mistakes++;
        se_game_log(g, SE_LOG_ERR, "«%s» не влезает в смету: нужно %d б., осталось %d б.",
                    g->world.sites[site].name, se_rf_station_cost(&st, &g->world),
                    se_game_budget_left(g));
        return 0;
    }
    g->m2.stations[g->m2.count++] = st;
    g->m2.selected = g->m2.count - 1;
    se_game_log(g, SE_LOG_OK, "БС на «%s»: %s, %d дБм, наклон %d°, канал «%s». Смета %d/%d б.",
                g->world.sites[site].name, SE_BANDS[st.band].label, st.power, st.tilt,
                SE_TRANSPORT_NAMES[st.transport], se_game_m2_cost(g), SE_M2_BUDGET);
    mark_dirty(g);
    return 1;
}

void se_game_m2_select(SeGame *g, int index)
{
    if (index >= -1 && index < g->m2.count) g->m2.selected = index;
}

static void station_edit_common(SeGame *g, SeStation *st, int edit, int value, int budgetCheck,
                                int replacingIndex)
{
    SeStation copy = *st;
    switch (edit) {
    case SE_EDIT_HEIGHT:
        copy.height = value >= 40 ? 40 : 30;
        break;
    case SE_EDIT_TILT:
        copy.tilt = (value == 2 || value == 8) ? value : 5;
        break;
    case SE_EDIT_AZIMUTH:
        copy.azimuth = ((copy.azimuth + value) % 360 + 360) % 360;
        break;
    case SE_EDIT_BAND:
        if (value < 0 || value >= SE_BAND_COUNT) return;
        if (SE_BANDS[value].needsUnlock && !g->progress.dampsUnlocked) {
            se_game_log(g, SE_LOG_WARN, "Диапазон 800 · D-AMPS закрыт: пройди все 3 смены (сейчас %d/3).",
                        g->progress.stars[0] > 0 ? (g->progress.stars[1] > 0 ? (g->progress.stars[2] > 0 ? 3 : 2) : 1) : 0);
            return;
        }
        copy.band = value;
        break;
    case SE_EDIT_POWER:
        copy.power = (value == 43 || value == 49) ? value : 46;
        break;
    case SE_EDIT_TRANSPORT:
        if (value < 0 || value >= SE_TRANSPORT_COUNT) return;
        copy.transport = value;
        break;
    default:
        return;
    }
    if (budgetCheck && !station_fits_budget(g, &copy, replacingIndex)) {
        se_game_log(g, SE_LOG_WARN, "Смета 100 б.: такая настройка стоит %d б., а осталось %d б.",
                    se_rf_station_cost(&copy, &g->world), se_game_budget_left(g));
        return;
    }
    *st = copy;
    mark_dirty(g);
}

void se_game_m2_edit(SeGame *g, int edit, int value)
{
    int idx = g->m2.selected;
    SeStation *st;
    if (idx < 0 || idx >= g->m2.count) {
        se_game_log(g, SE_LOG_INFO, "Сначала выбери станцию на карте.");
        return;
    }
    st = &g->m2.stations[idx];
    station_edit_common(g, st, edit, value, 1, idx);
}

int se_game_m2_check(SeGame *g)
{
    const SeEval *e;

    recompute_eval(g);
    e = &g->eval;
    if (g->m2.count == 0) {
        se_game_log(g, SE_LOG_WARN, "Поставь хотя бы одну БС на сопку — кружки «+» на карте.");
        return 0;
    }
    if (e->coverage < 0.90f) {
        g->m2.mistakes++;
        se_game_log(g, SE_LOG_ERR,
                    "Покрытие %.0f%% < 90%%: %s", e->coverage * 100.0f,
                    !e->fapOnline ? "гребень сопки прячет ФАП на востоке — нужна вторая станция."
                                  : "часть улиц в тени рельефа.");
        return 0;
    }
    if (e->quality < 0.85f) {
        g->m2.mistakes++;
        se_game_log(g, SE_LOG_ERR,
                    "Качество %.0f%% < 85%%: вечерний трафик %.0f Мбит/с при ёмкости %.0f Мбит/с. %s",
                    e->quality * 100.0f, e->offeredMbps, e->capacityMbps,
                    e->capacityMbps < e->offeredMbps ? "Не хватает полосы: добавь 2600/3500 или второй сектор."
                                                     : "Проверь SINR: станции мешают друг другу.");
        return 0;
    }
    if (!e->schoolOnline || !e->fapOnline) {
        g->m2.mistakes++;
        se_game_log(g, SE_LOG_ERR, "Не онлайн: %s%s. Это приоритетные точки смены.",
                    !e->schoolOnline ? "школа " : "", !e->fapOnline ? "ФАП" : "");
        return 0;
    }
    if (!g->m2.checked) {
        float score;
        g->m2.checked = 1;
        score = 40.0f + 30.0f * e->coverage + 25.0f * e->quality +
                se_minf(5.0f, (float)se_game_budget_left(g) / 4.0f) - 4.0f * (float)g->m2.mistakes;
        g->m2.score = se_clampf(score, 0.0f, 100.0f);
        se_game_log(g, SE_LOG_OK, "Сеть включена: покрытие %.0f%%, качество %.0f%%, смета %d/%d б.",
                    e->coverage * 100.0f, e->quality * 100.0f, se_game_m2_cost(g), SE_M2_BUDGET);
        se_game_award(g, 1, g->m2.score);
        g->screen = SE_SCREEN_DEBRIEF;
        g->session = 0;
    }
    return 1;
}

/* ------------------------------------------------------------ shift three */

void se_game_m3_inspect(SeGame *g)
{
    int c = g->m3.current;
    if (c < 0 || c >= 3 || g->m3.solved[c]) return;
    g->m3.inspected[c] = 1;
    if (c == 0) {
        se_spectrum_tune(&g->spectrum, SE_BAND_1800);
        g->spectrum.vfoMHz = 1809.4f;
        se_game_log(g, SE_LOG_INFO, "%s", SE_M3_CASES[0].instrument);
        se_game_log(g, SE_LOG_WARN, "◎ Наведи VFO на чужой горб: он не на нашей частоте и «звенит» по краям.");
    } else if (c == 1) {
        g->tab = SE_TAB_PROFILE;
        se_game_log(g, SE_LOG_INFO, "%s", SE_M3_CASES[1].instrument);
    } else {
        g->tab = SE_TAB_PROFILE;
        se_game_log(g, SE_LOG_INFO, "%s", SE_M3_CASES[2].instrument);
        se_game_log(g, SE_LOG_WARN, "АКБ %.0f%% — генератор нужен раньше, чем сядут батареи.", g->m3.battery);
    }
    set_banner(g, SE_M3_CASES[c].instrument);
}

void se_game_m3_action(SeGame *g, int action)
{
    const SeM3Case *c;
    int idx = g->m3.current;
    if (idx < 0 || idx >= 3) return;
    c = &SE_M3_CASES[idx];
    if (!g->m3.inspected[idx]) {
        se_game_log(g, SE_LOG_WARN, "Сначала прибор: нажми «%s» — без замера это гадание.", c->inspectLabel);
        return;
    }
    if (!g->m3.solved[idx]) {
        if (action < 0 || action >= c->actionCount) return;
        if (!c->actions[action].correct) {
            g->m3.mistakes++;
            se_game_log(g, SE_LOG_ERR, "%s — %s", c->actions[action].label, c->actions[action].answer);
            return;
        }
        g->m3.solved[idx] = 1;
        if (idx == 0) {
            g->m3.repeater.active = 0;
            mark_dirty(g);
        }
        if (idx == 2) g->m3.battery = 100.0f;
        se_game_log(g, SE_LOG_OK, "%s", c->why);
        set_banner(g, "Дело закрыто");
        if (idx < 2) {
            g->m3.current = idx + 1;
            g->m3.inspected[g->m3.current] = 0;
            g->tab = SE_TAB_MAP;
            se_game_log(g, SE_LOG_WARN, "%s", SE_M3_CASES[g->m3.current].clue);
            se_spectrum_tune(&g->spectrum, SE_BAND_1800);
        } else {
            float score = se_clampf(100.0f - 10.0f * (float)g->m3.mistakes, 55.0f, 100.0f);
            g->m3.score = score;
            g->m3.stars = score >= 88.0f ? 3 : (score >= 74.0f ? 2 : 1);
            se_game_log(g, SE_LOG_OK, "Три дела закрыты. Дежурство сдано: %.0f б.", score);
            se_game_award(g, 2, score);
            g->screen = SE_SCREEN_DEBRIEF;
            g->session = 0;
        }
    }
}

/* ---------------------------------------------------------------- sandbox */

static const float REP_SPOTS[5][2] = {
    { 3120.0f, 1120.0f }, /* ЖК */
    { 1960.0f, 1820.0f }, /* Школа */
    { 1520.0f, 1220.0f }, /* Дачи */
    { 4330.0f, 1520.0f }, /* ФАП */
    { 2760.0f, 2060.0f }, /* Центр */
};

void se_game_sandbox_reset(SeGame *g, int preset)
{
    int i;
    memset(&g->sb, 0, sizeof(g->sb));
    g->sb.preset = preset;
    g->sb.traffic = 1.0f;
    g->sb.weather = 0;
    g->sb.selected = -1;
    g->sb.repeater.active = 0;
    g->sb.repeater.band = SE_BAND_1800;
    g->sb.repeater.power = 38;
    g->sb.repeaterSpot = 0;
    g->sb.repeater.x = REP_SPOTS[0][0];
    g->sb.repeater.y = REP_SPOTS[0][1];
    g->sb.incidents = 0;

    if (preset == 0) { /* 2 БС */
        g->sb.count = 2;
        station_defaults(g, &g->sb.stations[0], 0);
        station_defaults(g, &g->sb.stations[1], 1);
    } else if (preset == 2) { /* Город · 4 БС */
        g->sb.count = 4;
        station_defaults(g, &g->sb.stations[0], 0);
        station_defaults(g, &g->sb.stations[1], 1);
        station_defaults(g, &g->sb.stations[2], 4);
        station_defaults(g, &g->sb.stations[3], 2);
        g->sb.stations[3].band = SE_BAND_3500;
        g->sb.stations[3].power = 46;
        g->sb.stations[2].band = SE_BAND_2600;
    } else {
        g->sb.count = 0;
    }
    for (i = 0; i < g->sb.count; ++i) g->sb.stations[i].active = 1;
    mark_dirty(g);
    if (preset == 0) se_game_log(g, SE_LOG_INFO, "Стенд «2 БС»: Сосновая + Ветров, 4G 1800.");
    else if (preset == 1) se_game_log(g, SE_LOG_INFO, "Пустая карта: собери сеть с нуля.");
    else se_game_log(g, SE_LOG_INFO, "Стенд «Город»: три 1800 и 2600, 5G у берега.");
}

int se_game_sandbox_place(SeGame *g, int site)
{
    SeStation st;
    int i;
    if (site < 0 || site >= g->world.siteCount) return 0;
    if (g->sb.count >= SE_SANDBOX_MAX) {
        se_game_log(g, SE_LOG_WARN, "В песочнице максимум %d опор: выбирай площадки осмысленно.",
                    SE_SANDBOX_MAX);
        return 0;
    }
    for (i = 0; i < g->sb.count; ++i) {
        if (g->sb.stations[i].site == site) {
            se_game_log(g, SE_LOG_INFO, "На «%s» уже есть станция.", g->world.sites[site].name);
            return 0;
        }
    }
    station_defaults(g, &st, site);
    g->sb.stations[g->sb.count++] = st;
    g->sb.selected = g->sb.count - 1;
    se_game_log(g, SE_LOG_OK, "Станция на «%s» · %s · справочная смета %d б.",
                g->world.sites[site].name, SE_BANDS[st.band].label,
                se_rf_station_cost(&st, &g->world));
    mark_dirty(g);
    return 1;
}

void se_game_sandbox_select(SeGame *g, int index)
{
    if (index >= -1 && index < g->sb.count) g->sb.selected = index;
}

void se_game_sandbox_edit(SeGame *g, int edit, int value)
{
    int idx = g->sb.selected;
    if (idx < 0 || idx >= g->sb.count) {
        se_game_log(g, SE_LOG_INFO, "Выбери станцию на карте.");
        return;
    }
    station_edit_common(g, &g->sb.stations[idx], edit, value, 0, idx);
}

void se_game_sandbox_set_traffic(SeGame *g, float traffic)
{
    g->sb.traffic = se_clampf(traffic, 0.5f, 2.0f);
    mark_dirty(g);
}

void se_game_sandbox_weather(SeGame *g, int weather)
{
    g->sb.weather = se_clampi(weather, 0, 2);
    se_game_log(g, SE_LOG_INFO, "Погода: %s",
                g->sb.weather == 0 ? "сухо" : (g->sb.weather == 1 ? "дождь" : "мокрый снег"));
    mark_dirty(g);
}

void se_game_sandbox_incident(SeGame *g, int incident)
{
    int idx = g->sb.selected;
    SeStation *st;
    if (idx < 0 || idx >= g->sb.count) {
        se_game_log(g, SE_LOG_INFO, "Сначала выбери станцию для аварии.");
        return;
    }
    st = &g->sb.stations[idx];
    g->sb.incidents |= 1 << incident;
    if (incident == 0) {
        st->battery = 0;
        st->offline = 1;
        se_game_log(g, SE_LOG_WARN, "MAINS_FAIL на «%s»: АКБ сели, сектор погас, нагрузка ушла соседям.",
                    g->world.sites[st->site].name);
    } else {
        st->offline = 1;
        se_game_log(g, SE_LOG_WARN, "Обрыв транспорта на «%s»: станция в эфире, но без канала до ядра.",
                    g->world.sites[st->site].name);
    }
    mark_dirty(g);
}

void se_game_sandbox_reset_incidents(SeGame *g)
{
    int i;
    for (i = 0; i < g->sb.count; ++i) {
        g->sb.stations[i].offline = 0;
        g->sb.stations[i].battery = 100;
    }
    g->sb.incidents = 0;
    se_game_log(g, SE_LOG_OK, "Аварии сброшены: питание и транспорт в норме, АКБ 100%%.");
    mark_dirty(g);
}

void se_game_sandbox_repeater(SeGame *g, int enable)
{
    g->sb.repeater.active = enable ? 1 : 0;
    if (enable) {
        se_game_log(g, SE_LOG_WARN, "«Серый» репитер включён на %.0f МГц: RSRP рядом вырастет, SINR — упадёт.",
                    SE_BANDS[g->sb.repeater.band].freqMHz);
    } else {
        se_game_log(g, SE_LOG_OK, "Репитер выключен.");
    }
    mark_dirty(g);
}

void se_game_sandbox_repeater_band(SeGame *g, int band)
{
    if (band != SE_BAND_1800 && band != SE_BAND_2600 && band != SE_BAND_3500) return;
    g->sb.repeater.band = band;
    mark_dirty(g);
}

void se_game_sandbox_repeater_spot(SeGame *g, int spot)
{
    if (spot < 0 || spot > 4) return;
    g->sb.repeaterSpot = spot;
    g->sb.repeater.x = REP_SPOTS[spot][0];
    g->sb.repeater.y = REP_SPOTS[spot][1];
    mark_dirty(g);
}

/* ------------------------------------------------------------------ misc */

const char *se_game_mode_code(const SeGame *g)
{
    switch (g->mode) {
    case SE_MODE_M1: return SE_MISSIONS[0].code;
    case SE_MODE_M2: return SE_MISSIONS[1].code;
    case SE_MODE_M3: return SE_MISSIONS[2].code;
    default: return "ПЕСОЧНИЦА · КОНСТРУКТОР ЭФИРА";
    }
}

int se_game_find_knowledge(const char *id)
{
    int i;
    for (i = 0; i < SE_KNOWLEDGE_COUNT; ++i) {
        if (strcmp(SE_KNOWLEDGE[i].id, id) == 0) return i;
    }
    return -1;
}

void se_game_reset_progress(SeGame *g)
{
    memset(&g->progress, 0, sizeof(g->progress));
    se_game_log(g, SE_LOG_WARN, "Звёзды и лучшие баллы сброшены. D-AMPS снова закрыт до 3/3 смен.");
    if (g->savePath[0]) se_game_save(g);
}

void se_game_close_debrief(SeGame *g)
{
    g->screen = SE_SCREEN_START;
    g->mode = SE_MODE_M1;
    g->session = 0;
    g->overlay = SE_OVERLAY_NONE;
    g->menuStep = SE_MENU_MAIN;
}

void se_game_update(SeGame *g, float dt)
{
    SeAir air;
    g->time += dt;
    if (g->bannerTimer > 0.0f) g->bannerTimer -= dt;
    if (g->screen != SE_SCREEN_GAME && g->screen != SE_SCREEN_START) return;

    se_game_fill_air(g, &air);
    se_spectrum_update(&g->spectrum, &air, dt);
    if (g->evalDirty) recompute_eval(g);

    if (g->mode == SE_MODE_M3) {
        g->m3.rslPhase += dt;
        if (g->m3.current == 2 && !g->m3.solved[2] && g->m3.battery > 0.0f) {
            g->m3.battery = se_maxf(0.0f, g->m3.battery - dt * 0.05f);
            if (g->m3.battery <= 0.0f) {
                se_game_log(g, SE_LOG_ERR, "Батареи сели: узел погас. Нужен был генератор.");
            }
        }
    }
}

/* ---------------------------------------------------------------- storage */

static const char *SAVE_HEADER = "SE_SAVE 1";
static const char *LAYOUT_HEADER = "SE_LAYOUT 1";

static void write_station(FILE *f, const SeStation *st)
{
    fprintf(f, "station %d %d %d %d %d %d %d %d %d\n", st->site, st->band, st->power, st->height,
            st->azimuth, st->tilt, st->transport, st->battery, st->offline);
}

static int read_station(const char *line, SeStation *st)
{
    int site, band, power, height, azimuth, tilt, transport, battery, offline;
    if (sscanf(line, "station %d %d %d %d %d %d %d %d %d", &site, &band, &power, &height,
               &azimuth, &tilt, &transport, &battery, &offline) != 9)
        return 0;
    if (site < 0 || site > 5 || band < 0 || band >= SE_BAND_COUNT) return 0;
    if (power != 43 && power != 46 && power != 49) power = 46;
    if (height != 30 && height != 40) height = 30;
    if (tilt != 2 && tilt != 5 && tilt != 8) tilt = 5;
    if (transport < 0 || transport >= SE_TRANSPORT_COUNT) transport = 0;
    memset(st, 0, sizeof(*st));
    st->active = 1;
    st->site = site;
    st->band = band;
    st->power = power;
    st->height = height;
    st->azimuth = ((azimuth % 360) + 360) % 360;
    st->tilt = tilt;
    st->transport = transport;
    st->battery = se_clampi(battery, 0, 100);
    st->offline = offline ? 1 : 0;
    return 1;
}

int se_game_save(const SeGame *g)
{
    FILE *f;
    int i;
    if (!g->savePath[0]) return 0;
    f = fopen(g->savePath, "w");
    if (!f) return 0;
    fprintf(f, "%s\n", SAVE_HEADER);
    fprintf(f, "stars %d %d %d\n", g->progress.stars[0], g->progress.stars[1], g->progress.stars[2]);
    fprintf(f, "best %.1f %.1f %.1f\n", g->progress.best[0], g->progress.best[1], g->progress.best[2]);
    fprintf(f, "lessons %d %d %d\n", g->progress.lessons[0], g->progress.lessons[1],
            g->progress.lessons[2]);
    fprintf(f, "damps %d\n", g->progress.dampsUnlocked);
    fprintf(f, "accent %d\n", g->progress.accent);
    fprintf(f, "sound %d\n", g->sound);
    fprintf(f, "water %d\n", g->showWater);
    fprintf(f, "sandbox traffic %.3f weather %d count %d preset %d incidents %d\n", g->sb.traffic,
            g->sb.weather, g->sb.count, g->sb.preset, g->sb.incidents);
    for (i = 0; i < g->sb.count; ++i) write_station(f, &g->sb.stations[i]);
    fprintf(f, "repeater %d %.1f %.1f %d %d %d\n", g->sb.repeater.active, g->sb.repeater.x,
            g->sb.repeater.y, g->sb.repeater.band, g->sb.repeater.power, g->sb.repeaterSpot);
    fclose(f);
    return 1;
}

static void sanitize_saved_sandbox(SeGame *g)
{
    int i;
    for (i = 0; i < g->sb.count; ++i) {
        if (SE_BANDS[g->sb.stations[i].band].needsUnlock && !g->progress.dampsUnlocked) {
            g->sb.stations[i].band = SE_BAND_1800;
            se_game_log(g, SE_LOG_WARN,
                        "Раскладка просила D-AMPS, но архив закрыт: станция переведена на 4G 1800.");
        }
        if (g->sb.stations[i].site >= 0) {
            const SeSite *s = &g->world.sites[g->sb.stations[i].site];
            g->sb.stations[i].x = s->x;
            g->sb.stations[i].y = s->y;
        }
    }
    mark_dirty(g);
}

int se_game_load(SeGame *g)
{
    FILE *f;
    char line[256];
    int loaded = 0;
    int savedCount = 0;
    int stationLines = 0;
    if (!g->savePath[0]) return 0;
    f = fopen(g->savePath, "r");
    if (!f) return 0;
    if (!fgets(line, sizeof(line), f) || strncmp(line, SAVE_HEADER, strlen(SAVE_HEADER)) != 0) {
        fclose(f);
        return 0;
    }
    memset(&g->sb.stations, 0, sizeof(g->sb.stations));
    g->sb.count = 0;
    while (fgets(line, sizeof(line), f)) {
        if (sscanf(line, "stars %d %d %d", &g->progress.stars[0], &g->progress.stars[1],
                   &g->progress.stars[2]) == 3) {
            loaded = 1;
        } else if (sscanf(line, "best %f %f %f", &g->progress.best[0], &g->progress.best[1],
                          &g->progress.best[2]) == 3) {
            loaded = 1;
        } else if (sscanf(line, "lessons %d %d %d", &g->progress.lessons[0], &g->progress.lessons[1],
                          &g->progress.lessons[2]) == 3) {
            loaded = 1;
        } else if (sscanf(line, "damps %d", &g->progress.dampsUnlocked) == 1) {
            loaded = 1;
        } else if (sscanf(line, "accent %d", &g->progress.accent) == 1) {
            g->progress.accent = se_clampi(g->progress.accent, 0, 7);
            loaded = 1;
        } else if (sscanf(line, "sound %d", &g->sound) == 1) {
            loaded = 1;
        } else if (sscanf(line, "water %d", &g->showWater) == 1) {
            g->showWater = g->showWater ? 1 : 0;
            loaded = 1;
        } else if (strncmp(line, "sandbox ", 8) == 0) {
            float traffic = 1.0f;
            int weather = 0, count = 0, preset = 0, incidents = 0;
            if (sscanf(line, "sandbox traffic %f weather %d count %d preset %d incidents %d", &traffic,
                       &weather, &count, &preset, &incidents) >= 3) {
                g->sb.traffic = se_clampf(traffic, 0.5f, 2.0f);
                g->sb.weather = se_clampi(weather, 0, 2);
                savedCount = se_clampi(count, 0, SE_SANDBOX_MAX);
                g->sb.preset = preset;
                g->sb.incidents = incidents;
                loaded = 1;
            }
        } else if (strncmp(line, "station ", 8) == 0) {
            SeStation st;
            if (read_station(line, &st) && stationLines < SE_SANDBOX_MAX) {
                st.active = 1;
                g->sb.stations[stationLines++] = st;
            }
        } else if (strncmp(line, "repeater ", 9) == 0) {
            int active = 0, band = SE_BAND_1800, power = 38, spot = 0;
            float x = 0.0f, y = 0.0f;
            if (sscanf(line, "repeater %d %f %f %d %d %d", &active, &x, &y, &band, &power, &spot) == 6) {
                g->sb.repeater.active = active ? 1 : 0;
                g->sb.repeater.x = x;
                g->sb.repeater.y = y;
                g->sb.repeater.band = se_clampi(band, 0, SE_BAND_COUNT - 1);
                g->sb.repeater.power = power;
                g->sb.repeaterSpot = se_clampi(spot, 0, 4);
            }
        }
    }
    fclose(f);
    g->sb.count = stationLines;
    if (savedCount > stationLines) g->sb.count = stationLines; /* trust the lines we parsed */
    g->sb.selected = g->sb.count > 0 ? 0 : -1;
    sanitize_saved_sandbox(g);
    g->session = 0; /* a restored save is progress, not a shift in progress */
    return loaded;
}

int se_game_export_layout(const SeGame *g, const char *path)
{
    FILE *f = fopen(path, "w");
    int i;
    if (!f) return 0;
    fprintf(f, "%s\n", LAYOUT_HEADER);
    fprintf(f, "traffic %.3f\n", g->sb.traffic);
    fprintf(f, "weather %d\n", g->sb.weather);
    fprintf(f, "count %d\n", g->sb.count);
    for (i = 0; i < g->sb.count; ++i) write_station(f, &g->sb.stations[i]);
    fprintf(f, "repeater %d %.1f %.1f %d %d %d\n", g->sb.repeater.active, g->sb.repeater.x,
            g->sb.repeater.y, g->sb.repeater.band, g->sb.repeater.power, g->sb.repeaterSpot);
    fclose(f);
    return 1;
}

int se_game_import_layout(SeGame *g, const char *path)
{
    FILE *f = fopen(path, "r");
    char line[256];
    SeStation stations[SE_SANDBOX_MAX];
    int count = 0, ok = 0, repActive = 0, repBand = SE_BAND_1800, repPower = 38, repSpot = 0;
    float traffic = 1.0f, repX = REP_SPOTS[0][0], repY = REP_SPOTS[0][1];
    int weather = 0;

    if (!f) return 0;
    if (!fgets(line, sizeof(line), f) || strncmp(line, LAYOUT_HEADER, strlen(LAYOUT_HEADER)) != 0) {
        fclose(f);
        return 0;
    }
    while (fgets(line, sizeof(line), f)) {
        if (sscanf(line, "traffic %f", &traffic) == 1) ok = 1;
        else if (sscanf(line, "weather %d", &weather) == 1) ok = 1;
        else if (strncmp(line, "count ", 6) == 0) ok = 1;
        else if (strncmp(line, "station ", 8) == 0) {
            SeStation st;
            if (count < SE_SANDBOX_MAX && read_station(line, &st)) stations[count++] = st;
        } else if (strncmp(line, "repeater ", 9) == 0) {
            if (sscanf(line, "repeater %d %f %f %d %d %d", &repActive, &repX, &repY, &repBand,
                       &repPower, &repSpot) != 6)
                return 0;
            ok = 1;
        } else if (line[0] != '\0' && line[0] != '\n' && line[0] != '#') {
            fclose(f);
            return 0; /* unknown line: refuse to silently load a broken layout */
        }
    }
    fclose(f);
    if (!ok) return 0;

    g->sb.count = count;
    memcpy(g->sb.stations, stations, sizeof(stations));
    g->sb.traffic = se_clampf(traffic, 0.5f, 2.0f);
    g->sb.weather = se_clampi(weather, 0, 2);
    g->sb.repeater.active = repActive ? 1 : 0;
    g->sb.repeater.x = repX;
    g->sb.repeater.y = repY;
    g->sb.repeater.band = se_clampi(repBand, 0, SE_BAND_COUNT - 1);
    g->sb.repeater.power = repPower;
    g->sb.repeaterSpot = se_clampi(repSpot, 0, 4);
    g->sb.selected = count > 0 ? 0 : -1;
    sanitize_saved_sandbox(g);
    se_game_log(g, SE_LOG_OK, "Раскладка загружена: %d БС, трафик %.0f%%.", count, g->sb.traffic * 100.0f);
    if (g->screen == SE_SCREEN_START) se_game_start(g, SE_MODE_SANDBOX);
    return 1;
}

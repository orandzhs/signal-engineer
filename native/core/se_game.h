/* SPDX-License-Identifier: AGPL-3.0-or-later
 * SPDX-FileCopyrightText: Copyright (C) 2026 orandzhs
 * Game state machine for the native port: three shifts + sandbox.
 */
#ifndef SE_GAME_H
#define SE_GAME_H

#include "se_content.h"
#include "se_rf.h"
#include "se_spectrum.h"
#include "se_world.h"

#define SE_SHIFT_COUNT 3
#define SE_MAX_LOG 64
#define SE_LOG_LEN 220
#define SE_NODE_COUNT 6
#define SE_LINK_COUNT 4
#define SE_M2_BUDGET 100
#define SE_SANDBOX_MAX 6

typedef enum SeScreen {
    SE_SCREEN_START = 0,
    SE_SCREEN_GAME,
    SE_SCREEN_DEBRIEF,
    SE_SCREEN_TRAINING,
    SE_SCREEN_MISSIONS,
    SE_SCREEN_PROFESSION,
    SE_SCREEN_PROJECT,
    SE_SCREEN_KNOWLEDGE
} SeScreen;

/* Menu tree, mirrored from the web start screen: a four-entry title menu whose
 * first item opens the play submenu, plus dialogs shared with the in-game menu. */
typedef enum SeMenuStep {
    SE_MENU_MAIN = 0,
    SE_MENU_PLAY,
    SE_MENU_NEW
} SeMenuStep;

typedef enum SeOverlay {
    SE_OVERLAY_NONE = 0,
    SE_OVERLAY_GAME,     /* «Меню» из игрового пульта */
    SE_OVERLAY_SETTINGS,
    SE_OVERLAY_QUIT
} SeOverlay;

typedef enum SeMode {
    SE_MODE_M1 = 0,
    SE_MODE_M2,
    SE_MODE_M3,
    SE_MODE_SANDBOX
} SeMode;

typedef enum SeSceneTab {
    SE_TAB_MAST = 0,
    SE_TAB_MAP,
    SE_TAB_PROFILE
} SeSceneTab;

typedef enum SeStationEdit {
    SE_EDIT_HEIGHT = 0,
    SE_EDIT_TILT,
    SE_EDIT_AZIMUTH,
    SE_EDIT_BAND,
    SE_EDIT_POWER,
    SE_EDIT_TRANSPORT
} SeStationEdit;

typedef enum SeLogKind {
    SE_LOG_INFO = 0,
    SE_LOG_OK,
    SE_LOG_WARN,
    SE_LOG_ERR
} SeLogKind;

typedef struct SeLogEntry {
    char text[SE_LOG_LEN];
    int kind;
} SeLogEntry;

typedef struct SeM1State {
    int nodes[SE_NODE_COUNT];
    int links[SE_LINK_COUNT];
    int mistakes;
    int checked;
    float score;
    int stars;
} SeM1State;

typedef struct SeM2State {
    SeStation stations[SE_MAX_STATIONS];
    int count;
    int selected;
    int checked;
    int mistakes;
    float score;
    int hintSite;
} SeM2State;

typedef struct SeM3State {
    int current;
    int inspected[3];
    int solved[3];
    int mistakes;
    float score;
    int stars;
    float rslPhase;
    float battery;
    int otdrOpen;
    int impulseKm;
    SeStation stations[2];
    int stationCount;
    SeRepeater repeater;
} SeM3State;

typedef struct SeSandboxState {
    SeStation stations[SE_MAX_STATIONS];
    int count;
    int selected;
    float traffic;
    int weather;
    SeRepeater repeater;
    int repeaterSpot;
    int preset;
    int incidents;
} SeSandboxState;

typedef struct SeProgress {
    int stars[SE_SHIFT_COUNT];
    float best[SE_SHIFT_COUNT];
    int lessons[3];
    int dampsUnlocked;
    int accent; /* gruvbox accent id, 2 = orange, kept with the save */
} SeProgress;

typedef struct SeGame {
    SeWorld world;
    SeSpectrum spectrum;
    SeScreen screen;
    SeScreen screenBeforeOverlay;
    SeMode mode;
    SeSceneTab tab;
    SeM1State m1;
    SeM2State m2;
    SeM3State m3;
    SeSandboxState sb;
    SeProgress progress;
    SeEval eval;
    SePointResult evalPoints[SE_MAX_DEMAND];
    SeLogEntry log[SE_MAX_LOG];
    int logCount;
    int evalDirty;
    int sound;
    int showWater;     /* покрытие на воде, как в настройках веб-версии */
    SeMenuStep menuStep;
    SeOverlay overlay;
    int session;       /* есть незавершённая смена: «Продолжить» активна */
    int mapLayer;      /* 0 coverage, 1 SINR, 2 relief */
    int whyTopic;      /* index into SE_KNOWLEDGE, -1 = closed */
    int knowledgeScroll;
    int trainingLesson;
    int trainingAnswered[3];
    int trainingPick;
    int pointerX, pointerY;
    int hintLevel;
    float time;
    float bannerTimer;
    char banner[SE_LOG_LEN];
    char savePath[512];
    int quit;
} SeGame;

void se_game_init(SeGame *g, const char *savePath);
void se_game_start(SeGame *g, SeMode mode);
void se_game_update(SeGame *g, float dt);
void se_game_log(SeGame *g, int kind, const char *fmt, ...);

/* Shift 1 */
void se_game_m1_install(SeGame *g, int node);
void se_game_m1_link(SeGame *g, int link);
int se_game_m1_check(SeGame *g);

/* Shift 2 */
int se_game_m2_place(SeGame *g, int site);
void se_game_m2_select(SeGame *g, int index);
void se_game_m2_edit(SeGame *g, int edit, int value);
int se_game_m2_cost(const SeGame *g);
int se_game_m2_check(SeGame *g);

/* Shift 3 */
void se_game_m3_inspect(SeGame *g);
void se_game_m3_action(SeGame *g, int action);

/* Sandbox */
void se_game_sandbox_reset(SeGame *g, int preset);
int se_game_sandbox_place(SeGame *g, int site);
void se_game_sandbox_select(SeGame *g, int index);
void se_game_sandbox_edit(SeGame *g, int edit, int value);
void se_game_sandbox_set_traffic(SeGame *g, float traffic);
void se_game_sandbox_weather(SeGame *g, int weather);
void se_game_sandbox_incident(SeGame *g, int incident);
void se_game_sandbox_repeater(SeGame *g, int enable);
void se_game_sandbox_repeater_band(SeGame *g, int band);
void se_game_sandbox_repeater_spot(SeGame *g, int spot);
void se_game_sandbox_reset_incidents(SeGame *g);

/* Shared queries */
const SeEval *se_game_eval(const SeGame *g);
const SePointResult *se_game_points(const SeGame *g);
const SeStation *se_game_stations(const SeGame *g, int *count);
int se_game_station_count(const SeGame *g);
int se_game_selected(const SeGame *g);
int se_game_budget_left(const SeGame *g);
const char *se_game_mode_code(const SeGame *g);
void se_game_fill_air(const SeGame *g, SeAir *air);
int se_game_find_knowledge(const char *id);

/* Progress / persistence */
void se_game_award(SeGame *g, int shift, float score);
void se_game_close_debrief(SeGame *g);
int se_game_save(const SeGame *g);
int se_game_load(SeGame *g);
int se_game_export_layout(const SeGame *g, const char *path);
int se_game_import_layout(SeGame *g, const char *path);
void se_game_reset_progress(SeGame *g);
void se_game_init_world(SeGame *g);

#endif /* SE_GAME_H */

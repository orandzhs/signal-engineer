/* SPDX-License-Identifier: AGPL-3.0-or-later
 * SPDX-FileCopyrightText: Copyright (C) 2026 orandzhs
 * Signal Engineer · experimental native port (C99 + SDL3).
 *
 * Usage:
 *   ./signal-engineer                      play
 *   ./signal-engineer --screen sandbox     jump to a screen
 *   ./signal-engineer --headless --shot s.png --frames 60
 *   ./signal-engineer --headless --script demo.txt
 */
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#include <SDL3/SDL.h>
/* SDL3 dropped SDL2's separate main library: the WinMain wrapper that a
 * -mwindows build needs is defined in this header, in the translation unit
 * that holds main(). Console builds pass -DSDL_MAIN_HANDLED (see the
 * Makefile/CMake) so their main() is left alone. */
#include <SDL3/SDL_main.h>

#include "../core/se_game.h"
#include "../core/se_spectrum.h"
#include "audio.h"
#include "backdrop.h"
#include "draw.h"
#include "scene.h"
#include "ui.h"
#include "views.h"
#include <stdlib.h>

#define L_W 1440
#define L_H 900
#define MAX_SCRIPT 512

typedef struct ScriptCmd {
    char op[24];
    float a, b;
    int n;
    char text[256];
} ScriptCmd;

typedef struct App {
    SDL_Window *window;
    SDL_Renderer *renderer;
    SeDraw draw;
    SeUi ui;
    SeAudio audio;
    SeGame game;
    float mx, my;
    int mouseDown;
    int clicked;
    int scroll;
    int pendingKey;
    int quit;
    int headless;
    int frames;
    int framesLeft;
    int shotScale;
    const char *shotPath;
    ScriptCmd script[MAX_SCRIPT];
    int scriptCount;
    int scriptIndex;
    int scriptWait;
    int scriptFailures;
    int scriptEndShot;
    char shotRequest[512];
    int exitCode;
    float time;
} App;

/* --------------------------------------------------------------- helpers */

static const char *screen_name(SeScreen s)
{
    switch (s) {
    case SE_SCREEN_START: return "start";
    case SE_SCREEN_GAME: return "game";
    case SE_SCREEN_DEBRIEF: return "debrief";
    case SE_SCREEN_TRAINING: return "training";
    case SE_SCREEN_MISSIONS: return "missions";
    case SE_SCREEN_PROFESSION: return "profession";
    case SE_SCREEN_PROJECT: return "project";
    default: return "knowledge";
    }
}

static void load_save(App *app)
{
    if (!se_game_load(&app->game)) {
        se_game_log(&app->game, SE_LOG_INFO, "Сохранения нет — начинаем с чистого прогресса.");
    } else {
        se_game_log(&app->game, SE_LOG_OK, "Прогресс загружен: смены %d/3.",
                    (app->game.progress.stars[0] > 0) + (app->game.progress.stars[1] > 0) +
                        (app->game.progress.stars[2] > 0));
    }
}

/* ------------------------------------------------------------- scripting */

static int parse_script(App *app, const char *path)
{
    FILE *f = fopen(path, "r");
    char line[512];
    if (!f) {
        printf("script: cannot open %s\n", path);
        return 0;
    }
    while (fgets(line, sizeof(line), f) && app->scriptCount < MAX_SCRIPT) {
        char op[24] = { 0 };
        ScriptCmd *cmd = &app->script[app->scriptCount];
        memset(cmd, 0, sizeof(*cmd));
        if (line[0] == '#' || line[0] == '\n' || line[0] == '\r') continue;
        if (sscanf(line, "%23s", op) != 1) continue;
        snprintf(cmd->op, sizeof(cmd->op), "%s", op);
        if (strcmp(op, "wait") == 0) {
            sscanf(line, "%*s %d", &cmd->n);
        } else if (strcmp(op, "move") == 0 || strcmp(op, "click") == 0) {
            sscanf(line, "%*s %f %f", &cmd->a, &cmd->b);
        } else if (strcmp(op, "key") == 0) {
            sscanf(line, "%*s %255s", cmd->text);
        } else if (strcmp(op, "start") == 0) {
            sscanf(line, "%*s %255s", cmd->text);
        } else if (strcmp(op, "shot") == 0) {
            sscanf(line, "%*s %255s", cmd->text);
        } else if (strcmp(op, "expect") == 0) {
            sscanf(line, "%*s %255s", cmd->text);
        } else if (strcmp(op, "scroll") == 0) {
            sscanf(line, "%*s %d", &cmd->n);
        } else if (strcmp(op, "quit") == 0) {
            /* no arguments */
        } else {
            printf("script: unknown command '%s', skipped\n", op);
            continue;
        }
        app->scriptCount++;
    }
    fclose(f);
    return 1;
}

static int key_from_name(const char *name)
{
    if (strcmp(name, "esc") == 0) return SDLK_ESCAPE;
    if (strcmp(name, "enter") == 0) return SDLK_RETURN;
    if (strcmp(name, "m") == 0) return SDLK_M;
    if (strcmp(name, "h") == 0) return SDLK_H;
    if (strcmp(name, "1") == 0) return SDLK_1;
    if (strcmp(name, "2") == 0) return SDLK_2;
    if (strcmp(name, "f11") == 0) return SDLK_F11;
    return 0;
}

/* One command per frame: successive clicks must land in different frames,
 * otherwise they collapse into a single pointer position. */
static void script_step(App *app)
{
    while (app->scriptWait <= 0 && app->scriptIndex < app->scriptCount) {
        ScriptCmd *c = &app->script[app->scriptIndex++];
        int done = 1;
        if (strcmp(c->op, "wait") == 0) {
            app->scriptWait = c->n > 0 ? c->n : 1;
        } else if (strcmp(c->op, "move") == 0) {
            app->mx = c->a;
            app->my = c->b;
        } else if (strcmp(c->op, "click") == 0) {
            app->mx = c->a;
            app->my = c->b;
            app->clicked = 1;
            app->mouseDown = 1;
        } else if (strcmp(c->op, "scroll") == 0) {
            app->scroll = c->n;
        } else if (strcmp(c->op, "key") == 0) {
            app->pendingKey = key_from_name(c->text);
        } else if (strcmp(c->op, "start") == 0) {
            if (strcmp(c->text, "start") == 0) app->game.screen = SE_SCREEN_START;
            else if (strcmp(c->text, "training") == 0) app->game.screen = SE_SCREEN_TRAINING;
            else if (strcmp(c->text, "missions") == 0) app->game.screen = SE_SCREEN_MISSIONS;
            else if (strcmp(c->text, "profession") == 0) app->game.screen = SE_SCREEN_PROFESSION;
            else if (strcmp(c->text, "project") == 0) app->game.screen = SE_SCREEN_PROJECT;
            else if (strcmp(c->text, "debrief") == 0) {
                if (app->game.mode != SE_MODE_M1 || app->game.m1.checked) app->game.screen = SE_SCREEN_DEBRIEF;
                else {
                    se_game_m1_check(&app->game);
                }
            } else if (strcmp(c->text, "m1") == 0) se_game_start(&app->game, SE_MODE_M1);
            else if (strcmp(c->text, "m2") == 0) se_game_start(&app->game, SE_MODE_M2);
            else if (strcmp(c->text, "m3") == 0) se_game_start(&app->game, SE_MODE_M3);
            else if (strcmp(c->text, "sandbox") == 0) se_game_start(&app->game, SE_MODE_SANDBOX);
        } else if (strcmp(c->op, "shot") == 0) {
            snprintf(app->shotRequest, sizeof(app->shotRequest), "%s", c->text);
        } else if (strcmp(c->op, "expect") == 0) {
            const char *actual = screen_name(app->game.screen);
            if (strcmp(c->text, actual) != 0) {
                printf("script: EXPECT %s but screen is %s\n", c->text, actual);
                app->scriptFailures++;
            } else {
                printf("script: expect %s ok\n", c->text);
            }
        } else if (strcmp(c->op, "quit") == 0) {
            app->quit = 1;
            return;
        }
        (void)done;
        return; /* one command per frame */
    }
    if (app->scriptWait > 0) app->scriptWait--;
}

/* ------------------------------------------------------------------ keys */

static void handle_key(App *app, int key)
{
    SeGame *g = &app->game;
    if (key == SDLK_ESCAPE) {
        /* Same ladder as the web build: dialog, help, pause menu, menu step, exit. */
        if (g->whyTopic >= 0) {
            g->whyTopic = -1;
        } else if (g->overlay != SE_OVERLAY_NONE) {
            g->overlay = SE_OVERLAY_NONE;
        } else if (g->screen == SE_SCREEN_GAME) {
            g->overlay = SE_OVERLAY_GAME;
        } else if (g->screen == SE_SCREEN_START) {
            if (g->menuStep != SE_MENU_MAIN) g->menuStep = SE_MENU_MAIN;
            else app->quit = 1;
        } else if (g->screen == SE_SCREEN_DEBRIEF) {
            se_game_close_debrief(g);
        } else {
            g->screen = SE_SCREEN_START;
            g->menuStep = SE_MENU_MAIN;
        }
    } else if (key == SDLK_F11) {
        Uint32 flags = SDL_GetWindowFlags(app->window);
        SDL_SetWindowFullscreen(app->window, (flags & SDL_WINDOW_FULLSCREEN) ? false : true);
    } else if (key == SDLK_M) {
        g->sound = !g->sound;
    } else if (key == SDLK_H) {
        if (g->screen == SE_SCREEN_GAME) g->hintLevel = g->hintLevel ? 0 : 1;
    } else if (key == SDLK_RETURN) {
        if (g->screen == SE_SCREEN_DEBRIEF) se_game_start(g, SE_MODE_SANDBOX);
        else if (g->screen == SE_SCREEN_START) {
            int next = 0, i;
            for (i = 0; i < SE_SHIFT_COUNT; ++i) {
                if (g->progress.stars[i] == 0) {
                    next = i;
                    break;
                }
            }
            se_game_start(g, (SeMode)next);
        }
    } else if (key == SDLK_1 || key == SDLK_2) {
        if (g->screen == SE_SCREEN_GAME) g->tab = (key == SDLK_1) ? 0 : 1;
    }
}

/* ------------------------------------------------------------------ draw */

static void draw_frame(App *app)
{
    SeGame *g = &app->game;
    SeDraw *d = &app->draw;
    SeUi *ui = &app->ui;
    int modal = g->whyTopic >= 0;

    se_ui_begin(ui, d, app->mx, app->my, app->mouseDown, app->clicked, app->scroll, app->time);
    se_set(d, C_BG0);
    SDL_RenderClear(d->r);

    /* An open dialog owns the pointer: widgets under it must not react. */
    ui->blocked = (g->overlay != SE_OVERLAY_NONE) ? 1 : 0;
    if (modal) ui->consumedClick = 1;
    /* The title screen paints the photo edge to edge, so its bar comes after
     * the view; every other screen keeps the bar behind its content. */
    int title = (g->screen == SE_SCREEN_START);
    if (!title) se_view_topbar(d, ui, g);
    switch (g->screen) {
    case SE_SCREEN_START: se_view_start(d, ui, g); break;
    case SE_SCREEN_GAME: se_view_console(d, ui, g); break;
    case SE_SCREEN_MISSIONS: se_view_missions(d, ui, g); break;
    case SE_SCREEN_DEBRIEF: se_view_debrief(d, ui, g); break;
    case SE_SCREEN_TRAINING: se_view_training(d, ui, g); break;
    case SE_SCREEN_PROFESSION: se_view_profession(d, ui, g); break;
    case SE_SCREEN_PROJECT: se_view_project(d, ui, g); break;
    default: se_view_start(d, ui, g); break;
    }
    if (title) se_view_topbar(d, ui, g);
    if (modal) {
        ui->consumedClick = 0;
        se_view_knowledge(d, ui, g);
    }
    se_view_overlay(d, ui, g);
    if (ui->clickUsed && app->audio.ready) se_audio_click(&app->audio);

    app->mx = -1000.0f;
    app->my = -1000.0f;
}

/* ------------------------------------------------------------------- main */

static void usage(void)
{
    printf("Signal Engineer · experimental C99 + SDL3 port %s\n\n", SE_VERSION);
    printf("Usage: signal-engineer [options]\n");
    printf("  --screen start|game|missions|training|profession|project\n");
    printf("  --mode m1|m2|m3|sandbox        start a shift on launch\n");
    printf("  --save PATH                    progress file (default: SDL pref path)\n");
    printf("  --headless                     dummy video driver (no window)\n");
    printf("  --frames N                     render N frames then exit\n");
    printf("  --shot PATH                    save a PNG screenshot\n");
    printf("  --shot-scale N                 downscale the screenshot 1..3\n");
    printf("  --script PATH                  run a UI script (see native/docs/scripts)\n");
    printf("  --no-audio                     do not open an audio device\n");
    printf("  --help                         this text\n");
}

int main(int argc, char **argv)
{
    App app;
    const char *screenArg = NULL, *modeArg = NULL, *scriptArg = NULL, *saveArg = NULL;
    int noAudio = 0;
    Uint64 last;
    SDL_Event e;

    memset(&app, 0, sizeof(app));
    app.mx = -1000.0f;
    app.my = -1000.0f;
    app.frames = 0;
    app.shotScale = 1;
    app.exitCode = 0;

    for (int i = 1; i < argc; ++i) {
        const char *a = argv[i];
        if (strcmp(a, "--help") == 0) {
            usage();
            return 0;
        } else if (strcmp(a, "--headless") == 0) {
            app.headless = 1;
        } else if (strcmp(a, "--no-audio") == 0) {
            noAudio = 1;
        } else if (strcmp(a, "--frames") == 0 && i + 1 < argc) {
            app.frames = atoi(argv[++i]);
        } else if (strcmp(a, "--shot") == 0 && i + 1 < argc) {
            app.shotPath = argv[++i];
        } else if (strcmp(a, "--shot-scale") == 0 && i + 1 < argc) {
            app.shotScale = atoi(argv[++i]);
        } else if (strcmp(a, "--save") == 0 && i + 1 < argc) {
            saveArg = argv[++i];
        } else if (strcmp(a, "--screen") == 0 && i + 1 < argc) {
            screenArg = argv[++i];
        } else if (strcmp(a, "--mode") == 0 && i + 1 < argc) {
            modeArg = argv[++i];
        } else if (strcmp(a, "--script") == 0 && i + 1 < argc) {
            scriptArg = argv[++i];
        } else {
            printf("unknown option: %s\n", a);
            usage();
            return 2;
        }
    }

    if (app.headless) SDL_SetHint(SDL_HINT_VIDEO_DRIVER, "dummy");
    if (!SDL_Init(SDL_INIT_VIDEO | SDL_INIT_EVENTS)) {
        printf("SDL_Init failed: %s\n", SDL_GetError());
        return 1;
    }

    app.window = SDL_CreateWindow("Signal Engineer · C99 + SDL3", L_W, L_H, SDL_WINDOW_RESIZABLE);
    if (!app.window) {
        printf("SDL_CreateWindow failed: %s\n", SDL_GetError());
        SDL_Quit();
        return 1;
    }
    app.renderer = SDL_CreateRenderer(app.window, app.headless ? "software" : NULL);
    if (!app.renderer) app.renderer = SDL_CreateRenderer(app.window, "software");
    if (!app.renderer) {
        printf("SDL_CreateRenderer failed: %s\n", SDL_GetError());
        SDL_DestroyWindow(app.window);
        SDL_Quit();
        return 1;
    }
    SDL_SetRenderVSync(app.renderer, 1);
    SDL_SetRenderLogicalPresentation(app.renderer, L_W, L_H, SDL_LOGICAL_PRESENTATION_LETTERBOX);

    if (!se_draw_init(&app.draw, app.renderer)) {
        printf("draw init failed\n");
        return 1;
    }

    se_game_init(&app.game, NULL);
    if (saveArg) {
        snprintf(app.game.savePath, sizeof(app.game.savePath), "%s", saveArg);
    } else {
        char *pref = SDL_GetPrefPath("orandzhs", "signal-engineer");
        if (pref) {
            snprintf(app.game.savePath, sizeof(app.game.savePath), "%sprogress.txt", pref);
            SDL_free(pref);
        }
    }
    load_save(&app);
    se_theme_accent(app.game.progress.accent); /* gruvbox accent from the save */
    app.game.screen = SE_SCREEN_START;

    if (modeArg) {
        if (strcmp(modeArg, "m1") == 0) se_game_start(&app.game, SE_MODE_M1);
        else if (strcmp(modeArg, "m2") == 0) se_game_start(&app.game, SE_MODE_M2);
        else if (strcmp(modeArg, "m3") == 0) se_game_start(&app.game, SE_MODE_M3);
        else se_game_start(&app.game, SE_MODE_SANDBOX);
    }
    if (screenArg) {
        if (strcmp(screenArg, "game") == 0) app.game.screen = SE_SCREEN_GAME;
        else if (strcmp(screenArg, "missions") == 0) app.game.screen = SE_SCREEN_MISSIONS;
        else if (strcmp(screenArg, "training") == 0) app.game.screen = SE_SCREEN_TRAINING;
        else if (strcmp(screenArg, "profession") == 0) app.game.screen = SE_SCREEN_PROFESSION;
        else if (strcmp(screenArg, "project") == 0) app.game.screen = SE_SCREEN_PROJECT;
        else if (strcmp(screenArg, "debrief") == 0) app.game.screen = SE_SCREEN_DEBRIEF;
        else app.game.screen = SE_SCREEN_START;
    }
    if (scriptArg && !parse_script(&app, scriptArg)) {
        return 2;
    }

    if (!noAudio) {
        if (!se_audio_init(&app.audio)) {
            app.audio.ready = 0;
        }
    }
    app.audio.sounds = app.game.sound;

    if (app.headless && app.frames == 0) app.frames = 10;
    app.framesLeft = app.frames;
    last = SDL_GetPerformanceCounter();
    app.time = 0.0f;

    while (!app.quit) {
        Uint64 now = SDL_GetPerformanceCounter();
        float dt = (float)((double)(now - last) /
                           (double)SDL_GetPerformanceFrequency());
        if (dt > 0.1f) dt = 0.1f;
        last = now;
        app.time += dt;

        app.clicked = 0;
        app.scroll = 0;
        if (app.scriptIndex < app.scriptCount) script_step(&app);

        while (SDL_PollEvent(&e)) {
            SDL_ConvertEventToRenderCoordinates(app.renderer, &e);
            switch (e.type) {
            case SDL_EVENT_QUIT:
                app.quit = 1;
                break;
            case SDL_EVENT_KEY_DOWN:
                if (e.key.key == SDLK_ESCAPE && e.key.repeat) break;
                handle_key(&app, (int)e.key.key);
                break;
            case SDL_EVENT_MOUSE_MOTION:
                app.mx = e.motion.x;
                app.my = e.motion.y;
                break;
            case SDL_EVENT_MOUSE_BUTTON_DOWN:
                if (e.button.button == SDL_BUTTON_LEFT) {
                    app.mx = e.button.x;
                    app.my = e.button.y;
                    app.mouseDown = 1;
                    app.clicked = 1;
                }
                break;
            case SDL_EVENT_MOUSE_BUTTON_UP:
                if (e.button.button == SDL_BUTTON_LEFT) app.mouseDown = 0;
                break;
            case SDL_EVENT_MOUSE_WHEEL:
                app.scroll += (int)e.wheel.y;
                break;
            default:
                break;
            }
        }
        if (app.pendingKey) {
            handle_key(&app, app.pendingKey);
            app.pendingKey = 0;
        }

        if (!app.game.sound) app.game.spectrum.listening = 0;
        if (app.game.sound != app.audio.sounds) app.audio.sounds = app.game.sound;
        app.audio.listening = app.game.spectrum.listening;
        {
            SeAir air;
            se_game_fill_air(&app.game, &air);
            app.audio.timbre = se_spectrum_timbre(&app.game.spectrum, &air);
            app.audio.paused = (app.game.screen != SE_SCREEN_GAME) || app.game.whyTopic >= 0;
        }
        se_game_update(&app.game, dt);
        se_audio_pump(&app.audio, dt);

        draw_frame(&app);
        if (app.game.quit) app.quit = 1;

        /* Script screenshots / CLI screenshot (captured before present). */
        if (app.shotRequest[0]) {
            if (se_screenshot_png(&app.draw, L_W, L_H, app.shotRequest, app.shotScale))
                printf("shot: %s\n", app.shotRequest);
            else
                printf("shot failed: %s\n", app.shotRequest);
            app.shotRequest[0] = 0;
        }
        if (app.framesLeft > 0) {
            app.framesLeft--;
            if (app.framesLeft == 0) {
                if (app.shotPath) {
                    if (se_screenshot_png(&app.draw, L_W, L_H, app.shotPath, app.shotScale))
                        printf("shot: %s\n", app.shotPath);
                    else
                        printf("shot failed: %s\n", app.shotPath);
                }
                if (app.scriptCount == 0) app.quit = 1;
            }
        }

        SDL_RenderPresent(app.renderer);

        if (app.clicked) {
            /* A scripted click is a press+release inside one frame. */
            app.mouseDown = 0;
        }
        if (app.scriptIndex >= app.scriptCount && app.scriptCount > 0 && app.scriptWait <= 0 &&
            !app.quit) {
            /* Give the UI a couple of frames to settle after the last command. */
            static int settle = 0;
            if (++settle > 3) app.quit = 1;
        }
    }

    if (app.scriptCount > 0) {
        printf("script: %d commands, %d failures\n", app.scriptCount, app.scriptFailures);
        app.exitCode = app.scriptFailures ? 1 : 0;
    }
    se_audio_shutdown(&app.audio);
    se_backdrop_shutdown(&app.draw);
    se_draw_shutdown(&app.draw);
    SDL_DestroyRenderer(app.renderer);
    SDL_DestroyWindow(app.window);
    SDL_Quit();
    return app.exitCode;
}

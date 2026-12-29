# SPDX-License-Identifier: AGPL-3.0-or-later
# SPDX-FileCopyrightText: Copyright (C) 2026 orandzhs
#
# Signal Engineer · experimental C99 + SDL3 build.
#
#   make                  build ./signal-engineer (SDL3 required)
#   make test             build and run the headless core tests (no SDL)
#   make run              build and start the game
#   make clean
#
# SDL3 lookup order:
#   1. SDL3_PREFIX=/path/to/sdl3 (folder with include/ and lib/)
#   2. pkg-config sdl3
#   3. system headers + -lSDL3
#
# On Windows the build is a GUI (-mwindows) executable by default; the WinMain
# it needs comes from <SDL3/SDL_main.h>, since SDL3 has no SDL3main library.
# SDL3_MAIN=0 switches to a console executable with visible stdout.
# CMakeLists.txt offers the same targets if you prefer cmake.

CC      ?= cc
CSTD    ?= -std=c99
OPT     ?= -O2
WARN    ?= -Wall -Wextra -Wpedantic -Wshadow
CFLAGS  ?= $(CSTD) $(OPT) $(WARN)
CPPFLAGS += -D_POSIX_C_SOURCE=200809L -DSE_VERSION=\"0.1.0\"

BUILD   := build
CORE_SRC := \
	core/se_math.c \
	core/se_font.c \
	core/se_font_data.c \
	core/se_bg_data.c \
	core/se_world.c \
	core/se_rf.c \
	core/se_spectrum.c \
	core/se_content.c \
	core/se_game.c
APP_SRC := \
	app/main.c \
	app/draw.c \
	app/ui.c \
	app/theme.c \
	app/views.c \
	app/scene.c \
	app/audio.c \
	app/backdrop.c

CORE_OBJ := $(patsubst %.c,$(BUILD)/%.o,$(CORE_SRC))
APP_OBJ  := $(patsubst %.c,$(BUILD)/%.o,$(APP_SRC))

SDL_CFLAGS := $(shell pkg-config --cflags sdl3 2>/dev/null)
SDL_LIBS   := $(shell pkg-config --libs sdl3 2>/dev/null)
ifeq ($(strip $(SDL_LIBS)),)
ifneq ($(strip $(SDL3_PREFIX)),)
SDL_CFLAGS := -I$(SDL3_PREFIX)/include
SDL_LIBS   := -L$(SDL3_PREFIX)/lib -lSDL3
else
SDL_LIBS   := -lSDL3
endif
endif

# The wrapper belongs to our recipe, not to whatever pkg-config shipped.
override SDL_LIBS := $(filter-out -mwindows -lmingw32 -lSDL3main -lSDL3_main,$(SDL_LIBS))

# Windows: SDL3 has no main library (that was SDL2's -lSDL2main). The WinMain
# wrapper a -mwindows build needs is defined by <SDL3/SDL_main.h>, which
# app/main.c includes, so the link line only needs -mwindows.
# `make SDL3_MAIN=0` builds a console executable instead: stdout of
# --headless/--script stays visible, and SDL_MAIN_HANDLED keeps main() as main().
ifeq ($(OS),Windows_NT)
SDL3_MAIN ?= 1
ifeq ($(SDL3_MAIN),1)
override SDL_LIBS += -mwindows
else
CPPFLAGS += -DSDL_MAIN_HANDLED
endif
endif

LDLIBS  := $(SDL_LIBS) -lm

all: signal-engineer

signal-engineer: $(CORE_OBJ) $(APP_OBJ)
	$(CC) $(CFLAGS) -o $@ $^ $(LDLIBS)

$(BUILD)/%.o: %.c
	@mkdir -p $(dir $@)
	$(CC) $(CFLAGS) $(CPPFLAGS) $(SDL_CFLAGS) -Icore -MMD -MP -c $< -o $@

# Header dependencies: SeDraw and the font tables are shared by every unit, so
# a stale object here silently corrupts the UI. -MP keeps deleted headers quiet.
-include $(CORE_OBJ:.o=.d) $(APP_OBJ:.o=.d) $(BUILD)/tests/test_core.d

$(BUILD)/test_core: $(CORE_OBJ) $(BUILD)/tests/test_core.o
	$(CC) $(CFLAGS) -o $@ $^ -lm

$(BUILD)/tests/%.o: tests/%.c
	@mkdir -p $(dir $@)
	$(CC) $(CFLAGS) $(CPPFLAGS) -Icore -MMD -MP -c $< -o $@

test: $(BUILD)/test_core
	./$(BUILD)/test_core

run: signal-engineer
	./signal-engineer

clean:
	rm -rf $(BUILD) signal-engineer

.PHONY: all test run clean

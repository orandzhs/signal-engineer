# SPDX-License-Identifier: AGPL-3.0-or-later
# SPDX-FileCopyrightText: Copyright (C) 2026 orandzhs
cmake_minimum_required(VERSION 3.16)
project(signal_engineer C)

set(CMAKE_C_STANDARD 99)
set(CMAKE_C_STANDARD_REQUIRED ON)
if(NOT CMAKE_BUILD_TYPE)
  set(CMAKE_BUILD_TYPE Release)
endif()

# SDL3: prefer the official CMake package, fall back to pkg-config.
find_package(SDL3 QUIET CONFIG)
if(TARGET SDL3::SDL3)
  set(SE_SDL_TARGET SDL3::SDL3)
else()
  find_package(PkgConfig REQUIRED)
  pkg_check_modules(SDL3 REQUIRED IMPORTED_TARGET sdl3)
  set(SE_SDL_TARGET PkgConfig::SDL3)
endif()

if(MSVC)
  add_compile_options(/utf-8 /W3)
else()
  add_compile_options(-Wall -Wextra -Wpedantic -Wshadow)
endif()

add_library(se_core STATIC
  core/se_math.c
  core/se_font.c
  core/se_font_data.c
  core/se_bg_data.c
  core/se_world.c
  core/se_rf.c
  core/se_spectrum.c
  core/se_content.c
  core/se_game.c
)
target_include_directories(se_core PUBLIC core)
target_link_libraries(se_core PUBLIC m)

add_executable(signal-engineer
  app/main.c
  app/draw.c
  app/ui.c
  app/theme.c
  app/views.c
  app/scene.c
  app/audio.c
  app/backdrop.c
)
target_compile_definitions(signal-engineer PRIVATE SE_VERSION="0.1.0")
target_include_directories(signal-engineer PRIVATE app)
target_link_libraries(signal-engineer PRIVATE se_core ${SE_SDL_TARGET})

# Windows: a GUI executable needs WinMain, which <SDL3/SDL_main.h> defines in
# app/main.c -- SDL3 has no separate main library (SDL3::SDL3main does not
# exist). -DSE_CONSOLE=ON keeps the console subsystem, where the stdout of
# --headless/--script stays visible and SDL_MAIN_HANDLED leaves main() alone.
option(SE_CONSOLE "Build a console executable on Windows" OFF)
if(WIN32)
  if(SE_CONSOLE)
    target_compile_definitions(signal-engineer PRIVATE SDL_MAIN_HANDLED)
  else()
    set_target_properties(signal-engineer PROPERTIES WIN32_EXECUTABLE TRUE)
  endif()
endif()

# Headless core tests (no SDL, no window): ctest or `make test`.
enable_testing()
add_executable(test_core tests/test_core.c)
target_link_libraries(test_core PRIVATE se_core)
add_test(NAME core COMMAND test_core)

install(TARGETS signal-engineer RUNTIME DESTINATION bin)

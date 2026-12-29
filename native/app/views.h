/* SPDX-License-Identifier: AGPL-3.0-or-later
 * SPDX-FileCopyrightText: Copyright (C) 2026 orandzhs
 */
#ifndef SE_VIEWS_H
#define SE_VIEWS_H

#include "ui.h"

#include "../core/se_game.h"

void se_view_topbar(SeDraw *d, SeUi *ui, SeGame *g);
void se_view_start(SeDraw *d, SeUi *ui, SeGame *g);
void se_view_console(SeDraw *d, SeUi *ui, SeGame *g);
void se_view_missions(SeDraw *d, SeUi *ui, SeGame *g);
void se_view_debrief(SeDraw *d, SeUi *ui, SeGame *g);
void se_view_training(SeDraw *d, SeUi *ui, SeGame *g);
void se_view_profession(SeDraw *d, SeUi *ui, SeGame *g);
void se_view_project(SeDraw *d, SeUi *ui, SeGame *g);
void se_view_knowledge(SeDraw *d, SeUi *ui, SeGame *g);
/* Modals that sit above any screen: game menu, settings, quit confirmation. */
void se_view_overlay(SeDraw *d, SeUi *ui, SeGame *g);

#endif /* SE_VIEWS_H */

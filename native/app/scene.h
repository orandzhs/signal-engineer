/* SPDX-License-Identifier: AGPL-3.0-or-later
 * SPDX-FileCopyrightText: Copyright (C) 2026 orandzhs
 * Scene drawing: map, mast, beam profile / OTDR, SDR panel.
 */
#ifndef SE_SCENE_H
#define SE_SCENE_H

#include "ui.h"

#include "../core/se_game.h"

void se_scene_map(SeDraw *d, SeUi *ui, SeGame *g, SeRect rect);
void se_scene_mast(SeDraw *d, SeUi *ui, SeGame *g, SeRect rect);
void se_scene_profile(SeDraw *d, SeUi *ui, SeGame *g, SeRect rect);
void se_scene_sdr(SeDraw *d, SeUi *ui, SeGame *g, SeRect rect);
void se_scene_sdr_big(SeDraw *d, SeUi *ui, SeGame *g, SeRect rect);
void se_scene_signal_list(SeDraw *d, SeUi *ui, SeGame *g, SeRect rect);
/* Bare spectrum plot, used by the start screen analyzer. */
void se_scene_meter(SeDraw *d, const SeSpectrum *sp, SeRect rect);

#endif /* SE_SCENE_H */

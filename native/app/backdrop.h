/* SPDX-License-Identifier: AGPL-3.0-or-later
 * SPDX-FileCopyrightText: Copyright (C) 2026 orandzhs
 * Title-screen backdrop: the Primorye photo, the waterfall over its sky and the
 * foreground bushes, exactly as the web menu layers .start-landscape,
 * .start-waterfall and .start-foreground.
 */
#ifndef SE_BACKDROP_H
#define SE_BACKDROP_H

#include "draw.h"

void se_backdrop_draw(SeDraw *d, SeRect area);
void se_backdrop_shutdown(SeDraw *d);

#endif /* SE_BACKDROP_H */

/* SPDX-License-Identifier: AGPL-3.0-or-later
 * SPDX-FileCopyrightText: Copyright (C) 2026 orandzhs
 * Title-screen backdrop of the web build, baked to C tables.
 */
#ifndef SE_BG_DATA_H
#define SE_BG_DATA_H

#define SE_BG_W 384
#define SE_BG_H 289
#define SE_BG_COLORS 228

extern const unsigned char se_bg_palette[256 * 3];
extern const unsigned char se_bg_index[SE_BG_W * SE_BG_H];
extern const unsigned char se_bg_alpha[SE_BG_W * SE_BG_H / 2];

#endif /* SE_BG_DATA_H */

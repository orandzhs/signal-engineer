/* SPDX-License-Identifier: AGPL-3.0-or-later
 * SPDX-FileCopyrightText: Copyright (C) 2026 orandzhs
 * Antialiased proportional text, embedded so the build needs no SDL_ttf.
 */
#ifndef SE_FONT_DATA_H
#define SE_FONT_DATA_H

/* One UI scale per face: 1 annotations, 2 body, 3 subheads, 4 figures,
 * 5 section titles, 6 hero title. */
#define SE_FONT_SCALES 6

typedef struct SeGlyph {
    unsigned int cp;     /* Unicode code point */
    short adv;           /* pen advance, px */
    short bx, by;        /* ink offset from the pen / cap-top line, px */
    unsigned short w, h; /* ink size, px */
    unsigned short ax, ay; /* position in the alpha atlas */
} SeGlyph;

typedef struct SeFontSize {
    int px;      /* nominal pixel size of the face */
    int cap;     /* capital height, px */
    int lineh;   /* recommended line height, px */
    int ascent;  /* ascent above the baseline, px */
    int atlasW, atlasH;
    const SeGlyph *glyphs; /* sorted by code point */
    int count;
    const unsigned char *pixels; /* atlasW * atlasH coverage, row major */
} SeFontSize;

extern const SeFontSize se_font_sizes[SE_FONT_SCALES];

/* Byte of the atlas that the C string literals expand to. */
#define SE_FONT_ATLAS_BYTES(size) ((size)->atlasW * (size)->atlasH)

#endif /* SE_FONT_DATA_H */

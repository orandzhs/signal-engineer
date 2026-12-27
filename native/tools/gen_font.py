#!/usr/bin/env python3
# SPDX-License-Identifier: AGPL-3.0-or-later
# SPDX-FileCopyrightText: Copyright (C) 2026 orandzhs
"""Generate the antialiased text atlas of the native Signal Engineer build.

The port stays dependency-free at run time (SDL3 only, no SDL_ttf/freetype),
so the few text sizes the console needs are rasterised once, here, and embedded
as alpha coverage in native/core/se_font_data.c.  Text is proportional, hinted
and antialiased, so it reads like the web build instead of a pixel font.

    python3 native/tools/gen_font.py            # regenerate the C table
    python3 native/tools/gen_font.py --check    # list missing glyphs only

Requirements for regeneration only: ImageMagick (`convert`) and a DejaVu font
(``/usr/share/fonts/truetype/dejavu`` on most Linux boxes).  The characters are
scraped from the C sources, so the table only carries what the game prints.

Design notes
------------
* Five sizes cover the six UI scales of the pixel font the port started with:
  11/18/26/36/48 px, capital heights 8/13/19/26/35 px.  Small sizes use the
  regular face, from 26 px up the bold one, so headings keep their weight.
* Advances are rounded to whole pixels: text stays crisp at 1:1 and layout is
  deterministic across platforms.
* Glyph origins are relative to the cap-top line, the same convention the old
  bitmap font used, so every call site keeps its coordinates.
* DejaVu fonts are covered by the Bitstream Vera licence (free to embed);
  only the rasterised coverage of the characters in use is stored here.
"""

import argparse
import glob
import os
import re
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)

FONT_REGULAR = '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf'
FONT_BOLD = '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'

# (pixel size, bold) per UI scale 1..6: annotations, body, subheads, figures,
# section titles, hero title.
SIZES = [(11, False), (18, False), (26, True), (36, True), (48, True), (72, True)]

# Characters that only appear through runtime formatting or font fallbacks.
EXTRA = ' ?!·—-–«»№°±×÷=+-*/<>[]{}()#%&@_"\'`:;,.\\|~^'

PAD = 4  # canvas padding around a glyph, keeps negative bearings intact


class TTF:
    """Minimal TrueType reader: advance widths and cmap, nothing else."""

    def __init__(self, path):
        with open(path, 'rb') as f:
            d = self.d = f.read()
        num = int.from_bytes(d[4:6], 'big')
        self.tables = {}
        for i in range(num):
            off = 12 + i * 16
            tag = d[off:off + 4].decode('latin1')
            start, length = int.from_bytes(d[off + 8:off + 12], 'big'), int.from_bytes(
                d[off + 12:off + 16], 'big')
            self.tables[tag] = (start, length)
        head = self.tables['head'][0]
        self.upem = int.from_bytes(d[head + 18:head + 20], 'big')
        hhea = self.tables['hhea'][0]
        self.ascent = int.from_bytes(d[hhea + 4:hhea + 6], 'big', signed=True)
        self.descent = int.from_bytes(d[hhea + 6:hhea + 8], 'big', signed=True)
        self.nhmetrics = int.from_bytes(d[hhea + 34:hhea + 36], 'big')
        maxp = self.tables['maxp'][0]
        self.nglyphs = int.from_bytes(d[maxp + 4:maxp + 6], 'big')
        hmtx = self.tables['hmtx'][0]
        self.adv = [0] * self.nglyphs
        last = 0
        for i in range(self.nglyphs):
            if i < self.nhmetrics:
                last = int.from_bytes(d[hmtx + i * 4:hmtx + i * 4 + 2], 'big')
            self.adv[i] = last
        self.cmap = self._read_cmap()

    def _read_cmap(self):
        d = self.d
        base = self.tables['cmap'][0]
        count = int.from_bytes(d[base + 2:base + 4], 'big')
        best = None
        for i in range(count):
            off = base + 4 + i * 8
            plat, enc, sub = (int.from_bytes(d[off:off + 2], 'big'),
                              int.from_bytes(d[off + 2:off + 4], 'big'),
                              int.from_bytes(d[off + 4:off + 8], 'big'))
            sub += base
            fmt = int.from_bytes(d[sub:sub + 2], 'big')
            if (plat, enc) in ((3, 1), (3, 10), (0, 3), (0, 4)):
                best = (fmt, sub) if (best is None or fmt == 12) else best
        if best is None:
            raise SystemExit('no usable cmap subtable')
        fmt, sub = best
        table = {}
        if fmt == 4:
            seg_x2 = int.from_bytes(d[sub + 6:sub + 8], 'big')
            seg = seg_x2 // 2
            ends = [int.from_bytes(d[sub + 14 + i * 2:sub + 16 + i * 2], 'big') for i in range(seg)]
            starts_at = sub + 16 + seg_x2
            starts = [int.from_bytes(d[starts_at + i * 2:starts_at + i * 2 + 2], 'big')
                      for i in range(seg)]
            deltas_at = starts_at + seg_x2
            deltas = [int.from_bytes(d[deltas_at + i * 2:deltas_at + i * 2 + 2], 'big', signed=True)
                      for i in range(seg)]
            ranges_at = deltas_at + seg_x2
            ranges = [int.from_bytes(d[ranges_at + i * 2:ranges_at + i * 2 + 2], 'big')
                      for i in range(seg)]
            for i in range(seg):
                for cp in range(starts[i], min(ends[i], 0xFFFF) + 1):
                    if ranges[i] == 0:
                        gid = (cp + deltas[i]) & 0xFFFF
                    else:
                        at = ranges_at + i * 2 + ranges[i] + (cp - starts[i]) * 2
                        if at + 2 > len(d):
                            continue
                        gid = int.from_bytes(d[at:at + 2], 'big')
                        if gid:
                            gid = (gid + deltas[i]) & 0xFFFF
                    if gid:
                        table[cp] = gid
        else:
            groups = int.from_bytes(d[sub + 12:sub + 16], 'big')
            for i in range(groups):
                at = sub + 16 + i * 12
                start, end, gid = (int.from_bytes(d[at:at + 4], 'big'),
                                   int.from_bytes(d[at + 4:at + 8], 'big'),
                                   int.from_bytes(d[at + 8:at + 12], 'big'))
                for cp in range(start, end + 1):
                    table[cp] = gid + (cp - start)
        return table

    def advance_px(self, cp, px):
        gid = self.cmap.get(cp)
        if gid is None:
            return None
        return int(round(self.adv[gid] * px / self.upem))


def used_chars():
    """Every printable character the C sources can print."""
    chars = set(chr(c) for c in range(32, 127))
    chars.update(EXTRA)
    paths = sorted(glob.glob(os.path.join(ROOT, 'app', '*.c')) +
                   glob.glob(os.path.join(ROOT, 'core', '*.c')) +
                   glob.glob(os.path.join(ROOT, 'app', '*.h')))
    for path in paths:
        with open(path, encoding='utf-8') as f:
            for literal in re.findall(r'"((?:[^"\\]|\\.)*)"', f.read()):
                for ch in literal:
                    if ord(ch) >= 32 and ch not in '\\':
                        chars.add(ch)
    return sorted(chars)


def render(ch, px, font, width, height, baseline):
    """Alpha coverage of one glyph, as a list of rows of bytes."""
    text = ch.replace('%', '%%')
    raw = subprocess.run(
        ['convert', '-size', '%dx%d' % (width, height), 'xc:black',
         '-font', font, '-pointsize', str(px), '-kerning', '0', '-antialias',
         '-fill', 'white', '-annotate', '+%d+%d' % (PAD, baseline), text,
         '-depth', '8', 'pgm:-'],
        check=True, capture_output=True).stdout
    if not raw.startswith(b'P5'):
        raise SystemExit('unexpected convert output for %r' % ch)
    fields = []
    pos = 2
    while len(fields) < 3:
        while raw[pos:pos + 1] in b' \t\r\n':
            pos += 1
        if raw[pos:pos + 1] == b'#':
            while raw[pos:pos + 1] not in b'\r\n':
                pos += 1
            continue
        start = pos
        while raw[pos:pos + 1] not in b' \t\r\n':
            pos += 1
        fields.append(int(raw[start:pos]))
    w, h, _maxval = fields
    pos += 1
    data = raw[pos:pos + w * h]
    return [data[y * w:(y + 1) * w] for y in range(h)]


def cap_height(font, px, ascent):
    rows = render('H', px, font, 64, ascent + 24, ascent)
    ys = [y for y, row in enumerate(rows) if max(row) > 128]
    return max(ys) - min(ys) + 1


def build_size(px, bold, chars):
    font = FONT_BOLD if bold else FONT_REGULAR
    ttf = TTF(font)
    ascent = max(1, int(round(ttf.ascent * px / ttf.upem)))
    descent = max(1, int(round(-ttf.descent * px / ttf.upem)))
    cap = cap_height(font, px, ascent)
    glyphs, missing = [], []
    for ch in chars:
        cp = ord(ch)
        adv = ttf.advance_px(cp, px)
        if adv is None:
            missing.append(ch)
            continue
        if ch == ' ':
            glyphs.append({'cp': cp, 'adv': adv, 'bx': 0, 'by': 0, 'w': 0, 'h': 0, 'px': b''})
            continue
        rows = render(ch, px, font, adv + 2 * PAD, ascent + descent + 2 * PAD, PAD + ascent)
        xs, ys = [], []
        for y, row in enumerate(rows):
            for x, v in enumerate(row):
                if v:
                    xs.append(x)
                    ys.append(y)
        if not xs:  # whitespace-only glyph
            glyphs.append({'cp': cp, 'adv': adv, 'bx': 0, 'by': 0, 'w': 0, 'h': 0, 'px': b''})
            continue
        x0, x1, y0, y1 = min(xs), max(xs), min(ys), max(ys)
        w, h = x1 - x0 + 1, y1 - y0 + 1
        data = bytearray()
        for y in range(y0, y1 + 1):
            data.extend(rows[y][x0:x1 + 1])
        glyphs.append({
            'cp': cp, 'adv': adv,
            'bx': x0 - PAD,
            'by': (y0 - (PAD + ascent)) + cap,
            'w': w, 'h': h, 'px': bytes(data),
        })
    return {
        'px': px, 'cap': cap,
        'lineh': int(round(cap * 1.4)),
        'ascent': ascent,
        'glyphs': glyphs, 'missing': missing,
    }


def pack(glyphs, atlas_w=512):
    order = sorted(range(len(glyphs)), key=lambda i: (-glyphs[i]['h'], -glyphs[i]['w']))
    x = y = shelf = 0
    for i in order:
        g = glyphs[i]
        if g['w'] == 0 or g['h'] == 0:
            g['ax'] = g['ay'] = 0
            continue
        if x + g['w'] > atlas_w:
            x = 0
            y += shelf + 1
            shelf = 0
        g['ax'], g['ay'] = x, y
        x += g['w'] + 1
        shelf = max(shelf, g['h'])
    height = y + shelf + 1
    pixels = bytearray(atlas_w * height)
    for g in glyphs:
        if not g['w']:
            continue
        for row in range(g['h']):
            src = g['px'][row * g['w']:(row + 1) * g['w']]
            dst = (g['ay'] + row) * atlas_w + g['ax']
            pixels[dst:dst + g['w']] = src
    return atlas_w, height, bytes(pixels)


def hexdump(data):
    """Plain byte array: portable, no 4095-byte string literal limit."""
    out = []
    for start in range(0, len(data), 16):
        chunk = data[start:start + 16]
        out.append('    ' + ' '.join('0x%02x,' % b for b in chunk))
    return '\n'.join(out)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--check', action='store_true', help='only report missing glyphs')
    args = ap.parse_args()

    chars = used_chars()
    sizes = [build_size(px, bold, chars) for px, bold in SIZES]

    missing = sorted(set().union(*(set(s['missing']) for s in sizes)))
    if missing:
        print('missing in DejaVu: %s' % ' '.join('U+%04X' % ord(c) for c in missing))
        if args.check:
            return 0
    if args.check:
        print('%d characters, all present' % len(chars))
        return 0

    body = []
    for index, size in enumerate(sizes):
        w, h, pixels = pack(size['glyphs'])
        size['atlasW'], size['atlasH'], size['pixels'] = w, h, pixels
        body.append('/* %d px, capital height %d */' % (size['px'], size['cap']))
        body.append('static const unsigned char atlas_%d[] = {' % size['px'])
        body.append(hexdump(pixels))
        body.append('};')
        body.append('static const SeGlyph glyphs_%d[] = {' % size['px'])
        for g in sorted(size['glyphs'], key=lambda g: g['cp']):
            body.append('    { 0x%04X, %d, %d, %d, %d, %d, %d, %d },' % (
                g['cp'], g['adv'], g['bx'], g['by'], g['w'], g['h'], g['ax'], g['ay']))
        body.append('};')
        body.append('')

    table = []
    for index, size in enumerate(sizes):
        table.append('    { %d, %d, %d, %d, %d, %d, glyphs_%d, %d, atlas_%d },' % (
            size['px'], size['cap'], size['lineh'], size['ascent'], size['atlasW'],
            size['atlasH'], size['px'], len(size['glyphs']), size['px']))

    out = os.path.join(ROOT, 'core', 'se_font_data.c')
    with open(out, 'w', encoding='utf-8') as f:
        f.write('/* SPDX-License-Identifier: AGPL-3.0-or-later\n')
        f.write(' * SPDX-FileCopyrightText: Copyright (C) 2026 orandzhs\n')
        f.write(' * Generated by native/tools/gen_font.py from DejaVu Sans (Bitstream Vera\n')
        f.write(' * licence) -- do not edit by hand.  %d characters, %d sizes.\n' % (
            len(chars), len(SIZES)))
        f.write(' */\n')
        f.write('#include "se_font_data.h"\n\n')
        f.write('\n'.join(body))
        f.write('\nconst SeFontSize se_font_sizes[SE_FONT_SCALES] = {\n')
        f.write('\n'.join(table) + '\n};\n')

    total = sum(s['atlasW'] * s['atlasH'] for s in sizes)
    print('%s: %d chars, %d sizes, %d KiB of coverage' % (
        out, len(chars), len(SIZES), total // 1024))
    return 0


if __name__ == '__main__':
    sys.exit(main())

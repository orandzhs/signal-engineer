# SPDX-License-Identifier: AGPL-3.0-or-later
"""Optional: python tools/pack-primorye.py /path/to/tiles (NumPy, Pillow).

Input: NASA SRTM-GL1, N42E130.tif ... N44E133.tif (see NOTICE).
Output is embedded by build.mjs. No GIS tools or requests at game runtime.
"""
import base64
from pathlib import Path
import sys

import numpy as np
from PIL import Image


# Same local projection and NW origin as city.js. Odd samples coincide with
# the centres of the 994 x 934 coverage cells, including the last partial cells.
STEP = 0.125  # km
QUANTUM = 2   # metres
NX, NY = 1989, 1869


def resample(tiles):
    # One arc-second point grid; adjacent files share the outer row/column.
    mosaic = np.empty((3 * 3600 + 1, 4 * 3600 + 1), dtype=np.int16)
    for lat in range(42, 45):
        for lon in range(130, 134):
            x, y = (lon - 130) * 3600, (44 - lat) * 3600
            with Image.open(tiles / f'N{lat}E{lon}.tif') as tile:
                h = np.asarray(tile)
                if h.shape != (3601, 3601) or h.min() <= -32768:
                    raise ValueError(f'Invalid or void samples in {tile.filename}')
                mosaic[y:y+3601, x:x+3601] = h

    # Average over each 125 m footprint, not just one noisy source pixel.
    xs = 2.3 + (130 - 131.91 + np.arange(mosaic.shape[1]) / 3600) * 81.3
    ys = 2.9 + (43.13 - 45 + np.arange(mosaic.shape[0]) / 3600) * 111.1
    ix = np.searchsorted(xs, -116.4 + STEP * (np.arange(NX + 1) - 0.5))
    iy = np.searchsorted(ys, -132.7 + STEP * (np.arange(NY + 1) - 0.5))
    sums = np.add.reduceat(mosaic, iy, axis=0, dtype=np.int32)[:-1]
    sums = np.add.reduceat(sums, ix, axis=1, dtype=np.int32)[:, :-1]
    mean = sums / (np.diff(ix)[None, :] * np.diff(iy)[:, None])
    return np.rint(mean.clip(min=0) / QUANTUM).astype(np.int32)


def pack(grid):
    # Predict left + above - upper left. Zigzag the signed error and use
    # Rice(2) codes. Eight zero bits escape to a 12-bit literal or zero run.
    diff = np.diff(np.diff(grid, axis=1, prepend=0), axis=0, prepend=0)
    codes = np.where(diff < 0, -2 * diff - 1, 2 * diff).ravel().tolist()
    bits = bytearray()

    def write(n, width):
        bits.extend((n >> i) & 1 for i in reversed(range(width)))

    i = 0
    while i < len(codes):
        n = codes[i]
        i += 1
        if n == 0:
            start = i
            while i < min(start + 2047, len(codes)) and codes[i] == 0:
                i += 1
            if i - start >= 6:
                n = 2048 + i - start
            else:
                bits.extend([1, 0, 0] * (i - start + 1))
                continue
        elif n >= 2048:
            raise ValueError('DEM residual overflow')
        if n < 32:
            write(4 | (n & 3), 3 + (n >> 2))
        else:
            write(n, 20)
    return base64.b64encode(np.packbits(bits)).decode('ascii')


if __name__ == '__main__':
    data = pack(resample(Path(sys.argv[1])))
    output = Path(__file__).resolve().parents[1] / 'src' / 'city-elevation-data.js'
    output.write_text(
        '// Southern Primorye: NASA SRTM-GL1, resampled by tools/pack-primorye.py. See NOTICE.\n'
        f'export const DEM = {{ nx: {NX}, ny: {NY}, step: {STEP}, quantum: {QUANTUM} }};\n'
        f"export const DEM_DATA = '{data}';\n", encoding='ascii')

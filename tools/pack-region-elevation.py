# SPDX-License-Identifier: AGPL-3.0-or-later
"""Pack NASA SRTMGL1 GeoTIFF tiles intersecting Primorye.
Usage: python tools/pack-region-elevation.py /path/to/tiles
Requires NumPy and Pillow. Input provenance and revision: NOTICE.
Five arc-second samples (approximately 100–155 m); 2 m quantization.
No interpolation of ETOPO or synthetic terrain is used for these tiles.
"""
import json, runpy, sys
from pathlib import Path
import numpy as np
from PIL import Image

root = Path(__file__).resolve().parents[1]
pack = runpy.run_path(str(root / 'tools/pack-primorye.py'))['pack']
tiles = []
for path in sorted(Path(sys.argv[1]).glob('N*E*.tif')):
    lat, lon = int(path.stem[1:3]), int(path.stem[4:7])
    with Image.open(path) as image:
        grid = np.asarray(image)
        if grid.shape != (3601, 3601) or grid.min() <= -32768:
            raise ValueError(f'Invalid SRTM tile: {path}')
        sampled = np.rint(np.clip(grid[::5, ::5], 0, None) / 2).astype(np.int32)
    tiles.append(dict(id=path.stem, west=lon, north=lat+1, data=pack(sampled)))
    print(path.stem, flush=True)
(root / 'src/region-elevation-data.js').write_text(
    '// NASA SRTMGL1, five arc-second samples, 2 m quantization. See NOTICE.\n'
    'export const REGION_DEM={n:721,stepDeg:1/720,quantum:2};\n'
    'export const REGION_DEM_TILES=' + json.dumps(tiles, separators=(',', ':')) + ';\n')

#!/usr/bin/env python3
"""Clip OSM land WKB to Primorye (requires shapely). Input: osm.wkb.xz.
Source: gauteh/roaring-landmask, blob 10844381ceff6cac830a1085900c603eb115f2e1.
© OpenStreetMap contributors, ODbL 1.0. See NOTICE.
"""
import json
import lzma
from pathlib import Path
import sys
from shapely import from_wkb
from shapely.geometry import box

land = from_wkb(lzma.open(sys.argv[1], 'rb').read())
# Keep a margin around the playable rectangle; simplify by ~5 m, not kilometres.
region = box(130.40, 42.20, 133.56, 44.40)
polygons = []
for p in land.geoms:
    if p.intersects(region):
        clipped = p.intersection(region).simplify(0.00005, preserve_topology=True)
        for poly in ([clipped] if clipped.geom_type == 'Polygon' else clipped.geoms):
            if poly.geom_type == 'Polygon' and poly.area > 0.0000001:
                polygons.append([[[round(x, 6), round(y, 6)] for x, y in r.coords]
                                 for r in [poly.exterior, *poly.interiors]])
path = Path(__file__).resolve().parents[1] / 'src/city-map-data.js'
lines = path.read_text().splitlines()
lines[0] = '// Offline OSM coast/streets (ODbL), Natural Earth regional roads (public domain). See NOTICE.'
lines[1] = 'export const CITY_LAND = ' + json.dumps(polygons, separators=(',', ':')) + ';'
path.write_text('\n'.join(lines) + '\n')
print(len(polygons), 'land polygons;', sum(len(r) for p in polygons for r in p), 'vertices')

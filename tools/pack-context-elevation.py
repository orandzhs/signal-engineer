"""Extract the context DEM from PyVista's real ETOPO 10-minute land dataset.
Usage: python tools/pack-context-elevation.py ETOPO_10min_Ice_only-land.vtp
Requires numpy. VTP input is a temporary source file, not shipped with the game.
"""
import base64,struct,zlib,sys
from pathlib import Path
import numpy as np
raw=Path(sys.argv[1]).read_bytes()
appended=raw.split(b'<AppendedData encoding="base64">')[1].split(b'_',1)[1].split(b'</AppendedData>')[0].strip()
def read_array(offset):
    text=appended[offset:]
    count,_,_=struct.unpack('<3I',base64.b64decode(text[:16]))
    chars=4*((4*(3+count)+2)//3)
    sizes=struct.unpack('<'+'I'*count,base64.b64decode(text[:chars])[12:])
    compressed=base64.b64decode(text[chars:chars+4*((sum(sizes)+2)//3)])
    blocks=[];pos=0
    for size in sizes:
        blocks.append(zlib.decompress(compressed[pos:pos+size]));pos+=size
    return np.frombuffer(b''.join(blocks),'<f4')
import re
point_offset=int(re.search(rb'Name="Points"[^>]*offset="(\d+)"',raw).group(1))
h=read_array(0);xyz=read_array(point_offset).reshape(-1,3)
lon=np.degrees(np.arctan2(xyz[:,1],xyz[:,0]));lat=np.degrees(np.arcsin(np.clip(xyz[:,2],-1,1)))
west,north,nx,ny=129,49.5,88,52
# Missing nodes in the land-only source are ocean, with zero elevation.
grid=np.zeros((ny,nx),dtype='<u2')
i=np.rint((lon-west)*6).astype(int);j=np.rint((north-lat)*6).astype(int)
mask=(i>=0)&(i<nx)&(j>=0)&(j<ny)
grid[j[mask],i[mask]]=np.clip(h[mask],0,9000).astype('<u2')
assert grid.max()>1500 and np.count_nonzero(grid)>1000
payload=base64.b64encode(grid.tobytes()).decode()
out=Path(__file__).resolve().parents[1]/'src/context-elevation-data.js'
out.write_text('// Real ETOPO 10-arc-minute land elevations (metres); see NOTICE.\n'
 f'export const CONTEXT_DEM={{west:{west},north:{north},nx:{nx},ny:{ny},stepDeg:1/6}};\n'
 f"export const CONTEXT_DEM_DATA='{payload}';\n")
print(f'{nx} x {ny}; maximum {grid.max()} m; {np.count_nonzero(grid)} land nodes')

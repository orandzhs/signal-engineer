"""Build offline context from local GeoJSON inputs (requires shapely).
Inputs: click_that_hood public/data/russia.geojson; Natural Earth 50m countries.
Usage: python tools/pack-region-context.py russia.geojson countries.geojson
"""
import json,sys
from pathlib import Path
from shapely.geometry import shape,box,mapping
# Keep artificial data edges well outside the overview and ordinary panning.
clip=box(120,35,155,60)
russia=json.load(open(sys.argv[1]));world=json.load(open(sys.argv[2]))
regions=[]
for latin,name in [('Primorsky Krai','Приморский край'),('Khabarovsk Krai','Хабаровский край'),('Sakhalin Oblast','Сахалин'),('Jewish Autonomous Oblast','Еврейская АО'),('Amur Oblast','Амурская область'),('Zabaykalsky Krai','Забайкальский край')]:
 f=next(f for f in russia['features'] if f['properties']['name_latin']==latin)
 regions.append({'id':latin,'name':name,'geometry':mapping(shape(f['geometry']).intersection(clip).simplify(.001,preserve_topology=True))})
for code,name in [('CHN','Китай'),('PRK','КНДР')]:
 f=next(f for f in world['features'] if f['properties']['ADM0_A3']==code)
 regions.append({'id':code,'name':name,'geometry':mapping(shape(f['geometry']).intersection(clip).simplify(.001,preserve_topology=True))})
def round_coords(obj):
 if isinstance(obj,float):return round(obj,6)
 if isinstance(obj,(tuple,list)):return [round_coords(v) for v in obj]
 if isinstance(obj,dict):return {k:round_coords(v) for k,v in obj.items()}
 return obj
out=Path(__file__).resolve().parents[1]/'src/region-context-data.js'
out.write_text('// Generalized administrative geometry; see NOTICE. Not a cadastral boundary.\nexport const REGION_CONTEXT = '+json.dumps(round_coords(regions),ensure_ascii=False,separators=(',',':'))+';\n')

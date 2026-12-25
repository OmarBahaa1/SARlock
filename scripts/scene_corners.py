"""Write each scene's true corners, in degrees, so the mission map can place its images exactly.

The scenes are square in UTM, not in latitude and longitude, so the bbox alone would shift and
stretch them. The grid windows come from each case's own processing record.

    python scripts/scene_corners.py      (needs pyproj, works offline)
"""
import json
import re

from pyproj import Transformer

from change_zones import DATA, SCENES

WINDOW = re.compile(r"EPSG:(\d+), Easting (\d+)\D(\d+) m, Northing (\d+)\D(\d+) m")

HALF_PIXEL = 3e-4  # degrees, about 30 m: the recorded bbox is rounded

for case_id, scene in SCENES.items():
    path = DATA / scene["folder"] / f"{case_id}.json"
    case = json.loads(path.read_text(encoding="utf-8"))
    epsg, west, east, south, north = map(int, WINDOW.search(case["processing"]["window"]).groups())
    to_degrees = Transformer.from_crs(epsg, 4326, always_xy=True).transform
    corners = [[round(v, 5) for v in to_degrees(x, y)] for x, y in ((west, north), (east, north), (east, south), (west, south))]
    box = case["bbox"]
    for i, (low, high) in enumerate((("west", "east"), ("south", "north"))):
        assert abs(min(c[i] for c in corners) - box[low]) < HALF_PIXEL and abs(max(c[i] for c in corners) - box[high]) < HALF_PIXEL, case_id
    # Keep it beside the bbox: north-west, north-east, south-east, south-west.
    case = {k: v for key, value in case.items() if key != "corners" for k, v in ((key, value), *([("corners", corners)] if key == "bbox" else []))}
    path.write_text(json.dumps(case, indent=2, ensure_ascii=False), encoding="utf-8", newline="\n")
    print(case_id, corners)

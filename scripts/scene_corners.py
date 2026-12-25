"""Write each scene's true corners, in degrees, so the mission map can place its images exactly.

The scenes are square in UTM, not in latitude and longitude, so the bbox alone would shift and
stretch them. The grid comes from the case settings, or from what "fetch" recorded in the cache.

    python scripts/scene_corners.py      (needs pyproj, works offline)
"""
import json

from pyproj import Transformer

from change_zones import DATA, SCENES, published


def utm_window(scene):
    """EPSG code and the edges of the published image in metres: west, east, south, north."""
    grid = scene["grid"]
    (lo, hi), step = scene["crop"], grid["step"]
    west, north = grid["x0"] + (grid["col"] + lo) * step, grid["y0"] - (grid["row"] + lo) * step
    return grid["epsg"], west, west + (hi - lo) * step, north - (hi - lo) * step, north


def true_corners(scene):
    """North-west, north-east, south-east, south-west, as [lng, lat]."""
    epsg, west, east, south, north = utm_window(scene)
    to_degrees = Transformer.from_crs(epsg, 4326, always_xy=True).transform
    return [[round(v, 5) for v in to_degrees(x, y)] for x, y in ((west, north), (east, north), (east, south), (west, south))]


def write_corners(case_id, folder=None):
    scene = SCENES[case_id]
    path = (folder or DATA / scene["folder"]) / f"{case_id}.json"
    case = json.loads(path.read_text(encoding="utf-8"))
    corners = true_corners(scene)
    # Keep it beside the bbox.
    case = {k: v for key, value in case.items() if key != "corners" for k, v in ((key, value), *([("corners", corners)] if key == "bbox" else []))}
    path.write_text(json.dumps(case, indent=2, ensure_ascii=False), encoding="utf-8", newline="\n")
    print(case_id, corners)


if __name__ == "__main__":
    for case_id in published():
        write_corners(case_id)

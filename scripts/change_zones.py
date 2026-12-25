"""Measure change in the cached NISAR arrays.

Three uses:
  * measure_boxes(): before/after brightness in fixed boxes (used by build_case01.py)
  * read by case_pipeline.py, which builds new cases
  * run directly: write zone.png for every case and record it in the case JSON.
    The "Mark the change" game scores a visitor's marker against that mask.

    python scripts/change_zones.py      (needs cache/, works offline)

All averaging is done in linear power, then converted to dB.
"""
import json
import pathlib
import tomllib
import warnings

import numpy as np
from PIL import Image
from scipy import ndimage

ROOT = pathlib.Path(__file__).resolve().parent.parent
CACHE = ROOT / "cache"
DATA = ROOT / "web" / "data"
POLS = ("HH", "HV")

THRESHOLD_DB = 3.0   # a halving or doubling of returned power
SMOOTH_PX = 5        # boxcar, to suppress speckle
MIN_PART_PX = 40     # drop isolated specks
AREA_THRESHOLDS_DB = (2.0, 3.0, 4.0)  # how far the area moves with the choice of threshold
# A case can set any of these under [zone] when its change is of another kind, for example a wide, weak drop
# in HV only. The rule is written into the case file and shown to the player.
RULE = dict(channels=list(POLS), threshold_db=THRESHOLD_DB, tested_db=list(AREA_THRESHOLDS_DB), smooth_px=SMOOTH_PX, min_part_px=MIN_PART_PX)


def read_scene(path):
    """One case's settings (scripts/cases/<id>.toml), plus what the scripts here need from them."""
    case = tomllib.loads(path.read_text(encoding="utf-8"))
    files = case.get("files", {})
    source = lambda date: files.get(date, f"{case['id']}/{date}_{{pol}}.npy")
    # The grid is in the settings for the first two cases; "case_pipeline.py fetch" records it for the others.
    recorded = CACHE / case["id"] / "grid.json"
    grid = case.get("grid") or (json.loads(recorded.read_text(encoding="utf-8")) if recorded.exists() else {})
    step = grid.get("step", 10.0)  # metres per native pixel; it depends on the radar mode
    native = round(case["site"]["window_km"] * 1000 / step)
    return case | dict(
        grid=grid, step=step, pixel_m=case["image"]["block"] * step,
        source=source, before=source(case["passes"]["before"]), after=source(case["passes"]["after"]),
        crop=tuple(case["image"].get("crop", (0, native))), block=case["image"]["block"],
        rule={key: case["zone"].get(key, default) for key, default in RULE.items()},
        sign={"darker": -1, "brighter": 1}[case["zone"]["direction"]],
        # full_km / zero_km: distance from the zone that still scores 100%, and that scores 0%
        full_km=case["zone"]["full_km"], zero_km=case["zone"]["zero_km"])


SCENES = {path.stem: read_scene(path) for path in sorted((ROOT / "scripts" / "cases").glob("*.toml"))}


def published():
    """Ids of the cases the game shows. A draft has settings but isn't in the index yet."""
    index = json.loads((DATA / "index.json").read_text(encoding="utf-8"))
    return [c["id"] for c in index["cases"] if c["id"] in SCENES]


def to_db(power):
    return 10.0 * np.log10(power)


def load_power(scene, file, pol):
    """One pass in linear power, cropped and averaged to the pixels of the published images."""
    lo, hi = scene["crop"]
    n = scene["block"]
    a = np.load(CACHE / file.format(pol=pol))[lo:hi, lo:hi].astype(float)
    a[~np.isfinite(a) | (a <= 0)] = np.nan
    size = a.shape[0] // n
    a = a[:size * n, :size * n].reshape(size, n, size, n)
    with warnings.catch_warnings():
        warnings.simplefilter("ignore", RuntimeWarning)  # a block with no data stays NaN
        return np.nanmean(a, axis=(1, 3))


def load_scene(case_id):
    """Return {(pass, pol): linear power} for the two passes the case compares."""
    scene = SCENES[case_id]
    return {(key, pol): load_power(scene, scene[key], pol) for key in ("before", "after") for pol in POLS}


def smooth(power, size):
    """Boxcar mean that ignores pixels with no data. A plain filter would spread one NaN along its row."""
    valid = np.isfinite(power)
    if valid.all():
        return ndimage.uniform_filter(power, size)
    weight = ndimage.uniform_filter(valid.astype(float), size)
    total = ndimage.uniform_filter(np.where(valid, power, 0.0), size)
    return np.where(valid, total / np.maximum(weight, 1e-9), np.nan)


def box_db(power, point, size_px, average="power"):
    """Brightness in dB of one square box. point: (x %, y %).

    average: "power" averages the returned power, the default. "db" averages the dB values, as case-02 does.
    """
    half = size_px // 2
    col, row = (round(v / 100 * power.shape[0]) for v in point)
    box = power[row - half:row + half + 1, col - half:col + half + 1]
    return float(to_db(np.nanmean(box)) if average == "power" else np.nanmean(to_db(box)))


def measure_boxes(scene, boxes, size_px, average="power"):
    """boxes: {name: (x %, y %)}. Returns {name: {pol: (before dB, after dB, change dB)}}. The change is after minus before as shown."""
    result = {}
    for name, point in boxes.items():
        result[name] = {}
        for pol in POLS:
            before, after = (round(box_db(scene[(key, pol)], point, size_px, average), 2) for key in ("before", "after"))
            result[name][pol] = (before, after, round(after - before, 2))
    return result


def median_change(scene, pol):
    """Median change of all image pixels, in dB."""
    return round(float(np.nanmedian(to_db(scene[("after", pol)]) - to_db(scene[("before", pol)]))), 2)


def change_zone(scene, sign, rule=RULE, threshold=None, shift=None):
    """Pixels where every channel of the rule (HH and HV by default) moved at least `threshold` dB in the given direction.

    shift: {pol: dB} removed first, to test the effect of a scene-wide change.
    """
    threshold = rule["threshold_db"] if threshold is None else threshold
    mask = None
    for pol in rule["channels"]:
        level = [to_db(smooth(scene[(key, pol)], rule["smooth_px"])) for key in ("before", "after")]
        moved = sign * (level[1] - level[0] - (shift or {}).get(pol, 0)) >= threshold
        mask = moved if mask is None else mask & moved
    parts, count = ndimage.label(mask)
    sizes = ndimage.sum(mask, parts, range(1, count + 1))
    return np.isin(parts, np.flatnonzero(sizes >= rule["min_part_px"]) + 1)


def strong_change_area(arrays, scene):
    """Area in km\u00b2 at the case's threshold, and its range over other reasonable choices."""
    rule, tested = scene["rule"], scene["rule"]["tested_db"]
    pixel_km2 = (scene["pixel_m"] / 1000) ** 2
    shift = {pol: median_change(arrays, pol) for pol in POLS}

    def area(sign, threshold, removed=None):
        return round(float(change_zone(arrays, sign, rule, threshold, removed).sum() * pixel_km2), 2)

    tests = [area(scene["sign"], t, s) for t in tested for s in (None, shift)]
    return {
        "km2": area(scene["sign"], rule["threshold_db"]),
        "low_km2": min(tests),
        "high_km2": max(tests),
        "threshold_db": rule["threshold_db"],
        "tested_db": [min(tested), max(tested)],
        "opposite_km2": area(-scene["sign"], rule["threshold_db"]),
        "scene_median_change_db": shift,
        "method": f"Pixels in the change zone \u00d7 pixel area. The range repeats the count at "
                  f"{', '.join(f'{t:g}' for t in tested[:-1])} and {tested[-1]:g} dB, each with and "
                  f"without removing the scene's median change. It isn't a statistical confidence interval.",
        "source_id": "s1",
    }


def write_zone(case_id, folder=None):
    scene = SCENES[case_id]
    folder = folder or DATA / scene["folder"]
    arrays = load_scene(case_id)
    rule = scene["rule"]
    mask = change_zone(arrays, scene["sign"], rule)

    # Amber overlay: solid edge, light fill. Any pixel with alpha > 0 is inside the zone.
    rgba = np.zeros((*mask.shape, 4), "uint8")
    rgba[mask] = (255, 182, 72, 90)
    rgba[mask & ~ndimage.binary_erosion(mask)] = (255, 182, 72, 255)
    Image.fromarray(rgba).save(folder / "zone.png", optimize=True)

    path = folder / f"{case_id}.json"
    case = json.loads(path.read_text(encoding="utf-8"))
    lo, hi = scene["crop"]
    discovery = next(e for e in case["experiences"] if e["stage"] == "discovery")
    discovery["change_zone"] = {
        "image": "zone.png",
        "direction": "darker" if scene["sign"] < 0 else "brighter",
        "scene_km": (hi - lo) * scene["step"] / 1000,
        "rule": f"{' and '.join(rule['channels'])} {'both ' if len(rule['channels']) > 1 else ''}{'fell' if scene['sign'] < 0 else 'rose'} by at least "
                f"{rule['threshold_db']:g} dB after {rule['smooth_px']}\u00d7{rule['smooth_px']}-pixel averaging; parts under {rule['min_part_px']} pixels removed",
        "score": {"full_km": scene["full_km"], "zero_km": scene["zero_km"]},
        "area": strong_change_area(arrays, scene),
        "source_id": "s1",
    }
    if rule["channels"] != list(POLS):
        discovery["change_zone"]["channels"] = rule["channels"]
    path.write_text(json.dumps(case, indent=2, ensure_ascii=False), encoding="utf-8", newline="\n")
    print(json.dumps(discovery["change_zone"]["area"], indent=1))
    print(f"{case_id}: zone covers {mask.mean() * 100:.2f}% of the scene")


if __name__ == "__main__":
    for case in published():
        write_zone(case)

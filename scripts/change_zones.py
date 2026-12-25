"""Measure change in the cached NISAR arrays.

Two uses:
  * measure_boxes(): before/after brightness in fixed boxes (used by build_case01.py)
  * run directly: write zone.png for every case and record it in the case JSON.
    The "Mark the change" game scores a visitor's marker against that mask.

    python scripts/change_zones.py      (needs cache/, works offline)

All averaging is done in linear power, then converted to dB.
"""
import json
import pathlib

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

# crop: native rows/cols kept; block: native pixels averaged per image pixel (10 m each)
# full_km / zero_km: distance from the zone that still scores 100%, and that scores 0%
SCENES = {
    "case-01": dict(folder="case-01-chokwe", before="before_{pol}.npy", after="event_{pol}.npy",
                    crop=(0, 3000), block=6, sign=-1, full_km=0, zero_km=6),
    "case-02": dict(folder="case-02-kamchatka", before="volcano/2026-08-22_{pol}.npy",
                    after="volcano/2026-10-09_{pol}.npy", crop=(600, 2400), block=3, sign=1,
                    # The strip is narrower than the marker, so close counts as a hit.
                    full_km=0.4, zero_km=4.5),
}


def to_db(power):
    return 10.0 * np.log10(power)


def load_scene(case_id):
    """Return {(pass, pol): linear power}, averaged to the pixels of the published images."""
    scene = SCENES[case_id]
    lo, hi = scene["crop"]
    n = scene["block"]
    out = {}
    for key in ("before", "after"):
        for pol in POLS:
            a = np.load(CACHE / scene[key].format(pol=pol))[lo:hi, lo:hi].astype(float)
            a[~np.isfinite(a) | (a <= 0)] = np.nan
            size = a.shape[0] // n
            out[(key, pol)] = np.nanmean(a.reshape(size, n, size, n), axis=(1, 3))
    return out


def measure_boxes(scene, boxes, size_px):
    """boxes: {name: (x %, y %)}. Returns {name: {pol: (before dB, after dB, change dB)}}."""
    result = {}
    half = size_px // 2
    for name, (x, y) in boxes.items():
        width = scene[("before", "HH")].shape[0]
        col, row = round(x / 100 * width), round(y / 100 * width)
        box = np.s_[row - half:row + half + 1, col - half:col + half + 1]
        result[name] = {}
        for pol in POLS:
            before = round(float(to_db(np.nanmean(scene[("before", pol)][box]))), 2)
            after = round(float(to_db(np.nanmean(scene[("after", pol)][box]))), 2)
            result[name][pol] = (before, after, round(after - before, 2))
    return result


def median_change(scene, pol):
    """Median change of all image pixels, in dB."""
    return round(float(np.nanmedian(to_db(scene[("after", pol)]) - to_db(scene[("before", pol)]))), 2)


def change_zone(scene, sign, threshold=THRESHOLD_DB, shift=None):
    """Pixels where HH and HV both moved at least `threshold` dB in the given direction.

    shift: {pol: dB} removed first, to test the effect of a scene-wide change.
    """
    mask = None
    for pol in POLS:
        smooth = [to_db(ndimage.uniform_filter(scene[(key, pol)], SMOOTH_PX)) for key in ("before", "after")]
        moved = sign * (smooth[1] - smooth[0] - (shift or {}).get(pol, 0)) >= threshold
        mask = moved if mask is None else mask & moved
    parts, count = ndimage.label(mask)
    sizes = ndimage.sum(mask, parts, range(1, count + 1))
    return np.isin(parts, np.flatnonzero(sizes >= MIN_PART_PX) + 1)


def strong_change_area(arrays, scene):
    """Area in km\u00b2 at THRESHOLD_DB, and its range over other reasonable choices."""
    pixel_km2 = (scene["block"] * 10 / 1000) ** 2
    shift = {pol: median_change(arrays, pol) for pol in POLS}

    def area(sign, threshold, removed=None):
        return round(float(change_zone(arrays, sign, threshold, removed).sum() * pixel_km2), 2)

    tests = [area(scene["sign"], t, s) for t in AREA_THRESHOLDS_DB for s in (None, shift)]
    return {
        "km2": area(scene["sign"], THRESHOLD_DB),
        "low_km2": min(tests),
        "high_km2": max(tests),
        "threshold_db": THRESHOLD_DB,
        "tested_db": [min(AREA_THRESHOLDS_DB), max(AREA_THRESHOLDS_DB)],
        "opposite_km2": area(-scene["sign"], THRESHOLD_DB),
        "scene_median_change_db": shift,
        "method": f"Pixels in the change zone \u00d7 pixel area. The range repeats the count at "
                  f"{AREA_THRESHOLDS_DB[0]:g}, {AREA_THRESHOLDS_DB[1]:g} and {AREA_THRESHOLDS_DB[2]:g} dB, each with and "
                  f"without removing the scene's median change. It isn't a statistical confidence interval.",
        "source_id": "s1",
    }


def write_zone(case_id):
    scene = SCENES[case_id]
    folder = DATA / scene["folder"]
    arrays = load_scene(case_id)
    mask = change_zone(arrays, scene["sign"])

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
        "scene_km": (hi - lo) * 10 / 1000,
        "rule": f"HH and HV both {'fell' if scene['sign'] < 0 else 'rose'} by at least {THRESHOLD_DB:g} dB "
                f"after {SMOOTH_PX}\u00d7{SMOOTH_PX}-pixel averaging; parts under {MIN_PART_PX} pixels removed",
        "score": {"full_km": scene["full_km"], "zero_km": scene["zero_km"]},
        "area": strong_change_area(arrays, scene),
        "source_id": "s1",
    }
    path.write_text(json.dumps(case, indent=2, ensure_ascii=False), encoding="utf-8", newline="\n")
    print(json.dumps(discovery["change_zone"]["area"], indent=1))
    print(f"{case_id}: zone covers {mask.mean() * 100:.2f}% of the scene")


if __name__ == "__main__":
    for case in SCENES:
        write_zone(case)

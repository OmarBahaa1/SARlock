"""Add the series of passes to a case that has extra dates: images, and brightness at fixed boxes.

Same window, averaging and dB stretch on every date, so the two compared passes reuse
before_*.png and after_*.png.

    python scripts/time_series.py      (needs cache/, works offline)
"""
import json

import numpy as np
from PIL import Image

from change_zones import DATA, POLS, SCENES, box_db, load_power, published, to_db

COUNT = {3: "three", 4: "four", 5: "five", 6: "six"}


def stretch(before, after):
    """The grey scale of a case: 2nd to 98th percentile of both compared passes together, in dB."""
    low, high = np.nanpercentile(np.concatenate([before.ravel(), after.ravel()]), [2, 98])
    return round(float(low), 2), round(float(high), 2)


def to_grey(db, low, high):
    return np.nan_to_num(np.clip((db - low) / (high - low), 0, 1) * 255).astype("uint8")


def write_series(case_id, folder=None):
    scene = SCENES[case_id]
    folder = folder or DATA / scene["folder"]
    named = {scene["passes"]["before"]: "before", scene["passes"]["after"]: "after"}
    dates = sorted([*named, *scene["passes"].get("extra", [])])
    boxes = scene["boxes"]
    size, average = boxes["size_px"], boxes["average"]
    exact = {name: {pol: [] for pol in POLS} for name in boxes["points"]}
    median = {pol: [] for pol in POLS}
    images = {date: {} for date in dates}
    for pol in POLS:
        power = {date: load_power(scene, scene["source"](date), pol) for date in dates}
        low, high = stretch(*(to_db(power[date]) for date in named))
        for date in dates:
            db = to_db(power[date])
            if date in named:
                images[date][pol] = f"{named[date]}_{pol}.png"
            else:
                images[date][pol] = f"pass-{date}_{pol}.webp"
                Image.fromarray(to_grey(db, low, high)).save(folder / images[date][pol], quality=88, method=6)
            median[pol].append(round(float(np.nanmedian(db)), 2))
            for name, point in boxes["points"].items():
                exact[name][pol].append(box_db(power[date], point, size, average))

    path = folder / f"{case_id}.json"
    case = json.loads(path.read_text(encoding="utf-8"))
    discovery = next(e for e in case["experiences"] if e["stage"] == "discovery")
    metres = round(size * scene["pixel_m"])
    discovery["time_series"] = {
        "passes": [{"date": d, "granule_id": scene["granules"][d], "images": images[d]} for d in dates],
        "box_db": {name: {pol: [round(v, 2) for v in values] for pol, values in box.items()} for name, box in exact.items()},
        # Last pass minus the one before it, rounded once.
        "last_change_db": {name: {pol: round(v[-1] - v[-2], 2) for pol, v in box.items()} for name, box in exact.items()},
        "scene_median_db": median,
        "method": f"{'Mean dB' if average == 'db' else 'Mean power, in dB,'} over {size}\u00d7{size} pixels ({metres}\u00d7{metres} m) at each point. "
                  f"Same window, grid and display stretch on all {COUNT.get(len(dates), len(dates))} dates.",
        "source_id": "s1",
    }
    path.write_text(json.dumps(case, indent=2, ensure_ascii=False), encoding="utf-8", newline="\n")
    print(case_id, "series:", ", ".join(dates))


if __name__ == "__main__":
    for case_id in published():
        if SCENES[case_id]["passes"].get("extra"):
            write_series(case_id)

"""Add the four-date series to case-02: images, and brightness at fixed boxes.

Same window, averaging and dB stretch as the published case images, so the
August 22 and October 9 passes match before_*.png and after_*.png.

    python scripts/time_series.py      (needs cache/, works offline)
"""
import json

import numpy as np
from PIL import Image

from change_zones import CACHE, DATA, POLS, SCENES, to_db

SCENE = SCENES["case-02"]
FOLDER = DATA / SCENE["folder"]
STRETCH = {"HH": (-14.73, -1.99), "HV": (-21.29, -7.52)}
PASSES = [
    ("2026-06-23", "NISAR_L2_PR_GCOV_023_132_D_061_4005_DHDH_A_20260623T084110_20260623T084146_P05023_N_F_J_001"),
    ("2026-07-17", "NISAR_L2_PR_GCOV_025_132_D_061_4005_DHDH_A_20260717T084109_20260717T084145_P05023_N_F_J_001"),
    ("2026-08-22", "NISAR_L2_PR_GCOV_028_132_D_061_4005_DHDH_A_20260822T084107_20260822T084143_P05023_N_F_J_001"),
    ("2026-10-09", "NISAR_L2_PR_GCOV_032_132_D_061_4005_DHDH_A_20261009T084107_20261009T084142_P05023_N_F_J_001"),
]
PUBLISHED = {"2026-08-22": "before", "2026-10-09": "after"}
# (x %, y %) of each box. The first three are the case's clue points.
BOXES = {"hs-1": (63, 30), "hs-2": (50, 37), "hs-3": (45, 28), "southwest": (29, 76)}


def load_db(date, pol):
    lo, hi = SCENE["crop"]
    n = SCENE["block"]
    a = np.load(CACHE / f"volcano/{date}_{pol}.npy")[lo:hi, lo:hi].astype(float)
    a[~np.isfinite(a) | (a <= 0)] = np.nan
    size = a.shape[0] // n
    return to_db(np.nanmean(a.reshape(size, n, size, n), axis=(1, 3)))


def main():
    series = {name: {pol: [] for pol in POLS} for name in BOXES}
    exact = {name: {pol: [] for pol in POLS} for name in BOXES}
    median = {pol: [] for pol in POLS}
    passes = []
    for date, granule in PASSES:
        images = {}
        for pol in POLS:
            db = load_db(date, pol)
            size = db.shape[0]
            if date in PUBLISHED:
                images[pol] = f"{PUBLISHED[date]}_{pol}.png"
            else:
                lo, hi = STRETCH[pol]
                grey = np.nan_to_num(np.clip((db - lo) / (hi - lo), 0, 1) * 255).astype("uint8")
                images[pol] = f"pass-{date}_{pol}.webp"
                Image.fromarray(grey).save(FOLDER / images[pol], quality=88, method=6)
            for name, (x, y) in BOXES.items():
                col, row = round(x / 100 * size), round(y / 100 * size)
                # Mean of dB over 3 x 3 pixels, as in the case's published readings.
                value = float(np.nanmean(db[row - 1:row + 2, col - 1:col + 2]))
                exact[name][pol].append(value)
                series[name][pol].append(round(value, 2))
            median[pol].append(round(float(np.nanmedian(db)), 2))
        passes.append({"date": date, "granule_id": granule, "images": images})

    path = FOLDER / "case-02.json"
    case = json.loads(path.read_text(encoding="utf-8"))
    discovery = next(e for e in case["experiences"] if e["stage"] == "discovery")
    discovery["time_series"] = {
        "passes": passes,
        "box_db": series,
        # Last pass minus the one before it, rounded once.
        "last_change_db": {name: {pol: round(v[-1] - v[-2], 2) for pol, v in box.items()} for name, box in exact.items()},
        "scene_median_db": median,
        "method": "Mean dB over 3\u00d73 pixels (90\u00d790 m) at each point. Same window, grid and display stretch on all four dates.",
        "source_id": "s1",
    }
    path.write_text(json.dumps(case, indent=2, ensure_ascii=False), encoding="utf-8", newline="\n")
    print(json.dumps(series, indent=1), median)


if __name__ == "__main__":
    main()

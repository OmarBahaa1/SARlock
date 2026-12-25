"""Render the change in dB between the two passes of each case, for the board's Change view.

Hue and strength come only from the measured change: red fell, cyan rose, full colour at
RANGE_DB. Below FLOOR_DB the pixel stays grey and shows the later pass, dimmed, for orientation.

    python scripts/change_db.py      (needs cache/, works offline)
"""
import json

import numpy as np
from PIL import Image

from change_zones import DATA, POLS, SCENES, load_scene, published, smooth, to_db

SMOOTH_PX = 3
FLOOR_DB = 1.5
RANGE_DB = 10.0
RED, CYAN = np.array([234, 74, 68.0]), np.array([103, 216, 216.0])  # --data-before, --data-after


def write_change_db(case_id, folder=None):
    folder = folder or DATA / SCENES[case_id]["folder"]
    arrays = load_scene(case_id)
    images = {}
    for pol in POLS:
        before, after = (to_db(smooth(arrays[(key, pol)], SMOOTH_PX)) for key in ("before", "after"))
        change = after - before
        low, high = np.nanpercentile(after, [2, 98])
        grey = (0.10 + 0.52 * np.clip((after - low) / (high - low), 0, 1))[..., None] * 255
        amount = np.clip((np.abs(change) - FLOOR_DB) / (RANGE_DB - FLOOR_DB), 0, 1) ** 0.6
        colour = np.where(change[..., None] < 0, RED, CYAN)
        rgb = grey * (1 - amount[..., None]) + colour * amount[..., None]
        rgb[~np.isfinite(rgb)] = 0
        images[pol] = f"change-db_{pol}.webp"
        Image.fromarray(rgb.astype("uint8")).save(folder / images[pol], quality=82, method=6)
        print(case_id, pol, "median", round(float(np.nanmedian(change)), 2), "dB", (folder / images[pol]).stat().st_size // 1024, "KB")
    path = folder / f"{case_id}.json"
    case = json.loads(path.read_text(encoding="utf-8"))
    discovery = next(e for e in case["experiences"] if e["stage"] == "discovery")
    discovery["change_db"] = {
        "images": images,
        "range_db": RANGE_DB,
        "method": f"Later pass minus earlier pass in dB, after {SMOOTH_PX}\u00d7{SMOOTH_PX}-pixel averaging. Changes under {FLOOR_DB:g} dB stay grey; "
                  f"full colour is {RANGE_DB:g} dB or more.",
        "source_id": "s1",
    }
    path.write_text(json.dumps(case, indent=2, ensure_ascii=False), encoding="utf-8", newline="\n")


if __name__ == "__main__":
    for case_id in published():
        write_change_db(case_id)

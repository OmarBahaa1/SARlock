"""Render the full-screen radar pair, and its change map, from the cached case-01 arrays.

Same HH data and the same dB stretch as the published case images, with less averaging
(20 m or 30 m pixels instead of 60 m) so it stays sharp at full-screen size.

    python scripts/make_home_images.py
"""
import numpy as np
from PIL import Image

from change_zones import CACHE, ROOT, to_db

LOW, HIGH = -19.47, -4.16  # stretch used for before_HH.png and after_HH.png
OUT = ROOT / "web" / "assets" / "home"

OUT.mkdir(parents=True, exist_ok=True)
greys = {}
for name, source in (("before", "before_HH.npy"), ("after", "event_HH.npy")):
    power = np.load(CACHE / source).astype(float)
    for block, label, quality in ((2, "large", 30), (3, "small", 30)):
        size = power.shape[0] // block
        mean = power[:size * block, :size * block].reshape(size, block, size, block).mean(axis=(1, 3))
        grey = np.clip((to_db(mean) - LOW) / (HIGH - LOW), 0, 1) * 255
        greys[(name, label)] = grey.astype("uint8")
        path = OUT / f"{name}-{label}.webp"
        Image.fromarray(greys[(name, label)]).save(path, quality=quality, method=6)
        print(path.name, size, "px", path.stat().st_size // 1024, "KB")

# Same recipe as change_HH.png: red was brighter before, cyan is brighter after.
for label in ("large", "small"):
    before, after = greys[("before", label)], greys[("after", label)]
    path = OUT / f"change-{label}.webp"
    Image.fromarray(np.stack([before, after, after], axis=-1)).save(path, quality=30, method=6)
    print(path.name, before.shape[0], "px", path.stat().st_size // 1024, "KB")

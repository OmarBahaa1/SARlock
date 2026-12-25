"""Cut the four small pictures in the radar guide from published case images, unchanged.

None of them shows a marked change: the guide opens before a case is solved.

    python scripts/make_guide_images.py
"""
from PIL import Image

from change_zones import ROOT

OUT = ROOT / "web" / "assets" / "guide"
# name: (image, box in percent of the scene: left, top, right, bottom)
CROPS = {
    "smooth": ("case-03-gironde/before_HV.png", (12, 62, 40, 90)),
    "rough": ("case-04-hubbard/before_HV.png", (44, 55, 72, 83)),
    "forest": ("case-03-gironde/before_HV.png", (45, 6, 73, 34)),
    "change": ("case-03-gironde/change-db_HV.webp", (72, 56, 100, 84)),
}

OUT.mkdir(parents=True, exist_ok=True)
for name, (source, box) in CROPS.items():
    image = Image.open(ROOT / "web" / "data" / source).convert("RGB")
    crop = image.crop([round(v * image.width / 100) for v in box])
    path = OUT / f"{name}.webp"
    crop.save(path, quality=90, method=6)
    print(path.name, crop.size, path.stat().st_size // 1024, "KB")

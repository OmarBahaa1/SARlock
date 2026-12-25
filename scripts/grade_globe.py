"""Grade the globe's texture to the game's navy palette. Geometry is untouched.

    python scripts/grade_globe.py web/models/earth-4096.glb web/models/earth-slate-4096.glb
"""
import io
import json
import struct
import sys

import numpy as np
from PIL import Image

source, target = sys.argv[1:3]
raw = open(source, "rb").read()
json_size = struct.unpack("<I", raw[12:16])[0]
doc = json.loads(raw[20:20 + json_size])
body = raw[20 + json_size + 8:]
views = [bytearray(body[v.get("byteOffset", 0):v.get("byteOffset", 0) + v["byteLength"]]) for v in doc["bufferViews"]]
slot = doc["images"][0]["bufferView"]

rgb = np.asarray(Image.open(io.BytesIO(views[slot])).convert("RGB")).astype(float) / 255
light = rgb @ [0.3, 0.55, 0.15]
sea = np.clip((rgb[..., 2] - rgb[..., 0]) * 9, 0, 1) * np.clip((0.4 - light) * 6, 0, 1)
tone = 0.16 + 0.72 * light ** 0.8
land = tone[..., None] * [0.50, 0.72, 1.0]
water = np.array([0.035, 0.085, 0.165])
graded = np.clip(land * (1 - sea[..., None]) + water * sea[..., None], 0, 1) * 255
out = io.BytesIO()
Image.fromarray(graded.astype("uint8")).save(out, "WEBP", quality=72, method=4)
views[slot] = bytearray(out.getvalue())

data = b""
for view, chunk in zip(doc["bufferViews"], views):
    data += b"\0" * (-len(data) % 4)
    view["byteOffset"], view["byteLength"] = len(data), len(chunk)
    data += bytes(chunk)
data += b"\0" * (-len(data) % 4)
doc["buffers"][0]["byteLength"] = len(data)
head = json.dumps(doc, separators=(",", ":")).encode()
head += b" " * (-len(head) % 4)
with open(target, "wb") as f:
    f.write(struct.pack("<4sII", b"glTF", 2, 28 + len(head) + len(data)))
    f.write(struct.pack("<I4s", len(head), b"JSON") + head + struct.pack("<I4s", len(data), b"BIN\0") + data)
print(target, (28 + len(head) + len(data)) // 1024, "KB")

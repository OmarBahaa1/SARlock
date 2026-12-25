"""Build a SARlock case from NISAR data. The guide is scripts/README.md.

    python scripts/case_pipeline.py search 44.9 -1.0 --event 2026-07-22    find usable passes (no login)
    python scripts/case_pipeline.py fetch case-03      download only the case's window (Earthdata login)
    python scripts/case_pipeline.py build case-03      images, change maps, zone, corners, JSON
    python scripts/case_pipeline.py check case-03      what is still missing or wrong
    python scripts/case_pipeline.py publish case-03    check, then add the case to the game
    python scripts/case_pipeline.py verify             rebuild the published cases and compare them

Settings live in scripts/cases/<id>.toml. The measuring itself is in change_zones.py,
change_db.py, scene_corners.py and time_series.py.
"""
import argparse
import collections
import concurrent.futures
import datetime
import json
import os
import re
import shutil
import sys

import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage

from change_db import write_change_db
from change_zones import (CACHE, DATA, POLS, ROOT, SCENES, change_zone, load_scene, measure_boxes, median_change,
                          published, smooth, to_db, write_zone)
from scene_corners import true_corners, utm_window, write_corners
from time_series import stretch, to_grey, write_series

GCOV = "/science/LSAR/GCOV/grids/frequencyA/"
CALIBRATION = ("NISAR_L2_GCOV_V1", "NISAR_L2_GCOV_PROVISIONAL_V1", "NISAR_L2_GCOV_BETA_V1")  # best first
STAGES = ["encounter", "discovery", "challenge", "explanation", "impact"]
POINTS = ("hs-1", "hs-2", "hs-3")  # the "Field inspector" badge expects these three
TODO = "TODO"


def read(path):
    return json.loads(path.read_text(encoding="utf-8"))


def write(path, value):
    path.write_text(json.dumps(value, indent=2, ensure_ascii=False), encoding="utf-8", newline="\n")


def stage(case, name):
    return next(e for e in case["experiences"] if e["stage"] == name)


# ---------- search ----------

def parse_granule(name):
    """Fields of a GCOV file name that decide whether two passes can be compared."""
    f = name.removesuffix(".h5").split("_")
    return dict(track=int(f[5]), direction=f[6], frame=int(f[7]), mode=f[8], pols=f[9], date=f"{f[11][:4]}-{f[11][4:6]}-{f[11][6:8]}",
                full=f[15] == "F", version=int(f[17]))


def usable_tracks(products, event):
    """Group passes that share track, frame, mode and calibration, one per date, and rank the pairs around the event."""
    groups = collections.defaultdict(dict)
    for name, collection in products:
        g = parse_granule(name)
        if g["pols"] != "DHDH":  # the game needs HH and HV
            continue
        passes = groups[(g["track"], g["direction"], g["frame"], g["mode"], collection)]
        held = passes.get(g["date"])
        if not held or (g["full"], g["version"]) > held[:2]:
            passes[g["date"]] = (g["full"], g["version"], name.removesuffix(".h5"))
    tracks = []
    for key, passes in groups.items():
        dates = sorted(passes)
        before, after = [d for d in dates if d < event], [d for d in dates if d > event]
        if before and after:
            days = (datetime.date.fromisoformat(after[0]) - datetime.date.fromisoformat(before[-1])).days
            partial = sum(not passes[d][0] for d in (before[-1], after[0]))
            tracks.append(dict(key=key, dates=dates, passes=passes, before=before[-1], after=after[0], days=days, partial=partial))
    rank = {name: i for i, name in enumerate(CALIBRATION)}
    return sorted(tracks, key=lambda t: (t["partial"], t["days"], rank.get(t["key"][4], 9)))


def search(args):
    import asf_search as asf
    from shapely.geometry import Point, shape
    event = datetime.date.fromisoformat(args.event)
    found = asf.geo_search(platform=[asf.PLATFORM.NISAR], intersectsWith=f"POINT({args.lng} {args.lat})", processingLevel=["GCOV"],
                           start=str(event - datetime.timedelta(args.days)), end=str(event + datetime.timedelta(args.days + 1)), maxResults=1000)
    here = Point(args.lng, args.lat)
    products = {(r.properties["fileName"], r.properties["collectionName"]) for r in found
                if r.properties["fileName"].endswith(".h5") and shape(r.geometry).contains(here)}
    tracks = usable_tracks(sorted(products), args.event)
    if not tracks:
        return print(f"No HH+HV pair around {args.event} within {args.days} days. Found {len(products)} products in all.")
    for t in tracks:
        track, direction, frame, mode, collection = t["key"]
        print(f"\ntrack {track}{direction} frame {frame} mode {mode} {collection}{'  PARTIAL FRAME: check that it covers the site' if t['partial'] else ''}")
        print(f"  pair {t['before']} -> {t['after']} ({t['days']} days) | all: {' '.join(t['dates'])}")
    best = tracks[0]
    print(f'\n# Best pair, for the settings file\n[passes]\nbefore = "{best["before"]}"\nafter = "{best["after"]}"\n\n[granules]')
    for d in (best["before"], best["after"]):
        print(f'"{d}" = "{best["passes"][d][2]}"')


# ---------- fetch ----------

def window_at(x, y, xs, ys, size):
    """First row and column of a size x size window centred on (x, y)."""
    step = float(xs[1] - xs[0])
    row, col = round((float(ys[0]) - y) / step) - size // 2, round((x - float(xs[0])) / step) - size // 2
    if row < 0 or col < 0 or row + size > len(ys) or col + size > len(xs):
        raise SystemExit("The window runs past the edge of this frame. Move the site, shrink window_km or use another frame.")
    return row, col


def read_window(handle, site):
    """Grid record of one GCOV file, and a function that reads one channel's window."""
    from pyproj import Transformer
    group = handle[GCOV]
    epsg = int(group["projection"][()])
    xs, ys = group["xCoordinates"][:], group["yCoordinates"][:]
    step = float(xs[1] - xs[0])
    assert abs(float(ys[1] - ys[0]) + step) < 1e-6, "The pixels aren't square"
    size = round(site["window_km"] * 1000 / step)
    x, y = Transformer.from_crs(4326, epsg, always_xy=True).transform(site["lng"], site["lat"])
    row, col = window_at(x, y, xs, ys, size)
    grid = dict(epsg=epsg, x0=float(xs[0]), y0=float(ys[0]), step=step, row=row, col=col)
    return grid, lambda pol: group[pol * 2][row:row + size, col:col + size].astype("float32")


def fetch(args):
    scene = SCENES[args.id]
    if args.id in published():
        raise SystemExit(f"{args.id} is published and its arrays are already in cache/. Nothing to fetch.")
    dates = sorted([scene["passes"]["before"], scene["passes"]["after"], *scene["passes"].get("extra", [])])
    names = [parse_granule(scene["granules"][d]) for d in dates]
    for field in ("track", "direction", "frame", "mode", "pols"):
        assert len({n[field] for n in names}) == 1, f"The passes differ in {field}, so they can't be compared"
    assert [n["date"] for n in names] == dates, "A granule name doesn't match its date"
    if not (os.environ.get("EARTHDATA_TOKEN") or (os.environ.get("EARTHDATA_USERNAME") and os.environ.get("EARTHDATA_PASSWORD"))):
        raise SystemExit("Set EARTHDATA_USERNAME and EARTHDATA_PASSWORD first (free account: https://urs.earthdata.nasa.gov/).")

    import asf_search as asf
    import earthaccess
    import h5py
    found = {r.properties["fileName"].removesuffix(".h5"): r.properties for r in asf.granule_search([scene["granules"][d] for d in dates])
             if r.properties["url"].endswith(".h5")}
    products = {d: found[scene["granules"][d]] for d in dates}
    collections_used = {p["collectionName"] for p in products.values()}
    assert len(collections_used) == 1, f"The passes have different calibration: {collections_used}"
    earthaccess.login(strategy="environment")
    files = earthaccess.get_fsspec_https_session()
    folder = CACHE / args.id
    folder.mkdir(parents=True, exist_ok=True)
    record = folder / "grid.json"
    for date in dates:
        # The cache is kept between runs, so an interrupted download continues where it stopped.
        missing = [pol for pol in POLS if not (folder / f"{date}_{pol}.npy").exists()]
        if not missing and record.exists():
            continue
        with h5py.File(files.open(products[date]["url"], mode="rb", cache_type="background", block_size=4 * 1024 * 1024), "r") as handle:
            grid, window = read_window(handle, scene["site"])
            grid |= {"collection": products[date]["collectionName"], "direction": products[date]["flightDirection"]}
            if record.exists():
                assert read(record) == grid, f"{date} is on a different grid. Empty cache/{args.id} if you changed the site."
            write(record, grid)
            for pol in missing:
                part = folder / f"{date}_{pol}.part.npy"
                np.save(part, window(pol))
                part.replace(folder / f"{date}_{pol}.npy")
                print(date, pol, "saved")
    print(f"Done. Next: python scripts/case_pipeline.py build {args.id}")


# ---------- build ----------

def write_images(scene, arrays, folder):
    """before_, after_ and change_ PNGs, on one grey scale per channel. Returns that scale."""
    scale = {}
    for pol in POLS:
        before, after = to_db(arrays[("before", pol)]), to_db(arrays[("after", pol)])
        low, high = scale[pol] = stretch(before, after)
        greys = [to_grey(db, low, high) for db in (before, after)]
        composite = np.stack([greys[0], greys[1], greys[1]], axis=-1)
        composite[~np.isfinite(before) | ~np.isfinite(after)] = 0
        for name, pixels in zip(("before", "after", "change"), (*greys, composite)):
            Image.fromarray(pixels).save(folder / f"{name}_{pol}.png", optimize=True)
    return scale


def suggest_boxes(scene, arrays, size_px):
    """Two points well inside the change zone and one unchanged, bright reference. A person must check them."""
    zone = change_zone(arrays, scene["sign"], scene["rule"])
    if not zone.any():
        raise SystemExit("Nothing passed the change rule in that direction. Look at both channels, then check the site, the dates and [zone] direction.")
    width, margin = zone.shape[0], size_px
    inner = np.zeros_like(zone)
    inner[margin:-margin, margin:-margin] = True
    percent = lambda row, col: [round(float(v) / width * 100, 1) for v in (col, row)]
    points, room = {}, ndimage.distance_transform_edt(zone) * inner
    rows, cols = np.indices(zone.shape)
    for name in POINTS[:2]:  # the deepest place in the zone, then the deepest one well away from it
        row, col = np.unravel_index(np.argmax(room), zone.shape)
        points[name] = percent(row, col)
        room = room * (np.hypot(rows - row, cols - col) > 2 * size_px)
    level = {key: [to_db(smooth(arrays[(key, pol)], size_px)) for pol in POLS] for key in ("before", "after")}
    moved = np.max([np.abs(a - b) for a, b in zip(level["after"], level["before"])], axis=0)
    land = level["before"][1] > np.nanmedian(level["before"][1])
    moved[~inner | ~land | ~np.isfinite(moved)] = np.inf
    points["hs-3"] = percent(*np.unravel_index(np.argmin(moved), moved.shape))
    return points


def write_sheet(scene, points, size_px, folder, path):
    """Both dates, the change map and the zone, with a % grid and the points: what you look at to choose boxes."""
    pol = scene.get("boxes", {}).get("channel", "HV")
    zone = Image.open(folder / "zone.png")
    tiles = []
    for name in (f"before_{pol}.png", f"after_{pol}.png", f"change-db_{pol}.webp", f"after_{pol}.png"):
        tile = Image.open(folder / name).convert("RGB")
        if len(tiles) == 3:
            tile.paste(zone, (0, 0), zone)
        tile = tile.resize((900, 900))
        draw = ImageDraw.Draw(tile)
        for p in range(10, 100, 10):
            draw.line([(p * 9, 0), (p * 9, 8)], fill="white")
            draw.line([(0, p * 9), (8, p * 9)], fill="white")
            draw.text((p * 9 - 6, 10), str(p), fill="white")
            draw.text((11, p * 9 - 6), str(p), fill="white")
        half = max(size_px / zone.width * 450, 4)
        for label, (x, y) in points.items():
            draw.rectangle([x * 9 - half, y * 9 - half, x * 9 + half, y * 9 + half], outline="yellow", width=2)
            draw.text((x * 9 + half + 4, y * 9 - 6), label, fill="yellow")
        tiles.append(tile)
    sheet = Image.new("RGB", (1810, 1810))
    for i, tile in enumerate(tiles):
        sheet.paste(tile, (i % 2 * 910, i // 2 * 910))
    path.parent.mkdir(parents=True, exist_ok=True)
    sheet.save(path)


def long_date(date):
    d = datetime.date.fromisoformat(date)
    return f"{d:%B} {d.day}"


def draft_case(scene):
    """Everything the app reads that a person has to write, marked TODO."""
    before, after = scene["passes"]["before"], scene["passes"]["after"]
    side = lambda key, date: {"date": date, "granule_id": scene["granules"][date], "caption": TODO,
                              "images": {pol: f"{key}_{pol}.png" for pol in POLS}}
    return {
        "schema_version": "5-experiences-v1", "id": scene["id"], "title": scene["title"], "subtitle": TODO, "event_type": scene["event_type"],
        "location": {"name": scene["place"], "lat": scene["site"]["lat"], "lng": scene["site"]["lng"]},
        "observation_period": {}, "bbox": {}, "data_level": "gcov", "channels": list(POLS), "processing": {},
        "sources": [{"id": "s1", "name": "NASA / ISRO via ASF DAAC", "title": f"NISAR L2 GCOV data, {before} and {after}",
                     "url": "https://search.asf.alaska.edu/", "accessed": str(datetime.date.today())},
                    {"id": "s2", "name": TODO, "title": "TODO: an independent source that confirms the event", "url": TODO, "accessed": str(datetime.date.today())}],
        "experiences": [
            {"step": 1, "stage": "encounter", "title": "The Encounter", "hook_question": TODO, "context": TODO, "facts": []},
            {"step": 2, "stage": "discovery", "title": "The Discovery", "default_channel": scene.get("boxes", {}).get("channel", "HV"),
             "slider_comparison": {"before": side("before", before), "after": side("after", after)},
             "change_map": {"images": {pol: f"change_{pol}.png" for pol in POLS}, "alt": TODO},
             "hotspots": [{"id": p, "x": 50, "y": 50, "label": TODO, "description": TODO} for p in POINTS]},
            {"step": 3, "stage": "challenge", "title": "The Challenge", "question": TODO, "options": [TODO] * 4, "correct_index": 0, "hints": [TODO, TODO],
             "responses": {"correct": TODO, "wrong": TODO}},
            {"step": 4, "stage": "explanation", "title": "The Explanation", "reveal": {"event_label": TODO, "summary": TODO, "metrics": []},
             "what_radar_sees": TODO, "how_nisar_detected_it": {"polarization_expected": {"text": TODO, "source_id": "s2"},
                                                               "polarization_observed": {"text": TODO, "source_id": "s1"}, "polarization_note": TODO},
             "limitations": TODO},
            {"step": 5, "stage": "impact", "title": "The Impact",
             "summary": {"what_happened": TODO, "what_nisar_observed": TODO, "looking_forward": TODO},
             "take_action": {"scenario": TODO, "choices": [{"text": TODO, "feedback": TODO, "best_choice": i == 1} for i in range(3)]}}],
        "credit": "NISAR (NASA/ISRO), distributed by ASF DAAC", "caveat": TODO}


def draft_brief(scene):
    before, after = long_date(scene["passes"]["before"]), long_date(scene["passes"]["after"])
    direction = scene["zone"]["direction"]
    channels = scene["rule"]["channels"]
    series = {"series": {"title": TODO, "channel": "HV", "text": TODO, "rows": [{"label": TODO, "point": p, "trend": "flat"} for p in POINTS]}}
    return {
        "place": scene["place"], "encounter": {"question": TODO},
        "discovery": {"instruction": "Drag the slider and switch channels. Then mark the spot.",
                      "legend": {"before": f"Brighter on {before}", "after": f"Brighter on {after}", "same": "Little change"},
                      "mark": f"Where did the ground get {direction} in {'both channels' if len(channels) > 1 else channels[0]}?"},
        "challenge": {"question": TODO, "hints": [TODO, TODO]},
        "explanation": {"motion": "none", "headline": TODO, "points": [TODO] * 3, "readings_label": "",
                        "readings": [{"label": TODO, "point": p} for p in POINTS], "readings_note": TODO, "detected": [TODO] * 2, "limits": [TODO] * 3,
                        "area_limit": TODO} | (series if scene["passes"].get("extra") else {}),
        "impact": {"scenario": TODO, "choices": [TODO] * 3, "takeaways": [TODO] * 3},
        "report": {"takeaway": TODO},
        "voice": {name: [TODO] for name in STAGES}}


def write_measurements(scene, arrays, scale, folder):
    """Fill in every number that comes from the data. Words a person wrote are left alone."""
    path = folder / f"{scene['id']}.json"
    case = read(path)
    before, after = scene["passes"]["before"], scene["passes"]["after"]
    boxes = scene["boxes"]
    channel, metres = boxes["channel"], round(boxes["size_px"] * scene["pixel_m"])
    size = arrays[("before", "HH")].shape[0]
    epsg, west, east, south, north = utm_window(scene)
    corners = true_corners(scene)
    lngs, lats = zip(*corners)
    case["observation_period"] = {"before_date": before, "after_date": after,
                                  "repeat_days": (datetime.date.fromisoformat(after) - datetime.date.fromisoformat(before)).days}
    case["bbox"] = {k: round(v, 4) for k, v in dict(west=min(lngs), south=min(lats), east=max(lngs), north=max(lats)).items()}
    km = (east - west) / 1000
    average = f"{scene['block']}\u00d7{scene['block']}"
    case["processing"] = {
        "product": scene["grid"].get("collection", "NISAR L2 GCOV"), "mode_code": "DHDH", "frequency": "frequencyA", "channels": list(POLS),
        "datasets": [pol * 2 for pol in POLS], "before_granule": scene["granules"][before], "after_granule": scene["granules"][after],
        "pass_direction": scene["grid"].get("direction", ""), "same_track_frame": True, "same_grid_checked": True, "source_ids": ["s1"],
        "window": f"{km:g} km \u00d7 {km:g} km subset at {scene['step']:g} m spacing; output {size} \u00d7 {size} pixels at {scene['pixel_m']:g} m posting, "
                  f"EPSG:{epsg}, Easting {west:.0f}-{east:.0f} m, Northing {south:.0f}-{north:.0f} m",
        "method": f"Averaged linear power over {average} pixel blocks before converting to dB; 2nd-98th percentile stretch "
                  f"({scale['HH'][0]} to {scale['HH'][1]} dB for HH; {scale['HV'][0]} to {scale['HV'][1]} dB for HV), the same on every date",
        "access": "streamed from ASF Earthdata Cloud (earthaccess + fsspec + h5py), not fully downloaded"}

    days = case["observation_period"]["repeat_days"]
    n = parse_granule(scene["granules"][before])
    stage(case, "encounter")["facts"] = [
        {"label": "Radar sensor", "value": "NISAR L-band SAR (dual-polarization HH/HV)", "source_id": "s1"},
        {"label": "Analysis window", "value": f"{km:g} km \u00d7 {km:g} km (displayed at {size} \u00d7 {size} px, {scene['pixel_m']:g} m posting)", "source_id": "s1"},
        {"label": "Observation window", "value": f"{days}-day interval ({before} to {after}, Track {n['track']} Frame {n['frame']})", "source_id": "s1"}]

    values = measure_boxes(arrays, {p: boxes["points"][p] for p in POINTS}, boxes["size_px"], boxes["average"])
    spots = {h["id"]: h for h in stage(case, "discovery")["hotspots"]}
    metrics = []
    for point in POINTS:
        spots[point]["x"], spots[point]["y"] = boxes["points"][point]
        text = " and ".join(f"{pol} went from {b:.2f} to {a:.2f} dB ({d:+.2f} dB)" for pol, (b, a, d) in values[point].items())
        metrics.append({"label": f"{spots[point]['label']} ({point}, {metres} m box)", "value": f"{text} over a {metres} \u00d7 {metres} m box", "source_id": "s1"})
    shift = {pol: median_change(arrays, pol) for pol in POLS}
    metrics.append({"label": "Whole scene, median pixel change", "value": f"HH {shift['HH']:+.2f} dB and HV {shift['HV']:+.2f} dB", "source_id": "s1"})
    stage(case, "explanation")["reveal"]["metrics"] = metrics
    write(path, case)

    brief = read(folder / "brief.json")
    explanation = brief["explanation"]
    explanation["readings_label"] = f"{channel} brightness change, {metres} \u00d7 {metres} m boxes"
    for reading in explanation["readings"]:
        b, a, d = values[reading["point"]][channel]
        reading.update(before=f"{b:.2f}", after=f"{a:.2f}", change=f"{d:+.2f}")
    write(folder / "brief.json", brief)
    return values


def build(args):
    scene = SCENES[args.id]
    if args.id in published() and not args.force:
        raise SystemExit(f"{args.id} is published. Use --force to rebuild its images and numbers (its words are kept).")
    if not scene["grid"]:
        raise SystemExit(f"No data yet. Run: python scripts/case_pipeline.py fetch {args.id}")
    folder = DATA / scene["folder"]
    folder.mkdir(parents=True, exist_ok=True)
    arrays = load_scene(args.id)
    empty = 1 - np.mean([np.isfinite(a) for a in arrays.values()])
    scale = write_images(scene, arrays, folder)
    path = folder / f"{args.id}.json"
    if not path.exists():
        write(path, draft_case(scene))
    if not (folder / "brief.json").exists():
        write(folder / "brief.json", draft_brief(scene))
    write_zone(args.id)
    write_change_db(args.id)
    chosen = "boxes" in scene
    if not chosen:
        size_px = max(3, round(900 / scene["pixel_m"]) // 2 * 2 + 1)
        scene["boxes"] = dict(size_px=size_px, average="power", channel="HV", points=suggest_boxes(scene, arrays, size_px))
    values = write_measurements(scene, arrays, scale, folder)
    write_corners(args.id)  # after bbox, which write_measurements sets
    if scene["passes"].get("extra"):
        write_series(args.id)
    sheet = ROOT / "out_test" / f"{args.id}-sheet.png"
    write_sheet(scene, scene["boxes"]["points"], scene["boxes"]["size_px"], folder, sheet)
    print(f"\nBox changes: {json.dumps(values)}")
    if empty > 0.001:
        print(f"{empty:.1%} of the pixels have no data. They stay black and never count as change.")
    if not chosen:
        print("\nSuggested points. Look at the sheet, correct them, then paste this into the settings:\n\n[boxes]\n"
              f'size_px = {scene["boxes"]["size_px"]}\naverage = "power"\nchannel = "HV"\n[boxes.points]')
        for name, point in scene["boxes"]["points"].items():
            print(f"{name} = {point}")
    print(f"\nSheet: {sheet}\nNow write the TODO texts in {folder}, then run: python scripts/case_pipeline.py check {args.id}")


# ---------- check ----------

def strings(value, where=""):
    if isinstance(value, dict):
        for k, v in value.items():
            yield from strings(v, f"{where}.{k}")
    elif isinstance(value, list):
        for i, v in enumerate(value):
            yield from strings(v, f"{where}[{i}]")
    elif isinstance(value, str):
        yield where.lstrip("."), value


def seen_early(scene, case, brief):
    """The text a player can meet before the Explanation stage."""
    challenge = stage(case, "challenge")
    yield from strings({
        "title": case["title"], "subtitle": case["subtitle"], "place": case["location"]["name"], "description": scene.get("description", ""),
        "encounter": stage(case, "encounter"), "discovery": {k: v for k, v in stage(case, "discovery").items() if k != "time_series"},
        "challenge": {k: challenge[k] for k in ("question", "hints")},
        "brief": {k: brief[k] for k in ("place", "encounter", "discovery", "challenge")},
        "voice": {k: brief["voice"][k] for k in STAGES[:3]}})


def problems(case_id):
    scene = SCENES[case_id]
    folder = DATA / scene["folder"]
    if not (folder / f"{case_id}.json").exists():
        return ["Not built yet"]
    case, brief = read(folder / f"{case_id}.json"), read(folder / "brief.json")
    discovery, challenge, impact = (stage(case, s) for s in ("discovery", "challenge", "impact"))
    found = []

    def need(ok, text):
        if not ok:
            found.append(text)

    need([e["stage"] for e in case["experiences"]] == STAGES, "The five stages are missing or out of order")
    for name, value in (("json", case), ("brief", brief)):
        for where, text in strings(value):
            need(TODO not in text, f"{name}: {where} is still TODO")
            need("\u00c3" not in text and "\ufffd" not in text, f"{name}: {where} has broken characters")
    for where, text in seen_early(scene, case, brief):
        for word in scene["spoilers"]:
            need(not re.search(rf"\b{re.escape(word)}", text, re.I), f'spoiler: "{word}" in {where}')

    images = [f"{key}_{pol}.png" for key in ("before", "after", "change") for pol in POLS]
    images += [*discovery["change_db"]["images"].values(), discovery["change_zone"]["image"]]
    images += [f for p in discovery.get("time_series", {}).get("passes", []) for f in p["images"].values()]
    missing = [f for f in images if not (folder / f).exists()]
    need(not missing, f"Missing images: {missing}")
    sizes = {Image.open(folder / f).size for f in images if f not in missing}
    need(len(sizes) == 1 and all(w == h for w, h in sizes), f"Images differ in size or aren't square: {sizes}")

    need(brief.get("report", {}).get("takeaway"), "The brief needs report.takeaway: one sentence on why radar caught it")
    need([h["id"] for h in discovery["hotspots"]] == list(POINTS), "Clue points must be hs-1, hs-2 and hs-3")
    need(len(challenge["options"]) == 4 and len(set(challenge["options"])) == 4, "The challenge needs four different options")
    need(challenge["correct_index"] in range(4), "correct_index is out of range")
    choices = impact["take_action"]["choices"]
    need(sum(c["best_choice"] for c in choices) == 1, "Exactly one impact choice must be the best one")
    need(len(choices) == len(brief["impact"]["choices"]), "The brief and the JSON have different numbers of impact choices")
    known = {s["id"] for s in case["sources"]}
    used = {v for where, v in strings(case) if where.endswith("source_id")}
    need(used <= known, f"Unknown source ids: {used - known}")
    need(len(known) > 1, "Add a source that confirms the event independently of the radar")
    need(discovery["change_zone"]["area"]["km2"] > 0, "The change zone is empty")

    sign = scene["sign"]
    changes = {r["point"]: float(r.get("change", "nan")) for r in brief["explanation"]["readings"]}
    least = scene["rule"]["threshold_db"]
    need(changes["hs-1"] * sign >= least, f"hs-1 changed by {changes['hs-1']} dB, not at least {least:g} dB {scene['zone']['direction']}")
    need(abs(changes["hs-3"]) <= 1, f"hs-3 is the unchanged reference but moved {changes['hs-3']} dB")
    if scene["grid"]:
        need(case["corners"] == true_corners(scene), "The corners don't match the grid")
    return found


def check(args):
    found = problems(args.id)
    print("\n".join(found) if found else f"{args.id}: ready")
    if found:
        raise SystemExit(f"\n{len(found)} to fix")


# ---------- publish ----------

def publish(args):
    found = problems(args.id)
    if found:
        raise SystemExit("Not published:\n" + "\n".join(found))
    scene = SCENES[args.id]
    index = read(DATA / "index.json")
    entry = {"id": scene["id"], "title": scene["title"], "location_label": scene["place"], "short_description": scene["description"],
             "event_type": scene["event_type"], "lat": scene["site"]["lat"], "lng": scene["site"]["lng"], "folder": scene["folder"],
             "json_file": f"{scene['folder']}/{scene['id']}.json"}
    index["cases"] = sorted([c for c in index["cases"] if c["id"] != args.id] + [entry], key=lambda c: c["id"])
    write(DATA / "index.json", index)
    print(f"{args.id} is on the mission map. Play it at phone, landscape and desktop sizes before you commit.")


# ---------- verify ----------

def verify_case(case_id):
    """Rebuild a published case from the cache in out_test/ and compare it with what the game uses."""
    scene = SCENES[case_id]
    live, folder = DATA / scene["folder"], ROOT / "out_test" / "verify" / scene["folder"]
    shutil.rmtree(folder, ignore_errors=True)
    folder.mkdir(parents=True)
    shutil.copy(live / f"{case_id}.json", folder)
    arrays = load_scene(case_id)
    write_images(scene, arrays, folder)
    write_zone(case_id, folder)
    write_change_db(case_id, folder)
    write_corners(case_id, folder)
    if scene["passes"].get("extra"):
        write_series(case_id, folder)
    lines, ok = [], True
    for made in sorted(folder.glob("*.*g*")):  # png and webp
        if made.suffix not in (".png", ".webp"):
            continue
        a, b = (np.asarray(Image.open(p).convert("RGBA")).astype(int) for p in (made, live / made.name))
        worst = int(np.abs(a - b).max()) if a.shape == b.shape else 999
        ok &= worst <= 1  # one grey level of rounding
        lines.append(f"  {made.name}: largest difference {worst} of 255")
    same = read(folder / f"{case_id}.json") == read(live / f"{case_id}.json")
    lines.append(f"  measurements and corners in the JSON: {'identical' if same else 'DIFFERENT'}")
    values = measure_boxes(arrays, scene["boxes"]["points"], scene["boxes"]["size_px"], scene["boxes"]["average"])
    for r in read(live / "brief.json")["explanation"]["readings"]:
        now = [f"{v:.2f}" for v in values[r["point"]][scene["boxes"]["channel"]]]
        match = np.allclose([float(v) for v in now], [float(r[k]) for k in ("before", "after", "change")], atol=0.0101)  # 0.01 dB: rounded once or twice
        ok &= match
        lines.append(f"  reading {r['point']}: {now} {'matches within 0.01 dB' if match else 'DIFFERENT from ' + str(r)}")
    found = problems(case_id)
    lines += [f"  check: {p}" for p in found] or ["  check: ready"]
    return ok and same, f"{case_id}\n" + "\n".join(lines)


def verify(args):
    with concurrent.futures.ProcessPoolExecutor(2) as pool:
        results = list(pool.map(verify_case, published()))
    print("\n" + "\n".join(text for _, text in results))
    if not all(ok for ok, _ in results):
        raise SystemExit("\nThe pipeline doesn't reproduce the published cases")
    print("\nThe pipeline reproduces the published cases")


def main():
    sys.stdout.reconfigure(encoding="utf-8")
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    commands = parser.add_subparsers(required=True)
    p = commands.add_parser("search")
    p.add_argument("lat", type=float)
    p.add_argument("lng", type=float)
    p.add_argument("--event", required=True, help="date of the event, YYYY-MM-DD")
    p.add_argument("--days", type=int, default=90, help="how far to look on each side")
    p.set_defaults(run=search)
    for name, run in (("fetch", fetch), ("build", build), ("check", check), ("publish", publish)):
        p = commands.add_parser(name)
        p.add_argument("id", choices=sorted(SCENES))
        p.set_defaults(run=run)
        if name == "build":
            p.add_argument("--force", action="store_true")
    commands.add_parser("verify").set_defaults(run=verify)
    args = parser.parse_args()
    args.run(args)


if __name__ == "__main__":
    main()

# Adding a case

One settings file per case, one tool: `scripts/case_pipeline.py`. It does the image work and every measurement. A person chooses the place, checks the clue points, writes the words and plays the case.

You need Python 3.11 or later and `pip install numpy scipy pillow h5py asf_search earthaccess pyproj shapely fsspec aiohttp`. Searching needs no account. Downloading needs a free [Earthdata Login](https://urs.earthdata.nasa.gov/) in `EARTHDATA_USERNAME` and `EARTHDATA_PASSWORD`. Never write either one in a file.

## Steps

1. **Find passes.** `python scripts/case_pipeline.py search 44.9 -1.0 --event 2026-07-22`
   It groups passes that can be compared (same track, frame, radar mode and calibration, HH and HV) and prints the closest pair. The closest pair isn't always the best one: for a fire that burned for a week, take a later second pass. For a slow change, compare the same season.
2. **Look before you download.** Open both passes' preview images on [ASF Vertex](https://search.asf.alaska.edu/). Some products have a channel missing over part of the frame. The change should be visible at preview size.
3. **Settings.** Copy `cases/template.toml.example` to `cases/case-NN.toml` and paste in the passes.
4. **Download.** `python scripts/case_pipeline.py fetch case-03` streams only the case's window into `cache/case-03/`, and stops if the passes aren't on one grid. It continues where it stopped.
5. **Build.** `python scripts/case_pipeline.py build case-03` writes everything below, and a contact sheet in `out_test/`. The first build suggests three clue points. Look at the sheet, correct them, paste them into the settings and build again.
6. **Write the words.** Fill in every `TODO` in `case-03.json` and `brief.json`. Building again updates the numbers and keeps your words.
7. **Check.** `python scripts/case_pipeline.py check case-03` lists missing text, words that give the answer away, missing images, unknown sources, a clue point that didn't change or a reference that did.
8. **Publish.** `python scripts/case_pipeline.py publish case-03` runs the check, then adds the case to `web/data/index.json`. Until then the game doesn't show it.

After changing any script here, run `python scripts/case_pipeline.py verify`. It rebuilds the published cases from `cache/` in `out_test/` and compares them with what the game uses.

## What the build makes

| File in `web/data/<folder>/` | How |
|---|---|
| `before_`, `after_` `HH`, `HV` `.png` | Linear power averaged over `block` × `block` pixels, then dB, then one 2nd to 98th percentile stretch for both dates |
| `change_*.png` | Red: earlier pass. Cyan: later pass |
| `change-db_*.webp` | Later minus earlier in dB, after 3 × 3 averaging. Grey under 1.5 dB, full colour at 10 dB |
| `zone.png` | Where HH and HV both moved at least 3 dB the same way, after 5 × 5 averaging. Parts under 40 pixels are dropped. A case can set its own rule (below) |
| `pass-<date>_*.webp` | Extra dates, same stretch |
| `<id>.json` | Corners from the UTM grid, area with its range at 2, 3 and 4 dB (or the case's own thresholds), box readings, processing record, full text |
| `brief.json` | The short text on screen, Sar's lines, the readings and the report's one-sentence takeaway |

Pixels with no data stay black and never count as change. The pixel spacing is read from the file, because it depends on the radar mode.

## When the usual rule doesn't fit

The usual rule is HH and HV both changing by 3 dB. Some events don't do that: losing a forest canopy lowers HV by about 2 dB over a wide area and hardly moves HH. A case can then set its own rule under `[zone]`: `channels`, `threshold_db`, `tested_db`, `smooth_px` and `min_part_px`. `cases/case-03.toml` is the example.

Set a rule for a physical reason, and write the reason in the settings file. Try nearby values first: if the zone changes a lot with the averaging, it isn't solid. The game shows the player the rule that was used, and the area at every threshold in `tested_db`.

## What a new kind of event still needs in the app

The mission map, ranks, progress and case strip count the cases in `web/data/index.json`. Two things are design decisions:

- **Colour:** add a token such as `--flood` in `web/app/base.css`, and the line that gives it to the case id.
- **Reveal:** `explanation.motion` in the brief can be `waterline`, `seismic`, `front`, `slide`, `drawdown` or `none`. `explanation.from` sets where a `front` or `slide` starts, in percent of the board. New ones go in `REVEALS` in `web/app/radar.js`.

## Other scripts

`change_zones.py`, `change_db.py`, `scene_corners.py` and `time_series.py` do the measuring. The pipeline calls them, and each can be run alone to refresh the published cases. `make_home_images.py` makes the intro and lens images, and `make_guide_images.py` the radar guide's.

`build_case01.py`, `build_case02.py` and the `search_`, `check_`, `locate_` and `make_images_` scripts are how the first two cases were made. The pipeline replaces them. They're kept as a record: don't run them, because `build_case01.py` would drop newer fields from its case file.

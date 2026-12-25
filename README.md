# SARlock

**Every disaster leaves a trace.** SARlock turns real NASA–ISRO NISAR radar observations into cases you solve yourself: look at the evidence, decide what happened, then see what the radar can and can't prove.

Built for the **NASA Space Apps Challenge 2026**, challenge *Dancing with the SARs*.

## What you do

You're an orbital radar detective, and **Sar** is your guide. Pick a target on the mission map, a real map of the Earth you can turn (3D) or lay flat (2D). It flies to the site and lays the NISAR scene on the ground. Then work through five stages:

1. **Encounter**: the place and the question.
2. **Discovery**: compare two radar passes in HH and HV, then **mark the change** on the image. Your marker is scored against the change zone measured from the data. Then a slider sets a map of the change in dB against the raw HH or HV image it came from.
3. **Challenge**: name the cause, with hints if you need them.
4. **Explanation**: what happened, the measured brightness changes, and what they can't prove.
5. **Impact**: decide what to do with the evidence.

Each case is worth up to 300 XP. XP raises your rank from Cadet to Analyst to Lead Detective, and good work earns badges. Progress is saved in your browser.

The Kamchatka case also has four radar passes, June to October 2026, that you can play or step through. Solving it opens a bonus case, **Radar can't tell**, where the evidence fits two causes and the best answer is "Not enough evidence" (up to 150 XP).

**Start Mission** plays a 20-second story first: why cloud stops ordinary satellites, how NISAR sees through it, and the real change map. You can pause it, jump between its three parts or skip it. It ends on the radar scene, where you move a lens over the ground to see it 12 days later.

Short on time? Choose **60-second tour** on that radar scene, or open `index.html#tour`.

The strip under each case replays it or opens the one before or after. A replay keeps your first score.

To start again from zero, open the mission log from the rank bar and choose **Reset Mission**.

Sar's voice is off by default, and captions show every line. Sar's mouth follows the caption, whether the voice is on or off. To add recorded audio, list the files in `web/voice/clips.js`.

| Case | Location | Radar dates |
|---|---|---|
| `case-01` | Limpopo River Valley, Mozambique | January 5 and 17, 2026 |
| `case-02` | Eastern Kamchatka, Russia | August 22 and October 9, 2026 |

## Run it locally

You need Python 3. There is nothing to install or build. From the repository root:

```bash
python -m http.server 8000 --directory web
```

Then open <http://localhost:8000/>.

Opening the HTML files directly won't work, because the pages load their data with `fetch()`. You also need an internet connection for the fonts, icons and mission map.

## Deployment

The site is static and runs on Vercel. `vercel.json` serves the `web/` folder as the site root, so keep Vercel's Root Directory set to the repository root. No environment variables are needed.

## Project structure

| Path | What it is |
|---|---|
| `web/index.html` | The app: first screen (`#`), intro (`#intro`), lens (`#lens`), mission map (`#map`), cases (`#case/case-01`) and the bonus case (`#bonus`) |
| `web/app/` | Views, radar board, game state and styles |
| `web/tour/` | The 60-second tour |
| `web/voice/` | Captions, voice and the folder for recorded clips |
| `web/map.html`, `web/story.html` | Redirects for old links |
| `web/about/` | About and credits dialog |
| `web/audio/` | Sound manager |
| `web/data/` | Case text, radar images and sources |
| `scripts/` | Python scripts that made the radar images and case data |

The scripts that download radar data need a free [NASA Earthdata Login](https://urs.earthdata.nasa.gov/), set as `EARTHDATA_USERNAME` and `EARTHDATA_PASSWORD`. The downloaded arrays are kept in `cache/`, which isn't in the repository. With them, `scripts/build_case01.py` rebuilds the Mozambique case, `scripts/change_zones.py` rebuilds the change zones, their areas and the scoring distances, `scripts/change_db.py` rebuilds the maps of change in dB, `scripts/scene_corners.py` rebuilds the corners that place each scene on the mission map, `scripts/time_series.py` rebuilds the four-pass series, and `scripts/make_home_images.py` rebuilds the full-screen images for the intro and the lens. The other scripts still use the old `data/` path.

## Data and credits

- **Radar data:** NISAR L2 GCOV, NASA/ISRO, distributed by the ASF DAAC. Each story lists its granule IDs, sources and limitations.
- **Mission map:** [MapLibre GL JS](https://maplibre.org/) (BSD 3-Clause) with [OpenFreeMap](https://openfreemap.org/) tiles, © [OpenMapTiles](https://www.openmaptiles.org/), data from [OpenStreetMap](https://www.openstreetmap.org/copyright) (ODbL). Relief from [Terrain Tiles](https://github.com/tilezen/joerd/blob/master/docs/attribution.md).
- **Globe model** (in `web/models/`, no longer shown): [Solar Impulse Flight Path](https://sketchfab.com/3d-models/solar-impulse-flight-path-298e1ac1fdb048e892d036d588d4322c) by [Solar Impulse](https://sketchfab.com/solarimpulse), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), compressed for the web.
- **Fonts and icons:** Plus Jakarta Sans and JetBrains Mono (SIL Open Font License), Font Awesome Free.
- **Sound effects:** original, made by `scripts/audio/generate_ui_sounds.py`.

**Use of AI:** AI coding assistants, including Anthropic's Claude, helped write and review code, interface text, the short case summaries, Sar's lines and documentation. Sar's voice is the browser's own speech engine. The radar images and measurements were not generated by AI: Python scripts computed them from NISAR data.

SARlock is an independent project. It is not affiliated with, sponsored by or endorsed by NASA or ISRO.

## Licence

The code is released under the [MIT License](LICENSE). Radar data, the globe model, fonts, icons and other third-party material keep their own licences.

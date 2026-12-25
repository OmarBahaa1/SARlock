<div align="center">

# SARlock

**Solve real disasters from orbit, using real NASA–ISRO radar data.**

[**Open the live demo → sarlock.vercel.app**](https://sarlock.vercel.app)

[![Radar data: NISAR L2 GCOV](https://img.shields.io/badge/radar_data-NISAR_L2_GCOV-38bdf8?labelColor=0b172a)](https://search.asf.alaska.edu/)
[![Map: MapLibre GL JS 6](https://img.shields.io/badge/map-MapLibre_GL_JS_6-38bdf8?labelColor=0b172a)](https://maplibre.org/)
[![App: plain ES modules, no build step](https://img.shields.io/badge/app-ES_modules,_no_build_step-38bdf8?labelColor=0b172a)](web/app)
[![Pipeline: Python 3.11+](https://img.shields.io/badge/pipeline-Python_3.11+-38bdf8?labelColor=0b172a)](scripts/README.md)
[![License: MIT](https://img.shields.io/badge/license-MIT-38bdf8?labelColor=0b172a)](LICENSE)

<img src="docs/screenshots/opening.webp" width="100%" alt="SARlock's first screen. A radar image of a river valley on the left, plain cloud on the right, and the question: Radar sees through the cloud. Can you spot the change?">

<sub>The first screen: a real NISAR image of Chókwè, Mozambique. The cloud is drawn.</sub>

</div>

SARlock is a browser game in which you investigate changes on the ground with satellite radar. You compare two passes, mark what changed, name the cause and decide what to do about it. Then you see what the radar can and can't prove.

Built for the **NASA Space Apps Challenge 2026**, challenge *Dancing with the SARs*.

## Why SARlock?

Floods arrive under cloud. Wildfires hide under smoke. Polar winters are dark. An ordinary satellite camera often sees nothing when a picture is needed most.

Radar brings its own signal, so it works through cloud and smoke, by day and by night. **NISAR**, the radar satellite built by NASA and ISRO, repeats the same view of the ground every 12 days. Compare two passes and the change stands out.

But radar images don't look like photos, and they are easy to misread. SARlock teaches people to read them by handing over the evidence before the answer. Your marker is scored against a change zone measured from the data, and every case ends with what the evidence doesn't show.

## The five cases

> [!NOTE]
> This table gives the answers away. To solve the cases yourself, [play first](https://sarlock.vercel.app).

| Case | Event | Radar passes | What you discover |
|---|---|---|---|
| **Limpopo River Valley**, Mozambique | Flood | Jan 5 and 17, 2026 | Calm water reflects radar away, so the valley floor turns dark |
| **Eastern Kamchatka**, Russia | Volcanic eruption | Aug 22 and Oct 9, 2026, plus two earlier passes | Rough new lava shows up as a bright edge on the flow |
| **Landes de Gascogne**, France | Wildfire in Gironde | Jul 14 and Aug 19, 2026 | A forest that loses its needles and branches fades in one radar channel, HV |
| **Hubbard Glacier**, Canada | Landslides after a magnitude 7.0 earthquake | Nov 26 and Dec 8, 2025 | Rough debris stands out against smooth, dark ice |
| **Lake Mead**, USA | Shrinking reservoir | Five passes, Oct 29, 2025 to Oct 12, 2026 | The shore draws back, step by step |

Solving Kamchatka opens a bonus case, **Radar can't tell**. Its evidence fits two causes, and the best answer is "Not enough evidence".

## See it in action

<img src="docs/screenshots/mission-map.webp" width="100%" alt="The mission map: a dark blue globe with case targets in Russia, Canada, the USA and France, beside a list of the five cases.">

**Mission map.** Pick a target, and the map flies there and lays the radar scene on the ground where it was recorded. Switch between a 3D globe and a flat map.

<img src="docs/screenshots/radar-guide.webp" width="100%" alt="The Gironde case, with its change map on the left and the radar guide open on the right.">

**A case in progress, with the Radar guide open.** On the change map, red got darker and cyan got brighter. The guide explains how to read radar in four short entries.

<img src="docs/screenshots/lake-mead-time-lapse.webp" width="100%" alt="The Lake Mead case on its last pass, with a timeline under the radar image and brightness lines for three places.">

**Lake Mead over five passes.** Play the time-lapse or step through it. The lines follow the same three places on every date.

<table>
  <tr>
    <td width="44%" valign="top"><img src="docs/screenshots/share-report.webp" width="100%" alt="A case report card for the Hubbard Glacier landslides, with two radar images, the measured change, a score and an explanation."></td>
    <td width="28%" valign="top"><img src="docs/screenshots/phone-map.webp" width="100%" alt="The mission map on a phone."></td>
    <td width="28%" valign="top"><img src="docs/screenshots/phone-case.webp" width="100%" alt="The Mozambique flood case on a phone."></td>
  </tr>
  <tr>
    <td valign="top"><b>Share report.</b> A summary card for a solved case.</td>
    <td colspan="2" valign="top"><b>On a phone.</b> The same map and cases, laid out for a small screen.</td>
  </tr>
</table>

## Key features

- **Real map:** MapLibre GL JS 6 with OpenFreeMap vector tiles. Each radar scene is placed by its true map corners.
- **Before and after:** a slider compares two dates in two radar channels, HH and HV. A change map shows the difference in decibels. Two cases add a time-lapse of real passes, with no invented frames between them.
- **Radar guide:** how to read smooth, rough and thinned ground, and change maps, without the jargon.
- **Share report:** a 1200 × 1500 PNG and a short text to copy. Both are made in the browser, and nothing is uploaded.
- **Honest numbers:** every changed area comes with the range that other reasonable thresholds give, and with what it doesn't measure.
- **Access:** captions for every spoken line, keyboard controls and reduced-motion support.
- **Case pipeline:** one settings file and one tool turn a pair of NISAR passes into a playable case.

## How the pipeline works

The three newest cases were built with [`scripts/case_pipeline.py`](scripts/case_pipeline.py), and it reproduces the measurements of the first two. A new case needs no new app code unless you want it to have its own color or reveal animation.

```mermaid
flowchart LR
    A[search] --> B[fetch] --> C[build] --> D[check] --> E[publish]
```

| Step | What it does |
|---|---|
| `search` | Finds NISAR passes over a place that can be fairly compared |
| `fetch` | Streams only the area the case needs, not the full files |
| `build` | Makes the images and change maps, measures the change and drafts the case |
| `check` | Looks for missing text, spoilers, missing sources and clue points that don't hold up |
| `publish` | Runs the check again, then adds the case to the game |

A person still chooses the place, checks the clue points, writes the text and plays the case. After a script changes, `verify` rebuilds every published case and compares the numbers.

**Full guide: [`scripts/README.md`](scripts/README.md)**

## Local development

### Run the app

You need Python 3 and an internet connection for the map, fonts and icons. There is nothing to install or build.

```bash
git clone https://github.com/OmarBahaa1/SARlock.git
cd SARlock
python -m http.server 8000 --directory web
```

Open <http://localhost:8000>. Opening the HTML file directly won't work, because the app loads its data with `fetch()`.

### Run the pipeline

You need Python 3.11 or later.

```bash
pip install numpy scipy pillow h5py asf_search earthaccess pyproj shapely fsspec aiohttp
python scripts/case_pipeline.py search 44.9 -1.0 --event 2026-07-22
```

Searching needs no account. Downloading needs a free [NASA Earthdata Login](https://urs.earthdata.nasa.gov/), set for the current terminal only:

```bash
# macOS, Linux or Git Bash
export EARTHDATA_USERNAME="your-username"
export EARTHDATA_PASSWORD="your-password"
```

```powershell
# Windows PowerShell
$env:EARTHDATA_USERNAME = "your-username"
$env:EARTHDATA_PASSWORD = "your-password"
```

Never write either one in a file in the repository.

### Project structure

| Path | What it is |
|---|---|
| `web/index.html` | The app: first screen (`#`), story (`#intro`), lens (`#lens`), 60-second tour (`#tour`), map (`#map`), cases (`#case/case-01`) and bonus case (`#bonus`) |
| `web/app/` | Views, radar board, game state and styles |
| `web/data/` | Case text, radar images, measurements and sources |
| `web/tour/`, `web/voice/`, `web/audio/`, `web/about/` | The tour, captions and voice, sound, and credits |
| `scripts/` | The case pipeline and the measuring scripts |
| `CLAUDE.md` | Design, data and code rules for the project |

The site is static and runs on Vercel. `vercel.json` serves the `web/` folder, and no environment variables are needed.

## Data, limits and credits

> [!IMPORTANT]
> SARlock is an independent project. It is not affiliated with, sponsored by or endorsed by NASA or ISRO. Don't use it for emergency decisions.

**The radar data is early data.** The Mozambique and Hubbard Glacier cases use NISAR `BETA` products, which aren't fully calibrated. The other three use `PROVISIONAL` products, which are calibrated but only partly validated. A changed area is ground whose radar brightness changed. It isn't a flood extent, a burned area or a damage count.

| | Source |
|---|---|
| Radar data | NISAR L2 GCOV, NASA/ISRO, distributed by the [ASF DAAC](https://search.asf.alaska.edu/). Every case lists its granule IDs, sources and limits |
| Map | [MapLibre GL JS](https://maplibre.org/) (BSD 3-Clause), [OpenFreeMap](https://openfreemap.org/), © [OpenMapTiles](https://www.openmaptiles.org/), data from [OpenStreetMap](https://www.openstreetmap.org/copyright) (ODbL), relief from [Terrain Tiles](https://github.com/tilezen/joerd/blob/master/docs/attribution.md) |
| App | HTML, CSS and JavaScript modules, with no framework |
| Pipeline | Python with NumPy, SciPy, h5py, Pillow, pyproj, `asf_search` and `earthaccess` |
| Fonts and icons | Plus Jakarta Sans and JetBrains Mono (SIL Open Font License), Font Awesome Free |
| Sound effects | Original, made by `scripts/audio/generate_ui_sounds.py` |

**Use of AI:** AI coding assistants, including Anthropic's Claude, helped write and review code, interface text, the short case summaries, the guide character's lines and documentation. The spoken voice is the browser's own speech engine. The radar images and measurements were not generated by AI: Python scripts computed them from NISAR data.

## License

The code is released under the [MIT License](LICENSE). Radar data, map data, fonts, icons and other third-party material keep their own licenses.

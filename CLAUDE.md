# SARlock design and frontend rules

SARlock is a detective game played on real NISAR radar data. It should feel like working a case from orbit: cinematic, tactile and exact. These rules apply to everything under `web/`. If a request conflicts with one, say so before writing code.

## 1. Art direction: radar is the world

- **Commit to one world.** The radar scene is the setting, not an illustration in a card. The lens is a full-screen NISAR scene, the mission map is the real Earth, and a case is a radar board you play on.
- **The way in:** first screen (`#`: one radar sweep opens the cloud over a real scene, a second brings the later date; Start Mission, Skip straight to map), a 15-second story in three beats (`#intro`), the lens (`#lens`), the mission map (`#map`), then a case. Every step can be skipped, and the story can be paused.
- **One signature.** The lens (two dates in one place) and the ping (a ring that takes longer over a longer distance, as radar does) are the memorable parts. Keep everything around them quiet.
- **Take motifs from the subject:** passes, swaths, echoes, range, targets. Don't add sci-fi decoration that means nothing.
- **Lead with the finding or the question,** not with a topic label.
- **The look is a flight instrument at night:** deep navy, thin slate-blue lines, sharp corners with one cut corner (`--cut`), small mono readouts. The readouts show real values only.
- Before building, ask: "Would this look the same for any other product?" If so, change it. Then look at screenshots and remove one thing.

Never add: neon or multi-colour gradients, glows, glassmorphism, rows of identical feature cards, stock hero layouts, emoji, marketing copy, invented telemetry, or an uppercase label above every heading.

## 2. Type, space and colour

- **Plus Jakarta Sans**, weights 400 to 600, never heavier. Large headings use 500 with tight letter-spacing. **JetBrains Mono** (`.num`, tabular numerals) only for measurements, dates, coordinates, scores and counts.
- Sentence case everywhere. Lines stay under about 75 characters. Text longer than one line is left-aligned.
- Group with space first, then a 1px line, then a surface. Don't put boxes inside boxes. Different things get different shapes.
- The ground is deep navy: `--bg` `#050b14`, `--panel-solid` `#0b172a`, `--raised` `#15294a`. No neutral greys, and no warm panels.
- `--action` (signal blue, `#38bdf8`) is the main action, whatever is selected, targets, the marker and keyboard focus. One filled button per view.
- `--amber` is for XP, ranks, badges and uncertainty (the bonus case), in small amounts. Never a button or a panel.
- `--case` is a case's own colour: `--flood` cyan, `--volcano` ember coral, `--wildfire` rose, `--landslide` violet, `--drawdown` pale sand. It appears only once the cause is named (`.is-known`, `.is-solved`), because it would give the answer away.
- `--bad` is for misses and wrong answers, always with a word. A right answer is shown with a word and an icon, not with green.
- `--data-before` (red) and `--data-after` (cyan) belong to the change map and its readings.
- Text contrast is at least 4.5:1. Never put reading text on a bare radar image.
- Never tint or restyle radar data. On the lens screen the area outside the lens is dimmed, and the lens itself is untouched. Show the date, channel, scale and legend.

## 3. Game rules

- The loop is Inspect, Mark, Deduce, Decide. XP, ranks and badges live in `web/app/game.js`, and the ranks scale with the number of cases. A case is worth 300 XP, the bonus case 150, and each award counts once.
- XP rewards reasoning: comparing, marking, deducing, deciding. Never reward clicking for its own sake.
- "Mark the change" scores against `zone.png`, which `scripts/change_zones.py` measures from the data. Never hand-draw a zone. How forgiving the score is, and any change rule other than HH and HV both moving 3 dB, are set per case in `scripts/cases/`, with the reason.
- "Not enough evidence" can be the right answer. In the bonus case, a theory is crossed out only when a measurement rules it out.
- Clue points, the change map and the extra passes stay closed until the visitor has marked the change, because they give it away. The same goes for the Change layer on the mission map.
- After marking, the board compares the change in dB (left of the slider) with the raw HH or HV image (right).
- The case strip repeats a case or moves to the one before or after. A replay keeps the first score and badges.
- A miss teaches: give the distance and direction. Wrong answers cost XP but never block progress.
- Don't name the event before the Explanation stage, in text, alt text, labels, colours or the page title. The mission map leaves out mountain and volcano names for the same reason.

## 4. Feedback and motion

- Answer the press itself within 100 ms (`:active` scale), then show the result.
- Every reward has the same sequence: sound, spark to the rank bar, count up, one toast. It stays under about half a second, never blocks input and never stacks.
- Save the biggest moments for the biggest events: a direct hit, a new rank, a solved case.
- Things arrive with `--settle` and leave faster than they came. Use `--spring` only for things that land: a marker, a pin, a badge.
- Motion must explain a change. Animate transform, opacity and clip-path, not layout.
- Only these may loop: the slow star drift and Sar's small movements. The first screen's sweeps play once and rest on a picture that still makes the point: radar on one side, cloud on the other.
- The story runs on one clock, so pausing and jumping between beats can't pull it apart. It never delays the skip button.
- The mission map flies to a target in about 2.4 seconds, and Escape or the whole-Earth button flies back.
- Each case's cause arrives in its own way on the radar board (`explanation.motion` in its brief): a waterline for a flood, a shake for an eruption, a ragged front for a wildfire, a shake and then tongues for landslides, a sinking waterline for a shrinking lake. It uses only the real images.
- Respect `prefers-reduced-motion`. Everything must work without animation.

## 5. Sar and words

- Sar is a person: a radar analyst with a headset and a navy flight jacket, drawn as SVG in `web/app/presenter.js`. Not a robot, a drone or a mascot.
- Sar has five states: idle, alert, pointing, celebrating, missed. Talking is added on its own: the mouth follows the caption, whether the voice is on or off. With reduced motion Sar holds still.
- Sar looks at the visitor. The eyes move by a pixel at most and are clipped to the eye, and a blink moves the lids, never the eyes.
- Nothing covers Sar's face. The XP badge sits above their hair.
- Sar says one or two short sentences. Lines live in each case's `brief.json`, or in the stage code when they react to the player.
- The voice is **off by default**. All speech goes through `web/voice/voice.js`, and every spoken line is also a caption. Recorded clips go in `web/voice/clips/` and are listed in `web/voice/clips.js`.
- The radar guide (`guide.js`) opens before a case is solved. Each look lists several causes, and no picture shows a marked change. `scripts/make_guide_images.py` cuts the pictures.
- A stage shows a heading, one line and one action. Full scientific text goes in a `.more` disclosure, never deleted.
- Buttons say what happens: "Mark the change", not "Continue".

## 6. Data

- Every number comes from `web/data/` with its source. Never invent or round up a result.
- New cases are built with `scripts/case_pipeline.py` and one settings file in `scripts/cases/`. Steps: `scripts/README.md`. Don't edit measured numbers, zones or corners by hand. After changing a script, run its `verify` command.
- Both passes of a case share track, frame, radar mode and calibration.
- The mission map places each scene by its true UTM `corners`, never by its bounding box.
- Report changes from measured boxes, with an unchanged reference, not from the average of a whole scene.
- Give an area with its dB threshold and the range other reasonable thresholds produce. Call it ground that changed, never flood extent or lava area.
- A time series shows only real passes, all with the same stretch. Never blend or invent a date in between.
- Separate what was measured from what it may mean, and state the limits.
- The case report (`report.js`) is offered only for a solved case. It always carries the area's range, what the area isn't, the data's calibration state and "not endorsed by NASA or ISRO".
- Pass visible case text through `formatData()` in `web/app/format.js`. It escapes the text and sets measurements in tabular numerals with a real minus sign.

## 7. Code

- Plain HTML, CSS and ES modules. No build step. The one JavaScript library is MapLibre GL JS 6, loaded from a CDN by the mission map only. Tokens live in `:root` in `web/app/base.css`. Don't hard-code colours, fonts or radii.
- The mission map (`map.js`, `basemap.js`) is one MapLibre map with [OpenFreeMap](https://openfreemap.org/) vector tiles and Terrain Tiles relief, drawn in our `--map-*` colours. 3D is the globe projection, 2D is Mercator. No API keys. Keep the attribution visible.
- Without WebGL or a network, the list of cases beside the map must still open them.
- Edit the original rule instead of overriding it further down. Remove code that nothing uses.
- Touch targets are at least 44px for game controls. Keyboard focus is always visible.

## Before finishing a UI change

1. Go from the first screen through the story, lens and map, then play a whole case, at phone, landscape phone and desktop sizes.
2. Check that nothing covers the radar board, the question or the main action.
3. Check keyboard control of the slider, the marker, the clue points and the map (pick a target, Escape back out).
4. Look at the screenshots and remove anything that doesn't help solve the case.

Sources for these principles: Anthropic's `frontend-design` skill, `ui-ux-pro-max`, and a study of zij.watch (its commitment to one world and its restraint, not its look).

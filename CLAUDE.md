# SARlock design and frontend rules

SARlock is a detective game played on real NISAR radar data. It should feel like working a case from orbit: cinematic, tactile and exact. These rules apply to everything under `web/`. If a request conflicts with one, say so before writing code.

## 1. Art direction: radar is the world

- **Commit to one world.** The radar scene is the setting, not an illustration in a card. Home is a full-screen NISAR scene. A case is a radar board you play on.
- **One signature.** The lens (two dates in one place) and the ping (a ring that takes longer over a longer distance, as radar does) are the memorable parts. Keep everything around them quiet.
- **Take motifs from the subject:** passes, swaths, echoes, range, targets. Don't add sci-fi decoration that means nothing.
- **Lead with the finding or the question,** not with a topic label.
- Before building, ask: "Would this look the same for any other product?" If so, change it. Then look at screenshots and remove one thing.

Never add: neon or multi-colour gradients, glows, glassmorphism, rows of identical feature cards, stock hero layouts, emoji, marketing copy, invented telemetry, or an uppercase label above every heading.

## 2. Type, space and colour

- **Plus Jakarta Sans**, weights 400 to 600, never heavier. Large headings use 500 with tight letter-spacing. **JetBrains Mono** (`.num`, tabular numerals) only for measurements, dates, coordinates, scores and counts.
- Sentence case everywhere. Lines stay under about 75 characters. Text longer than one line is left-aligned.
- Group with space first, then a 1px line, then a surface. Don't put boxes inside boxes. Different things get different shapes.
- `--amber` is the signal: targets, markers, XP and the main action. One main action per view.
- `--ok` and `--bad` are for results only, always with a word or icon.
- `--data-before` (red) and `--data-after` (cyan) belong to the change map and its readings.
- Text contrast is at least 4.5:1. Never put reading text on a bare radar image.
- Never tint or restyle radar data. On the home page the area outside the lens is dimmed, and the lens itself is untouched. Show the date, channel, scale and legend.

## 3. Game rules

- The loop is Inspect, Mark, Deduce, Decide. XP, ranks and badges live in `web/app/game.js`. A case is worth 300 XP, the bonus case 150, and each award counts once.
- XP rewards reasoning: comparing, marking, deducing, deciding. Never reward clicking for its own sake.
- "Mark the change" scores against `zone.png`, which `scripts/change_zones.py` measures from the data. Never hand-draw a zone. How forgiving the score is belongs in that script too, set per case.
- "Not enough evidence" can be the right answer. In the bonus case, a theory is crossed out only when a measurement rules it out.
- Clue points, the change map and the extra passes stay closed until the visitor has marked the change, because they give it away.
- A miss teaches: give the distance and direction. Wrong answers cost XP but never block progress.
- Don't name the event before the Explanation stage, in text, alt text, labels or the page title.

## 4. Feedback and motion

- Answer the press itself within 100 ms (`:active` scale), then show the result.
- Every reward has the same sequence: sound, spark to the rank bar, count up, one toast. It stays under about half a second, never blocks input and never stacks.
- Save the biggest moments for the biggest events: a direct hit, a new rank, a solved case.
- Things arrive with `--settle` and leave faster than they came. Use `--spring` only for things that land: a marker, a pin, a badge.
- Motion must explain a change. Animate transform, opacity and clip-path, not layout.
- Only the star drift and the globe's rotation may loop. The globe stops on hover, drag, focus and selection.
- The opening sweep plays once per visit, lasts under 2.5 seconds, ends on any press, and never delays the text or buttons.
- Respect `prefers-reduced-motion`. Everything must work without animation.

## 5. Sar and words

- Sar says one or two short sentences. Lines live in each case's `brief.json`, or in the stage code when they react to the player.
- The voice is **off by default**. All speech goes through `web/voice/voice.js`, and every spoken line is also a caption. Recorded clips go in `web/voice/clips/` and are listed in `web/voice/clips.js`.
- A stage shows a heading, one line and one action. Full scientific text goes in a `.more` disclosure, never deleted.
- Buttons say what happens: "Mark the change", not "Continue".

## 6. Data

- Every number comes from `web/data/` with its source. Never invent or round up a result.
- Report changes from measured boxes, with an unchanged reference, not from the average of a whole scene.
- Give an area with its dB threshold and the range other reasonable thresholds produce. Call it ground that changed, never flood extent or lava area.
- A time series shows only real passes, all with the same stretch. Never blend or invent a date in between.
- Separate what was measured from what it may mean, and state the limits.
- Pass visible case text through `formatData()` in `web/app/format.js`. It escapes the text and sets measurements in tabular numerals with a real minus sign.

## 7. Code

- Plain HTML, CSS and ES modules. No build step. Tokens live in `:root` in `web/app/base.css`. Don't hard-code colours, fonts or radii.
- Edit the original rule instead of overriding it further down. Remove code that nothing uses.
- Touch targets are at least 44px for game controls. Keyboard focus is always visible.

## Before finishing a UI change

1. Play a whole case at phone, landscape phone and desktop sizes.
2. Check that nothing covers the radar board, the question or the main action.
3. Check keyboard control of the slider, the marker and the clue points.
4. Look at the screenshots and remove anything that doesn't help solve the case.

Sources for these principles: Anthropic's `frontend-design` skill, `ui-ux-pro-max`, and a study of zij.watch (its commitment to one world and its restraint, not its look).

# SARlock frontend and design rules

SARlock teaches people to read real NISAR radar data. It should look and read like a tool an Earth observation analyst would use, not like a generated landing page. These rules are strict and apply to every change under `web/`. If a request conflicts with one, say so before writing code.

## 1. No AI slop

Never add:

- Purple, cyan or multi-colour neon gradients, on backgrounds, text or borders.
- Glow: coloured `text-shadow` or `box-shadow`, or bright halo borders.
- Glassmorphism: no `backdrop-filter`, no frosted or stacked translucent cards.
- Generic centred SaaS heroes: big headline, vague subtitle, two buttons, three feature cards.
- Marketing copy: "Unlock the power of", "Revolutionize", "Seamless", "Next-generation", "Dive into".
- Decorative badges, pills, chips, icons or emoji. A label must carry information the user needs.
- Fake telemetry: invented coordinates, scrolling numbers, or "SYSTEM ONLINE" text.
- Bouncing, floating, pulsing or hover-lift effects that don't communicate a state.

## 2. Authentic aerospace and scientific UI

References: NASA Earthdata, JPL Eyes, printed map sheets, figures in scientific papers.

- **Surfaces:** matte, dark and high contrast. Put reading text on solid panels, never directly on a photo.
- **Dividers:** 1px hairlines in `var(--line)`. Prefer a divider or whitespace to another box. Don't nest boxes.
- **Layout:** align to a shared grid with consistent left edges. Left-align text longer than one line.
- **Colour:** `--amber` is the only accent, for active telemetry, SAR highlights and the main action. Everything else is neutral grey.
- **Status colours** (`--ok` for correct or solved, `--bad` for incorrect) are allowed only for that status, always with text or an icon as well.
- **Data colours** belong to the data. Red and cyan mean "brighter before" and "brighter after" in the change maps, so don't use them as interface colours near those maps.
- **Numerals:** coordinates, dB values, dates, areas and counts use `var(--font-mono)` with `font-variant-numeric: tabular-nums`. Always show units, and use a real minus sign (−) in displayed values.
- **Images:** never filter, tint or restyle radar images. Show date, polarization and a legend.

## 3. Real content and restraint

- Write like an analyst: short, direct and specific. Say "HV fell 7.0 dB west of the cone", not "dramatic changes were revealed".
- Every number must come from the case data in `web/data/`, with its source. Never invent or round up a result.
- Separate what was measured from what it might mean, and state the limitation.
- Sar may be friendly but stays brief and factual. No hype, and no stacked exclamation marks.
- Don't name the event before the Explanation stage, in text, alt text, labels or colours.
- Use motion only to show cause and effect: a slider wipe, a stage change, a panel opening. Keep it under 300ms and never loop it.
- Always respect `prefers-reduced-motion`.

## 4. Consistency

- Tokens live in `:root` in `web/style.css`. Use them on the landing, map and story pages.
- Don't hard-code colours, fonts or radii. If a token is truly missing, add it to `:root` and say why.
- Check for an existing class before writing a new one. Edit the original rule; don't override it further down the file.

| Purpose | Tokens |
|---|---|
| Surfaces | `--bg`, `--panel`, `--image-bg`, `--scrim` |
| Dividers | `--line`, `--line-strong` |
| Text | `--text`, `--body`, `--muted` |
| Type | `--font-display`, `--font-body`, `--font-mono` |
| Shape and motion | `--radius`, `--ease` |
| Accent | `--amber`, `--on-accent` (text on amber) |
| Status | `--ok`, `--bad` |

In story templates, pass visible case text through `formatData()` in `web/story/story-format.js`. It escapes the text and sets measurements and dates in tabular numerals.

## Before finishing a UI change

1. Check the landing, map and all five story stages at phone and desktop widths.
2. Confirm nothing covers the question, answers, radar images or change map.
3. Confirm keyboard focus is visible and text contrast is at least 4.5:1.
4. Remove anything that doesn't help the user read the evidence.

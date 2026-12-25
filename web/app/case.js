// A case: the radar board stays on screen while the console beside it moves
// through five stages. The event isn't named before the Explanation stage.
import * as game from "./game.js";
import { loadCase } from "./data.js";
import { badgeList, countUp } from "./hud.js";
import { escapeHtml, formatData } from "./format.js";
import { createRadar } from "./radar.js";
import { openReport } from "./report.js";
import { createSar } from "./sar.js";
import { haptic, sfx } from "./sound.js";
import { mountStrip } from "./strip.js";

const STAGES = ["Encounter", "Discovery", "Challenge", "Explanation", "Impact"];
const MARK_TRIES = 3;

const list = (items) => `<ol class="points">${items.map((t) => `<li>${formatData(t)}</li>`).join("")}</ol>`;
const more = (label, html) => `<details class="more"><summary>${label}</summary>${html}</details>`;
/** Area in km², one decimal from 10 km² up. */
const km2 = (n) => `${n >= 10 ? n.toFixed(1) : n.toFixed(2)} km²`;
const paragraphs = (...texts) => texts.filter(Boolean).map((t) => `<p>${formatData(t)}</p>`).join("");
const primary = (label, action) => `<button type="button" class="btn btn-primary" data-do="${action}" data-sound="none">${label}</button>`;

export async function mountCase(host, { cases, bonus, id, reload }) {
  const entry = cases.find((c) => c.id === id);
  let loaded;
  try {
    if (!entry) throw new Error("unknown case");
    loaded = await loadCase(entry);
  } catch (err) {
    host.innerHTML = `<section class="message"><h1>This case couldn't load</h1><p>Choose a case from the mission map.</p><a class="btn btn-primary" href="#map">Open the map</a></section>`;
    return () => {};
  }
  const { data, brief, stage } = loaded;
  const discovery = stage("discovery");
  const challenge = stage("challenge");
  const explanation = stage("explanation");
  const impact = stage("impact");
  const points = discovery.hotspots;
  // The measured rule for this case, in words.
  const zone = discovery.change_zone;
  const moved = zone.channels || ["HH", "HV"];
  const ruleText = `${moved.join(" and ")} ${moved.length > 1 ? "both " : ""}${zone.direction === "darker" ? "fell" : "rose"} by at least ${formatData(`${zone.area.threshold_db} dB`)}`;
  const saved = () => game.record(id);
  document.title = `SARlock: ${entry.title}`;

  host.innerHTML = `
    <section class="case" data-case="${id}">
      <nav class="track" aria-label="Case stages"></nav>
      <div class="case-radar"></div>
      <div class="case-console">
        <div class="case-sar"></div>
        <div class="case-body" tabindex="-1"></div>
      </div>
    </section>`;
  const unmountStrip = mountStrip(host.querySelector(".case"), { cases, bonus, id, reload });
  const track = host.querySelector(".track");
  const body = host.querySelector(".case-body");
  const consoleEl = host.querySelector(".case-console");
  const sar = createSar(host.querySelector(".case-sar"));
  const radar = createRadar(host.querySelector(".case-radar"), loaded, {
    onCompared: () => clue("dates", game.XP.dates, "Compared both dates"),
    onChannels: () => clue("channels", game.XP.channels, "Checked HH and HV"),
    onPass: () => drawSeries(),
  });

  // A finished case starts again from the top; an open one resumes.
  let current = saved().solved ? 0 : Math.min(saved().stage, STAGES.length - 1);
  let actions = {};

  function clue(key, xp, label) {
    if (game.award(id, key, xp, label)) sfx("success");
    syncTrack();
    if (body.querySelector(".checks")) body.querySelector(".checks").outerHTML = checks();
  }
  const clueKeys = ["dates", "channels", ...points.map((p) => p.id)];
  const cluesFound = () => clueKeys.filter((k) => k in saved().xp).length;

  function syncTrack() {
    track.innerHTML = `
      <ol>${STAGES.map((name, i) => `
        <li><button type="button" data-stage="${i}" data-sound="none"${i > saved().stage ? " disabled" : ""}${i === current ? ' aria-current="step"' : ""}>
          <span class="num">${i + 1}</span> <span class="track-name">${name}</span></button></li>`).join("")}</ol>
      <p class="clues">Clues <span class="num">${cluesFound()}/${clueKeys.length}</span></p>`;
  }
  track.addEventListener("click", (event) => {
    const button = event.target.closest("[data-stage]");
    if (button && Number(button.dataset.stage) !== current) { sfx("transition"); go(Number(button.dataset.stage)); }
  });

  /** Put new content in the console. `handlers` maps data-do names to functions. */
  function render(html, handlers = {}) {
    actions = handlers;
    body.innerHTML = html;
    body.classList.remove("is-new");
    void body.offsetWidth; // restart the entrance
    body.classList.add("is-new");
    consoleEl.scrollTop = 0;
    body.focus({ preventScroll: true });
    body.querySelectorAll("[data-count]").forEach((el) => countUp(el, Number(el.dataset.count), "%"));
  }
  body.addEventListener("click", (event) => {
    const button = event.target.closest("[data-do]");
    if (button && actions[button.dataset.do]) actions[button.dataset.do](button);
  });

  /** The case takes its colour when the cause is named. */
  const tone = () => host.querySelector(".case").classList.toggle("is-known", "deduce" in saved().xp);
  function go(index) {
    tone();
    current = index;
    if (index > saved().stage) game.update(id, { stage: index });
    radar.stopMark();
    radar.clearMark();
    radar.clearPoints();
    radar.showZone(false);
    syncTrack();
    window.scrollTo(0, 0);
    [encounter, discover, deduce, explain, decide][index]();
  }
  const advance = () => { sfx("transition"); go(current + 1); };

  const COMPARE = { key: "compare", label: "Compare" };
  const CHANGE = { key: "change", label: "Change map" };
  const series = discovery.time_series;
  // The other passes open with the change map: both give the marked spot away.
  const EVIDENCE = [COMPARE, CHANGE, ...(series ? [{ key: "passes", label: `${series.passes.length} passes` }] : [])];

  // ---------- 1 Encounter ----------

  function encounter() {
    const { context, facts } = stage("encounter");
    radar.setLayers([COMPARE], "compare");
    radar.sweep();
    render(`
      <p class="eyebrow">${escapeHtml(brief.place)}</p>
      <h1>${formatData(brief.encounter.question)}</h1>
      <p class="lead">${game.isReplay(id) ? `Replay. Your first score stays: <span class="num">${game.caseXp(id)} XP</span>.` : `Solve it for up to <span class="num">${game.CASE_MAX} XP</span>.`}</p>
      <div class="actions">${primary("Inspect the evidence", "next")}</div>
      ${more("About this place and the data", `${paragraphs(context)}<dl>${facts.map((f) =>
        `<dt>${escapeHtml(f.label)}</dt><dd>${formatData(f.value)}</dd>`).join("")}</dl>`)}`, { next: advance });
    sar.say(brief.voice.encounter, "idle");
  }

  // ---------- 2 Discovery: compare, mark, inspect ----------

  const marked = () => "mark" in saved().xp;

  function checks() {
    const xp = saved().xp;
    const found = points.filter((p) => p.id in xp).length;
    const rows = [
      ["dates" in xp, "Compare both dates", `+${game.XP.dates}`],
      ["channels" in xp, "Switch between HH and HV", `+${game.XP.channels}`],
      [marked(), "Mark the change", marked() ? `+${xp.mark}` : `Up to +${game.XP.mark}`],
      [found === points.length, `Inspect the clue points <span class="num">${found}/${points.length}</span>`, `+${game.XP.point * points.length}`],
    ];
    return `<ul class="checks">${rows.map(([done, text, reward]) => `
      <li class="${done ? "is-done" : ""}"><i class="fa-solid ${done ? "fa-check" : "fa-minus"}" role="img" aria-label="${done ? "Done" : "To do"}"></i>
        <span>${text}</span> <span class="num">${reward}</span></li>`).join("")}</ul>`;
  }

  function discover() {
    if (marked()) { inspect(); return; }
    radar.setLayers([COMPARE, { ...CHANGE, locked: true }], "compare");
    render(`
      <h1>Find what changed</h1>
      <p class="lead">${formatData(brief.discovery.instruction)}</p>
      ${checks()}
      <div class="actions">${primary("Mark the change", "mark")}</div>`, { mark: () => { sfx("enter"); startMark(1); } });
    sar.say(brief.voice.discovery, "alert");
  }

  function startMark(attempt) {
    const worth = game.XP.mark - (attempt - 1) * game.XP.retry;
    const { before, after } = discovery.slider_comparison;
    radar.setLayers([{ key: "before", label: before.date }, { key: "after", label: after.date }], "after");
    radar.showZone(false);
    render(`
      <p class="eyebrow">Attempt <span class="num">${attempt}/${MARK_TRIES}</span>${game.isReplay(id) ? "" : `, worth up to <span class="num">${worth} XP</span>`}</p>
      <h1>${escapeHtml(brief.discovery.mark)}</h1>
      <p class="lead">Tap the radar image to place your marker. Flip between the two dates to check.</p>
      <div class="actions"><button type="button" class="btn btn-primary" data-do="lock" data-sound="none" disabled>Lock in</button></div>`,
    { lock: () => lockMark(attempt) });
    radar.startMark(() => { body.querySelector('[data-do="lock"]').disabled = false; });
    radar.setLayer("after"); // now that marking is on
    if (attempt === 1) sar.say("Place your marker where the change is strongest.", "pointing");
  }

  async function lockMark(attempt) {
    radar.stopMark();
    body.querySelector('[data-do="lock"]').disabled = true;
    sfx("enter");
    const result = await radar.scoreMark();
    await radar.ping(result);
    if (!host.contains(body)) return; // left the case during the ping
    const hit = result.accuracy === 100;
    const found = result.inside
      ? "Your marker is inside the measured change zone."
      : `Your marker was ${formatData(`${result.km.toFixed(1)} km`)} from the measured change zone.${hit ? " That's close enough to count as a hit." : ""}`;
    const xp = Math.max(0, result.accuracy - (attempt - 1) * game.XP.retry);
    const finish = () => {
      radar.showZone(true, hit ? null : result.nearest);
      radar.setLayers(EVIDENCE, "compare");
      if (!("mark" in saved().xp)) game.update(id, { accuracy: result.accuracy });
      game.award(id, "mark", xp, "Marked the change");
      syncTrack();
      render(`
        <p class="eyebrow">Your accuracy</p>
        <p class="score num" data-count="${result.accuracy}">${result.accuracy}%</p>
        <p class="lead">${found}</p>
        <p>The amber area is where ${ruleText}.</p>
        <div class="actions">${primary("Inspect the clues", "inspect")}</div>`, { inspect: () => { sfx("transition"); radar.clearMark(); inspect(); } });
      sar.say(hit ? "Direct hit. Now check what's inside the zone." : "There it is. Now check what's inside the zone.", hit ? "celebrating" : "missed");
    };
    sfx(hit ? "success" : "error");
    if (hit || attempt === MARK_TRIES) { finish(); return; }
    render(`
      <p class="eyebrow">Your accuracy</p>
      <p class="score num" data-count="${result.accuracy}">${result.accuracy}%</p>
      <p class="lead">You're ${formatData(`${result.km.toFixed(1)} km`)} away. The nearest change is to the ${result.direction}.</p>
      <div class="actions">
        ${primary(`Try again (−${game.XP.retry} XP)`, "retry")}
        <button type="button" class="btn" data-do="finish" data-sound="none">Keep this score</button>
      </div>`, { retry: () => startMark(attempt + 1), finish });
    sar.say(`Close in on it. Look ${result.direction} of your marker.`, "pointing", { aim: result.bearing });
  }

  function inspect() {
    radar.setLayers(EVIDENCE, "compare");
    radar.showZone(true);
    render(`
      <h1>Inspect the clues</h1>
      <p class="lead">Open the three numbered points, and check the change map${series ? " and the other passes" : ""}.</p>
      <div class="clue" aria-live="polite" hidden></div>
      ${checks()}
      <div class="actions">${primary("Name the cause", "next")}</div>`, { next: advance });
    radar.showPoints(points, (p) => p.id in saved().xp, (p) => {
      radar.selectPoint(p.id);
      const box = body.querySelector(".clue");
      box.hidden = false;
      box.innerHTML = `<h2>${escapeHtml(p.label)}</h2><p>${formatData(p.description)}</p>`;
      clue(p.id, game.XP.point, `Inspected: ${p.label}`);
      box.scrollIntoView({ block: "nearest" });
    });
    sar.say("Red got darker. Cyan got brighter. Does each point fit the pattern?", "alert");
  }

  // ---------- 3 Challenge ----------

  function deduce() {
    radar.setLayers(EVIDENCE, "change");
    const solved = () => "deduce" in saved().xp;
    const worth = () => Math.max(0, game.XP.deduce[saved().wrong.length] - saved().hints * game.XP.hint);
    const hints = brief.challenge.hints;

    function draw(first) {
      const { wrong, hints: used } = saved();
      const html = `
        <h1>${formatData(brief.challenge.question)}</h1>
        <p class="lead">${solved() ? "That fits the location, the shape and both channels." : game.isReplay(id) ? "Practice run. Name the cause again." : `Answer now for <span class="num">${worth()} XP</span>.`}</p>
        <div class="options">${challenge.options.map((text, i) => {
          const right = solved() && i === challenge.correct_index;
          const miss = wrong.includes(i);
          return `<button type="button" class="option${right ? " is-right" : ""}${miss ? " is-wrong" : ""}" data-do="answer" data-index="${i}" data-sound="none"${solved() || miss ? " disabled" : ""}>
            <span>${escapeHtml(text)}</span>${right ? "<em>Correct</em>" : ""}${miss ? "<em>Ruled out</em>" : ""}</button>`;
        }).join("")}</div>
        ${used ? `<ul class="hints">${hints.slice(0, used).map((h) => `<li>${formatData(h)}</li>`).join("")}</ul>` : ""}
        <div class="actions">
          ${solved() ? primary("See what happened", "next") : ""}
          ${!solved() && used < hints.length ? `<button type="button" class="btn" data-do="hint" data-sound="click">Hint (−${game.XP.hint} XP)</button>` : ""}
        </div>`;
      const handlers = {
        next: advance,
        hint: () => { game.update(id, { hints: used + 1 }); draw(false); },
        answer: (button) => {
          const i = Number(button.dataset.index);
          if (i === challenge.correct_index) {
            game.award(id, "deduce", worth(), "Named the cause");
            tone();
            sfx("success");
            sar.say("That fits the evidence. Let's see what happened.", "celebrating");
          } else {
            game.update(id, { wrong: [...wrong, i] });
            sfx("error");
            sar.say("The evidence doesn't support that. Check the shape of the changed area.", "missed");
          }
          draw(false);
        },
      };
      if (first) render(html, handlers);
      else {
        actions = handlers;
        body.innerHTML = html;
        const focus = body.querySelector('[data-do="next"]') || body.querySelector(".option:not(:disabled)");
        focus.focus({ preventScroll: !solved() });
      }
    }
    draw(true);
    sar.say(brief.voice.challenge, "alert");
  }

  // ---------- 4 Explanation ----------

  function explain() {
    const { reveal, how_nisar_detected_it: how } = explanation;
    const e = brief.explanation;
    const widest = Math.max(...e.readings.map((r) => Math.abs(r.change)));
    const area = discovery.change_zone.area;
    radar.setLayers(EVIDENCE, "change");
    radar.showPoints(points, () => true, (p) => pick(p.id));
    render(`
      <h1 class="reveal">${escapeHtml(reveal.event_label)}</h1>
      <p class="lead">${formatData(e.headline)}</p>
      <h2>${escapeHtml(e.readings_label)}</h2>
      <div class="readings">${e.readings.map((r) => `
        <button type="button" class="reading" data-do="reading" data-id="${r.point}" data-sound="toggle" aria-pressed="false">
          <span>${escapeHtml(r.label)}</span>
          <span class="reading-bar ${r.change < 0 ? "is-down" : "is-up"}" aria-hidden="true"><i style="width:${(Math.abs(r.change) / widest) * 50}%"></i></span>
          <strong>${formatData(`${r.change} dB`)}</strong>
          <small>${formatData(`${r.before} dB`)} to ${formatData(`${r.after} dB`)}</small>
        </button>`).join("")}</div>
      <p class="note">${formatData(e.readings_note)}</p>
      ${series ? `
        <h2>${escapeHtml(e.series.title)}</h2>
        <p>${formatData(e.series.text)}</p>
        <ul class="series"></ul>
        <div><button type="button" class="btn" data-do="play" data-sound="click">Play the ${series.passes.length} passes</button></div>` : ""}
      <h2>Area of strong change</h2>
      ${areaChart(area)}
      <p class="note">In this area, ${ruleText}. Other reasonable rules, from ${area.tested_db.map((d) => formatData(`${d} dB`)).join(" to ")}, give ${formatData(km2(area.low_km2))} to ${formatData(km2(area.high_km2))}. ${formatData(e.area_limit)}</p>
      <div class="actions">${primary("Make the call", "next")}</div>
      ${more("Why it looks this way", list(e.points) + paragraphs(explanation.what_radar_sees, reveal.summary))}
      ${more("How HH and HV responded", list(e.detected) + paragraphs(how.polarization_expected.text, how.polarization_observed.text, how.polarization_note))}
      ${more("What this can't prove", list(e.limits) + paragraphs(explanation.limitations, data.caveat))}
      ${more("Measurements and sources", `<dl>${reveal.metrics.map((m) => `<dt>${escapeHtml(m.label)}</dt><dd>${formatData(m.value)}</dd>`).join("")}</dl>
        <p>Change zone: ${formatData(discovery.change_zone.rule)}.</p>
        <p>Area: ${formatData(area.method)} By the same ${formatData(`${area.threshold_db} dB`)} rule, ${formatData(km2(area.opposite_km2))} changed the other way.</p>
        ${series ? `<p>Series: ${formatData(series.method)}</p>` : ""}
        <ul class="sources">${data.sources.map((s) => `<li><a href="${escapeHtml(s.url)}" target="_blank" rel="noopener">${escapeHtml(s.title)}</a> ${escapeHtml(s.name)}</li>`).join("")}</ul>
        <p class="granule">${(series ? series.passes : [discovery.slider_comparison.before, discovery.slider_comparison.after]).map((p) => escapeHtml(p.granule_id)).join("<br>")}</p>`)}`,
    { next: advance,
      reading: (button) => pick(button.dataset.id),
      play: () => {
        radar.playPasses();
        host.querySelector(".radar-view").scrollIntoView({ block: "center", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
      } });
    drawSeries();
    // The event arrives on the board, then its strongest reading answers in the console.
    const [strongest] = e.readings;
    radar.reveal(e.motion, e.from ? { x: e.from[0], y: e.from[1] } : points.find((p) => p.id === strongest.point)).then(() => {
      const row = body.querySelector(`.reading[data-id="${strongest.point}"]`);
      if (!row || current !== 3) return;
      pick(strongest.point);
      row.classList.add("is-hit");
      sfx("enter");
      haptic(20);
    });
    function pick(pointId) {
      const { change } = e.readings.find((r) => r.point === pointId) || {};
      radar.selectPoint(pointId, change ? `${e.readings_label.split(" ")[0]} ${change} dB`.replace("-", "\u2212") : "");
      body.querySelectorAll(".reading").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.id === pointId)));
    }
    sar.say(brief.voice.explanation, "pointing");
  }

  /** One small line per box, all on the same dB scale, with the value on the pass shown. */
  function drawSeries() {
    const box = body && body.querySelector(".series");
    if (!box) return;
    const now = radar.getPass();
    const { rows, channel } = brief.explanation.series;
    const start = new Date(series.passes[0].date);
    const span = new Date(series.passes.at(-1).date) - start;
    const xs = series.passes.map((p) => ((new Date(p.date) - start) / span) * 100);
    const all = rows.flatMap((r) => series.box_db[r.point][channel]);
    const [lo, hi] = [Math.min(...all), Math.max(...all)];
    const y = (v) => 36 - ((v - lo) / (hi - lo)) * 32;
    box.innerHTML = rows.map((r) => {
      const values = series.box_db[r.point][channel];
      return `<li class="is-${r.trend}">
        <span>${escapeHtml(r.label)}</span>
        <svg viewBox="0 0 100 40" preserveAspectRatio="none" role="img" aria-label="${series.passes.map((p, i) => `${p.date}: ${values[i]} dB`).join(", ")}">
          <line class="now" x1="${xs[now]}" x2="${xs[now]}" y1="0" y2="40"/>
          <polyline points="${values.map((v, i) => `${xs[i]},${y(v)}`).join(" ")}"/>
          <path class="dot" d="M${xs[now]},${y(values[now])}h0"/>
        </svg>
        <strong>${formatData(`${values[now].toFixed(2)} dB`)}</strong></li>`;
    }).join("");
    box.onclick = (event) => {
      const svg = event.target.closest("svg");
      if (!svg) return;
      const rect = svg.getBoundingClientRect();
      const at = ((event.clientX - rect.left) / rect.width) * 100;
      radar.setLayer("passes");
      radar.showPass(xs.reduce((best, x, i) => (Math.abs(x - at) < Math.abs(xs[best] - at) ? i : best), 0));
    };
  }

  function areaChart({ km2: value, low_km2: low, high_km2: high }) {
    const at = (n) => `${(n / (high * 1.12)) * 100}%`;
    return `<div class="area">
      <strong>${formatData(km2(value))}</strong>
      <div class="area-range num" aria-hidden="true" style="--low:${at(low)};--mid:${at(value)};--high:${at(high)}">
        <i></i><b></b><span style="left:var(--low)">${low.toFixed(low >= 10 ? 1 : 2)}</span><span style="left:var(--high)">${high.toFixed(high >= 10 ? 1 : 2)}</span></div>
    </div>`;
  }

  // ---------- 5 Impact ----------

  function decide() {
    const choices = impact.take_action.choices;
    const tried = new Set();
    let last = null;
    radar.setLayers(EVIDENCE, "change");

    function draw(first) {
      const done = saved().solved && (last === null || choices[last].best_choice);
      const html = `
        <h1>${done && last !== null ? "Case solved" : "Your call"}</h1>
        ${done && last !== null ? debrief() : `<p class="lead">${formatData(brief.impact.scenario)}</p>`}
        <div class="options"${done && last !== null ? " hidden" : ""}>${brief.impact.choices.map((text, i) => `
          <button type="button" class="option${tried.has(i) ? " is-wrong" : ""}" data-do="choose" data-index="${i}" data-sound="none"${tried.has(i) ? " disabled" : ""}>
            <span>${formatData(text)}</span>${tried.has(i) ? "<em>Not supported</em>" : ""}</button>`).join("")}</div>
        ${last !== null && !choices[last].best_choice ? `<p class="feedback">${formatData(choices[last].feedback)}</p>` : ""}`;
      const handlers = {
        report: () => openReport(entry),
        choose: (button) => {
          last = Number(button.dataset.index);
          if (choices[last].best_choice) {
            game.award(id, "decide", game.XP.decide[Math.min(tried.size, 2)], "Made the call");
            game.update(id, { solved: true });
            sfx("achievement");
            sar.say("Case closed. The map shows where to look, not what to conclude.", "celebrating");
            draw(true);
          } else {
            tried.add(last);
            sfx("error");
            sar.say("The evidence doesn't support that step. Read why, then try another.", "missed");
            draw(false);
          }
        },
      };
      if (first) render(html, handlers);
      else {
        actions = handlers;
        body.innerHTML = html;
        body.querySelector(".option:not(:disabled)").focus();
      }
    }

    function debrief() {
      const { summary } = impact;
      return `
        <p class="score num">${game.caseXp(id)}<small> / ${game.CASE_MAX} XP</small></p>
        <p>${formatData(choices[last].feedback)}</p>
        <div><button type="button" class="btn" data-do="report" data-sound="click"><i class="fa-solid fa-arrow-up-from-bracket" aria-hidden="true"></i> Share report</button></div>
        ${badgeList(id)}
        <h2>What to remember</h2>
        ${list(brief.impact.takeaways)}
        ${more("Full case summary", paragraphs(summary.what_happened, summary.what_nisar_observed, summary.looking_forward))}`;
    }
    draw(true);
    sar.say(brief.voice.impact, "idle");
  }

  go(current);
  return () => {
    unmountStrip();
    radar.destroy();
    sar.destroy();
  };
}

// Bonus case, "Radar can't tell": test four theories, and find that two are left.
// The winning report is "Not enough evidence". Measurements come from case-02's time series.
import * as game from "./game.js";
import { loadBonus, loadCase } from "./data.js";
import { badgeList } from "./hud.js";
import { escapeHtml, formatData } from "./format.js";
import { createRadar } from "./radar.js";
import { createSar } from "./sar.js";
import { sfx } from "./sound.js";
import { mountStrip } from "./strip.js";

let openedEarly = false;

export async function mountBonus(host, { cases, bonus, reload }) {
  const needed = cases.find((c) => c.id === bonus.needs);
  const saved = () => game.record(bonus.id);
  document.title = `SARlock: ${bonus.title}`;
  if (!game.solved(needed.id) && !openedEarly && !Object.keys(saved().xp).length) return gate(host, { cases, bonus, reload, needed });

  let info;
  let loaded;
  try {
    [info, loaded] = await Promise.all([loadBonus(bonus), loadCase(needed)]);
  } catch (err) {
    host.innerHTML = `<section class="message"><h1>This case couldn't load</h1><p>Choose a case from the mission map.</p><a class="btn btn-primary" href="#map">Open the map</a></section>`;
    return () => {};
  }
  const { stage } = loaded;
  const discovery = stage("discovery");
  const { box_db: boxes, last_change_db: changes, passes } = discovery.time_series;
  const points = discovery.hotspots;
  const [june, october] = [0, passes.length - 1];

  /** Fill "{point.HV.change}" and similar from the measured series. */
  const fill = (text) => formatData(text.replace(/\{(\w+)\.(\w+)\.(\w+)\}/g, (_, box, pol, what) => {
    const change = changes[info[box]][pol];
    if (what === "change") return `${change > 0 ? "+" : ""}${change.toFixed(2)} dB`;
    return `${boxes[info[box]][pol][what === "june" ? june : october].toFixed(2)} dB`;
  }));

  host.innerHTML = `
    <section class="case" data-case="bonus">
      <div class="track"><p>Bonus case, up to <span class="num">${game.BONUS_MAX} XP</span></p></div>
      <div class="case-radar"></div>
      <div class="case-console">
        <div class="case-sar"></div>
        <div class="case-body" tabindex="-1"></div>
      </div>
    </section>`;
  const unmountStrip = mountStrip(host.querySelector(".case"), { cases, bonus, id: bonus.id, reload });
  const body = host.querySelector(".case-body");
  const sar = createSar(host.querySelector(".case-sar"));
  const radar = createRadar(host.querySelector(".case-radar"), loaded);
  radar.setChannel(info.channel);
  radar.setLayers([{ key: "passes", label: `${passes.length} passes` }, { key: "change", label: "Change map" }], "passes");
  radar.showPass(october);
  const board = [info.point, info.reference].map((id) => points.find((p) => p.id === id));
  radar.showPoints(board, () => true, (p) => radar.selectPoint(p.id));
  radar.selectPoint(info.point);

  // What each test puts on the board.
  const show = {
    both: () => { radar.setLayer("change"); radar.selectPoint(info.point); },
    reference: () => { radar.setLayer("change"); radar.selectPoint(info.reference); },
    june: () => { radar.setLayer("passes"); radar.showPass(june); radar.selectPoint(info.point); },
  };

  let open = null; // test whose result is showing
  const ran = (id) => id in saved().xp;
  const allRan = () => info.tests.every((t) => ran(t.id));
  const wrong = { verdict: [], next: [], ...saved().missed };
  let answered = null; // text of the last answer

  function theories() {
    return `<ul class="theories">${info.theories.map((t) => {
      const out = t.out && ran(t.out);
      return `<li class="${out ? "is-out" : ""}"><span>${escapeHtml(t.label)}</span> <em>${out ? "Ruled out" : allRan() ? "Still fits" : "Possible"}</em></li>`;
    }).join("")}</ul>`;
  }

  function question(key) {
    const q = info[key];
    const done = key in saved().xp;
    return `
      <h2 class="ask">${escapeHtml(q.question)}</h2>
      <div class="options">${q.options.map((text, i) => {
        const right = done && i === q.correct_index;
        const miss = wrong[key].includes(i);
        return `<button type="button" class="option${right ? " is-right" : ""}${miss ? " is-wrong" : ""}" data-ask="${key}" data-index="${i}" data-sound="none"${done || miss ? " disabled" : ""}>
          <span>${escapeHtml(text)}</span>${right ? "<em>Correct</em>" : ""}${miss ? "<em>Not supported</em>" : ""}</button>`;
      }).join("")}</div>`;
  }

  function draw() {
    const xp = saved().xp;
    const feedback = answered ? `<p class="feedback${answered.right ? " is-right" : ""}" role="status">${formatData(answered.text)}</p>` : "";
    if (saved().solved) {
      body.innerHTML = `
        <h1>Case closed: not enough evidence</h1>
        <p class="score num">${game.caseXp(bonus.id)}<small> / ${game.BONUS_MAX} XP</small></p>
        ${feedback}
        ${badgeList(bonus.id)}
        ${theories()}
        <h2>What to remember</h2>
        <ol class="points">${info.remember.map((t) => `<li>${formatData(t)}</li>`).join("")}</ol>
        ${about()}`;
      return;
    }
    const test = info.tests.find((t) => t.id === open);
    body.innerHTML = `
      <h1>${escapeHtml(info.question)}</h1>
      ${allRan() ? "" : `<p class="lead">${escapeHtml(info.instruction)}</p>`}
      ${theories()}
      ${"verdict" in xp ? "" : `
        <div class="tests" role="group" aria-label="Tests">${info.tests.map((t) => `
          <button type="button" class="btn" data-test="${t.id}" data-sound="none" aria-pressed="${t.id === open}">${ran(t.id) ? '<i class="fa-solid fa-check" aria-hidden="true"></i> ' : ""}${escapeHtml(t.label)}</button>`).join("")}</div>
        <div class="clue" aria-live="polite"${test ? "" : " hidden"}>${test ? `<p>${fill(test.found)}</p>` : ""}</div>`}
      ${allRan() && !("verdict" in xp) ? question("verdict") : ""}
      ${feedback}
      ${"verdict" in xp ? question("next") : ""}
      ${about()}`;
  }

  const about = () => `
    <details class="more"><summary>Limits and sources</summary>
      <ol class="points">${info.limits.map((t) => `<li>${formatData(t)}</li>`).join("")}</ol>
      <ul class="sources">${info.sources.map((s) => `<li><a href="${escapeHtml(s.url)}" target="_blank" rel="noopener">${escapeHtml(s.title)}</a> ${escapeHtml(s.name)}</li>`).join("")}</ul>
    </details>`;

  body.addEventListener("click", (event) => {
    const test = event.target.closest("[data-test]");
    const ask = event.target.closest("[data-ask]");
    if (test) {
      open = test.dataset.test;
      show[open]();
      const label = info.tests.find((t) => t.id === open).label;
      if (game.award(bonus.id, open, game.BONUS_XP.test, label)) sfx("success");
      else sfx("toggle");
      draw();
      body.querySelector(`[data-test="${open}"]`).focus({ preventScroll: true });
      if (allRan()) sar.say(["Two theories still fit.", "What can you honestly report?"], "idle");
    } else if (ask) {
      const key = ask.dataset.ask;
      const i = Number(ask.dataset.index);
      const right = i === info[key].correct_index;
      answered = { right, text: info[key].responses[i] };
      if (right) {
        game.award(bonus.id, key, game.BONUS_XP[key][wrong[key].length], key === "verdict" ? "Knew the limit" : "Chose the next step");
        if (key === "next") game.update(bonus.id, { solved: true });
        sfx(key === "next" ? "achievement" : "success");
        sar.say(key === "verdict" ? "That's the honest answer. Now find out what's missing." : "Knowing what radar can't show is part of the job.", "celebrating");
      } else {
        wrong[key].push(i);
        game.update(bonus.id, { missed: wrong });
        sfx("error");
        sar.say("The evidence doesn't go that far. Try again.", "missed");
      }
      draw();
      (body.querySelector(".option:not(:disabled)") || body).focus({ preventScroll: true });
      const from = body.querySelector(".feedback");
      if (from) from.scrollIntoView({ block: "nearest" });
    }
  });

  draw();
  sar.say(info.voice.start, "idle");
  return () => {
    unmountStrip();
    radar.destroy();
    sar.destroy();
  };
}

/** The bonus gives away its case, so it asks first. */
function gate(host, context) {
  let inner = () => {};
  host.innerHTML = `
    <section class="message">
      <h1>Solve this case first: ${escapeHtml(context.needed.title)}</h1>
      <p>This bonus picks up where that case ends, so it gives the answer away.</p>
      <div class="actions">
        <a class="btn btn-primary" href="#case/${context.needed.id}" data-sound="none">Open that case</a>
        <button type="button" class="btn" data-anyway data-sound="none">Open it anyway</button>
      </div>
    </section>`;
  host.querySelector("[data-anyway]").addEventListener("click", async () => {
    openedEarly = true;
    host.replaceChildren();
    inner = await mountBonus(host, context);
    if (!host.isConnected) inner();
  });
  return () => inner();
}

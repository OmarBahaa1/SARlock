// Mission bar: rank, XP, solved cases, map switch. Also toasts and the mission log.
import * as game from "./game.js";
import { escapeHtml } from "./format.js";
import { openReport } from "./report.js";
import { sfx } from "./sound.js";

const reduced = matchMedia("(prefers-reduced-motion: reduce)");

/** Count a number up to its value in under half a second. */
export function countUp(el, to, unit = "", from = 0) {
  if (reduced.matches || from === to) { el.textContent = `${to}${unit}`; return; }
  const started = performance.now();
  const step = (now) => {
    const t = Math.min(1, (now - started) / 450);
    el.textContent = `${Math.round(from + (to - from) * (1 - (1 - t) ** 3))}${unit}`;
    if (t < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

// Rewards leave from where the visitor last acted.
let lastPoint = null;
document.addEventListener("pointerdown", (event) => { lastPoint = [event.clientX, event.clientY]; }, true);

export function createHud(host, { cases, bonus, getMapMode, setMapMode }) {
  host.innerHTML = `
    <a class="hud-logo" href="#" aria-label="SARlock home"><img src="assets/images/mark.svg" alt=""><span>SARlock</span></a>
    <button type="button" class="hud-rank" data-log data-sound="click" aria-haspopup="dialog">
      <span class="hud-rank-name"></span>
      <span class="hud-xp num"></span>
      <span class="hud-bar" aria-hidden="true"><i></i></span>
    </button>
    <p class="hud-solved"><span class="num"></span> <span>solved</span></p>
    <div class="seg" role="group" aria-label="Map type">
      <button type="button" data-map="globe" data-sound="toggle">3D</button>
      <button type="button" data-map="flat" data-sound="toggle">2D</button>
    </div>
    <div class="hud-tools">
      <div id="sound-control"></div>
      <button type="button" class="tool-btn" data-about>About</button>
    </div>`;
  const q = (s) => host.querySelector(s);
  let shown = 0;

  function sync() {
    const xp = game.totalXp();
    const { name, from, next } = game.rank(xp);
    q(".hud-rank-name").textContent = name;
    countUp(q(".hud-xp"), xp, next ? ` / ${next.from} XP` : " XP", shown);
    shown = xp;
    q(".hud-bar i").style.transform = `scaleX(${next ? (xp - from) / (next.from - from) : 1})`;
    q(".hud-rank").setAttribute("aria-label", `Rank ${name}, ${xp} XP. Open mission log`);
    q(".hud-solved .num").textContent = `${game.solvedCount()}/${cases.length}`;
  }
  function syncMap() {
    host.querySelectorAll("[data-map]").forEach((b) => {
      const on = getMapMode() === b.dataset.map && location.hash === "#map";
      b.setAttribute("aria-pressed", String(on));
    });
  }
  host.addEventListener("click", (event) => {
    const button = event.target.closest("[data-map]");
    if (button) { setMapMode(button.dataset.map); syncMap(); }
    if (event.target.closest("[data-log]")) openLog([...cases, bonus]);
  });

  /** A spark carries the XP from the action to the rank bar, then the bar answers. */
  async function deliver() {
    const bar = q(".hud-rank");
    const box = bar.getBoundingClientRect();
    if (lastPoint && !reduced.matches) {
      const spark = document.createElement("div");
      spark.className = "spark";
      document.body.append(spark);
      const [x, y] = lastPoint;
      await spark.animate(
        [{ transform: `translate(${x}px, ${y}px) scale(1)` }, { transform: `translate(${box.left + box.width / 2}px, ${box.bottom - 8}px) scale(0.5)` }],
        { duration: 420, easing: "cubic-bezier(0.5, 0, 0.2, 1)" },
      ).finished;
      spark.remove();
    }
    sync();
    if (!reduced.matches) bar.animate([{ transform: "scale(1)" }, { transform: "scale(1.05)" }, { transform: "scale(1)" }], { duration: 260, easing: "ease-out" });
  }

  const toasts = document.getElementById("toasts");
  /** One message at a time: a new reward replaces the last, so the board stays clear. */
  function toast(html, className = "") {
    const el = document.createElement("div");
    el.className = `toast ${className}`;
    el.innerHTML = html;
    toasts.replaceChildren(el);
    setTimeout(() => el.remove(), 2600);
  }
  document.addEventListener("sarlock:game", ({ detail }) => {
    if (detail.gained) deliver();
    else sync();
    if (!detail.gained) return;
    const badge = (detail.badges || [])[0];
    if (detail.rankUp) sfx("achievement");
    toast(`<span class="num">+${detail.gained} XP</span> ${
      detail.rankUp ? `<i class="fa-solid fa-angles-up stamp" aria-hidden="true"></i> New rank: ${escapeHtml(detail.rankUp)}`
        : badge ? `<i class="fa-solid ${badge.icon} stamp" aria-hidden="true"></i> Badge: ${escapeHtml(badge.name)}`
          : escapeHtml(detail.label)}`, detail.rankUp ? "is-rank" : "");
  });
  sync();
  syncMap();
  return { syncMap };
}

// ---------- mission log ----------

export const badgeList = (id) => `<ul class="badges">${game.badges(id).map((b) => `
  <li class="${b.earned ? "is-earned" : ""}">
    <i class="fa-solid ${b.icon}" aria-hidden="true"></i>
    <span><strong>${escapeHtml(b.name)}</strong> <small>${b.earned ? "Earned" : escapeHtml(b.how)}</small></span>
  </li>`).join("")}</ul>`;

function openLog(cases) {
  const dialog = document.createElement("dialog");
  dialog.className = "sheet";
  dialog.setAttribute("aria-labelledby", "log-title");
  const current = game.rank();
  dialog.innerHTML = `
    <div class="sheet-head"><h2 id="log-title">Mission log</h2><button type="button" class="tool-btn" data-close>Close</button></div>
    <div class="sheet-body">
      <ol class="ranks">${game.RANKS.map((r, i) => `
        <li class="${i <= current.index ? "is-reached" : ""}"${i === current.index ? ' aria-current="step"' : ""}>
          <strong>${r.name}</strong> <span class="num">${r.from} XP</span></li>`).join("")}</ol>
      <div class="log-reset">
        <p>Playing again, or handing over to someone else?</p>
        <button type="button" class="btn" data-reset>Reset Mission</button>
      </div>
      ${cases.map((c) => `
        <h3>${escapeHtml(c.title)} <span class="num">${game.caseXp(c.id)} / ${game.maxXp(c.id)} XP</span></h3>
        ${badgeList(c.id)}
        ${c.folder && game.solved(c.id) ? `<button type="button" class="btn log-report" data-report="${c.id}" data-sound="click">Share report</button>` : ""}`).join("")}
      <div class="sheet-foot">
        <button type="button" class="tool-btn" data-about>About and credits</button>
        <a class="tool-btn" href="https://github.com/OmarBahaa1/SARlock" target="_blank" rel="noopener">GitHub</a>
      </div>
    </div>`;
  document.body.append(dialog);
  dialog.addEventListener("close", () => dialog.remove());
  dialog.addEventListener("click", (event) => {
    const reset = event.target.closest("[data-reset]");
    const report = event.target.closest("[data-report]");
    if (report) { dialog.close(); openReport(cases.find((c) => c.id === report.dataset.report)); return; }
    if (reset && reset.dataset.reset !== "sure") {
      reset.dataset.reset = "sure";
      reset.textContent = "Yes, erase everything";
      reset.previousElementSibling.textContent = "This clears all XP, badges and solved cases in this browser.";
    } else if (reset) {
      game.reset();
      dialog.close();
      location.hash = "#";
    } else if (event.target === dialog || event.target.closest("[data-close], [data-about]")) {
      dialog.close();
    }
  });
  dialog.showModal();
}

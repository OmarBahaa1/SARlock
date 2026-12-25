// The mission strip: where you are in the run of cases, and the way to the next one.
import * as game from "./game.js";
import { escapeHtml } from "./format.js";
import { guideButton } from "./guide.js";

const two = (n) => String(n).padStart(2, "0");

export function mountStrip(section, { cases, bonus, id, reload }) {
  const run = [...cases.map((c) => ({ id: c.id, title: c.title, href: `#case/${c.id}` })), { id: bonus.id, title: bonus.title, href: "#bonus" }];
  const at = run.findIndex((c) => c.id === id);
  const [prev, next] = [run[at - 1], run[at + 1]];
  const strip = document.createElement("nav");
  strip.className = "strip";
  strip.setAttribute("aria-label", "Cases");
  section.append(strip);

  function draw() {
    const ready = game.solved(id);
    const locked = next && next.id === bonus.id && !game.solved(bonus.needs);
    strip.innerHTML = `
      <p><span class="num"><span class="strip-word">CASE </span>${two(at + 1)} / ${two(run.length)}</span> <span class="strip-title">${escapeHtml(run[at].title)}</span></p>
      ${guideButton()}
      <button type="button" class="tool-btn" data-repeat data-sound="click" aria-label="Repeat this case"><i class="fa-solid fa-rotate-left" aria-hidden="true"></i><span>Repeat</span></button>
      ${prev ? `<a class="tool-btn" href="${prev.href}" data-sound="none" aria-label="Previous case: ${escapeHtml(prev.title)}"><i class="fa-solid fa-arrow-left" aria-hidden="true"></i><span>Prev</span></a>`
    : '<button type="button" class="tool-btn" disabled aria-label="No previous case"><i class="fa-solid fa-arrow-left" aria-hidden="true"></i><span>Prev</span></button>'}
      <a class="tool-btn strip-next${ready ? " is-ready" : ""}" href="${next ? next.href : "#map"}" data-sound="none"${next ? ` aria-label="Next case: ${escapeHtml(next.title)}${locked ? ", locked" : ""}"` : ""}>
        ${locked ? '<i class="fa-solid fa-lock" aria-hidden="true"></i>' : ""}${next ? "Next Case" : "Mission map"} <span class="strip-arrow" aria-hidden="true">→</span></a>`;
  }
  strip.addEventListener("click", (event) => {
    if (!event.target.closest("[data-repeat]")) return;
    game.replay(id);
    reload();
  });
  document.addEventListener("sarlock:game", draw);
  draw();
  return () => document.removeEventListener("sarlock:game", draw);
}

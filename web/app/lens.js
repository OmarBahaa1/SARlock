// Where the intro lands: the real radar scene fills the page. The pointer is a lens
// that shows the same ground 12 days later.
import * as game from "./game.js";
import { createSar } from "./sar.js";
import { openTour } from "../tour/tour.js";

const LOOP = [
  ["Inspect", "Compare two radar passes"],
  ["Mark", "Pin the spot that changed"],
  ["Deduce", "Name the cause"],
  ["Decide", "Choose what happens next"],
];

export function mountLens(host, { cases, tour }) {
  const started = game.totalXp() > 0;
  const next = cases.find((c) => !game.solved(c.id));
  host.innerHTML = `
    <section class="lens-view">
      <div class="lens" tabindex="0" role="group" aria-label="Radar scene with a movable lens. Use the arrow keys to move it.">
        ${scene("before", "Radar image of Chókwè, Mozambique, 2026-01-05")}
        ${scene("after", "The same ground, 2026-01-17")}
      </div>
      <div class="lens-ring" aria-hidden="true"><span class="num">2026-01-17</span></div>
      <div class="lens-copy">
        <h1>Every disaster leaves a trace</h1>
        <p class="lead">You're an orbital radar detective. Study real NISAR images, mark what changed and crack the case.</p>
        <div class="actions">
          <a class="btn btn-primary" href="#map" data-sound="none">Open the map <span aria-hidden="true">→</span></a>
          ${started && next ? `<a class="btn" href="#case/${next.id}" data-sound="none">Continue case</a>` : ""}
          <button type="button" class="btn" id="tour-btn" data-sound="none">60-second tour</button>
        </div>
        <div class="lens-sar"></div>
      </div>
      <ol class="loop">${LOOP.map(([name, text]) => `<li><strong>${name}</strong> <span>${text}</span></li>`).join("")}</ol>
      <p class="lens-credit">Chókwè, Mozambique. NISAR HH, <span class="num">2026-01-05</span>, 30 km wide.</p>
    </section>`;

  const sar = createSar(host.querySelector(".lens-sar"));
  const greet = () => sar.say(["I'm Sar. Move the lens across the ground.", "Inside it, 12 days have passed."], "idle");
  greet();
  const start = () => openTour({ onClose: greet });
  host.querySelector("#tour-btn").addEventListener("click", start);
  if (tour) start();

  const stopLens = followPointer(host.querySelector(".lens-view"));
  return () => {
    stopLens();
    sar.destroy();
  };
}

export const scene = (pass, alt) => `
  <picture>
    <source media="(max-width: 860px)" srcset="assets/home/${pass}-small.webp">
    <img class="lens-${pass}" src="assets/home/${pass}-large.webp" alt="${alt}" draggable="false">
  </picture>`;

/** Where the lens rests, in %: over ground that changed, clear of the text. */
export const REST = () => (matchMedia("(max-width: 860px) and (orientation: portrait)").matches ? [58, 24] : [70, 47]);

function followPointer(home) {
  const lens = home.querySelector(".lens");
  let [x, y] = REST();
  let goal = [x, y];
  let frame = 0;
  const draw = () => {
    home.style.setProperty("--x", `${x}%`);
    home.style.setProperty("--y", `${y}%`);
  };
  // The lens trails the pointer slightly, so it feels like moving an instrument.
  const follow = () => {
    x += (goal[0] - x) * 0.2;
    y += (goal[1] - y) * 0.2;
    draw();
    frame = Math.hypot(goal[0] - x, goal[1] - y) > 0.05 ? requestAnimationFrame(follow) : 0;
  };
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const moveTo = (nx, ny) => {
    goal = [Math.min(100, Math.max(0, nx)), Math.min(100, Math.max(0, ny))];
    if (reduced.matches) { [x, y] = goal; draw(); } else if (!frame) frame = requestAnimationFrame(follow);
  };
  const take = (event) => {
    const box = home.getBoundingClientRect();
    moveTo(((event.clientX - box.left) / box.width) * 100, ((event.clientY - box.top) / box.height) * 100);
  };
  home.addEventListener("pointermove", take);
  home.addEventListener("pointerdown", take);
  lens.addEventListener("keydown", (event) => {
    const step = { ArrowLeft: [-4, 0], ArrowRight: [4, 0], ArrowUp: [0, -4], ArrowDown: [0, 4] }[event.key];
    if (!step) return;
    event.preventDefault();
    moveTo(goal[0] + step[0], goal[1] + step[1]);
  });
  draw();
  return () => cancelAnimationFrame(frame);
}

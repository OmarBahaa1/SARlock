// First screen: the real radar scene fills the page. The pointer is a lens that
// shows the same ground 12 days later.
import * as game from "./game.js";
import { createSar } from "./sar.js";
import { openTour } from "../tour/tour.js";

const LOOP = [
  ["Inspect", "Compare two radar passes"],
  ["Mark", "Pin the spot that changed"],
  ["Deduce", "Name the cause"],
  ["Decide", "Choose what happens next"],
];

export function mountHome(host, { cases, tour }) {
  const started = game.totalXp() > 0;
  const next = cases.find((c) => !game.record(c.id).solved);
  host.innerHTML = `
    <section class="home">
      <div class="lens" tabindex="0" role="group" aria-label="Radar scene with a movable lens. Use the arrow keys to move it.">
        ${scene("before", "Radar image of Chókwè, Mozambique, 2026-01-05")}
        ${scene("after", "The same ground, 2026-01-17")}
      </div>
      <div class="sweep" aria-hidden="true" hidden>
        <div class="sweep-scene"><div class="sweep-ground">${scene("after", "")}</div></div>
        <div class="beam"><i class="fa-solid fa-satellite"></i><span class="num">2026-01-17</span></div>
      </div>
      <button type="button" class="tool-btn sweep-skip" data-sound="none" hidden>Skip intro</button>
      <div class="lens-ring" aria-hidden="true"><span class="num">2026-01-17</span></div>
      <div class="home-copy">
        <h1>Every disaster leaves a trace</h1>
        <p class="lead">You're an orbital radar detective. Study real NISAR images, mark what changed and crack the case.</p>
        <div class="actions">
          <a class="btn btn-primary" id="start-btn" href="#map" data-sound="none">Start Mission</a>
          ${started && next ? `<a class="btn" href="#case/${next.id}" data-sound="none">Continue case</a>` : ""}
          <button type="button" class="btn" id="tour-btn" data-sound="none">60-second tour</button>
        </div>
        <div class="home-sar"></div>
      </div>
      <ol class="loop">${LOOP.map(([name, text]) => `<li><strong>${name}</strong> <span>${text}</span></li>`).join("")}</ol>
      <p class="home-credit">Chókwè, Mozambique. NISAR HH, <span class="num">2026-01-05</span>, 30 km wide.</p>
    </section>`;

  const sar = createSar(host.querySelector(".home-sar"));
  const greet = () => sar.say(["I'm Sar. Move the lens across the ground.", "Inside it, 12 days have passed."], "greeting");
  greet();
  const start = () => openTour({ onClose: greet });
  host.querySelector("#tour-btn").addEventListener("click", start);
  if (tour) start();

  const stopLens = mountLens(host.querySelector(".home"));
  const stopIntro = tour ? () => {} : playIntro(host.querySelector(".home"));
  return () => {
    stopIntro();
    stopLens();
    sar.destroy();
  };
}

const scene = (pass, alt) => `
  <picture>
    <source media="(max-width: 860px)" srcset="assets/home/${pass}-small.webp">
    <img class="lens-${pass}" src="assets/home/${pass}-large.webp" alt="${alt}" draggable="false">
  </picture>`;

const INTRO_KEY = "sarlock.intro";
const seen = () => {
  try {
    if (sessionStorage.getItem(INTRO_KEY)) return true;
    sessionStorage.setItem(INTRO_KEY, "1");
    return false;
  } catch (err) {
    return true; // no storage: never replay it on every visit
  }
};

/**
 * First visit: the second pass is swept in from the west, then closes down to the lens.
 * It sits behind the text and buttons, so they work the whole time. Any press ends it.
 */
function playIntro(home) {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches || document.hidden || seen()) return () => {};
  const sweep = home.querySelector(".sweep");
  const skip = home.querySelector(".sweep-skip");
  const swath = sweep.querySelector(".sweep-scene");
  const ground = sweep.querySelector(".sweep-ground");
  const beam = sweep.querySelector(".beam");
  const running = [];
  let over = false;
  home.classList.add("is-intro");
  skip.hidden = false;

  const finish = () => {
    if (over) return;
    over = true;
    clearTimeout(tooSlow);
    running.forEach((a) => a.cancel());
    home.classList.remove("is-intro", "is-sweeping");
    sweep.remove();
    skip.remove();
    ["pointerdown", "keydown"].forEach((type) => window.removeEventListener(type, finish, true));
  };
  ["pointerdown", "keydown"].forEach((type) => window.addEventListener(type, finish, true));
  const tooSlow = setTimeout(finish, 4500); // slow network: go straight to the lens

  const animate = (el, frames, options) => {
    const a = el.animate(frames, { fill: "both", ...options });
    running.push(a);
    return a.finished;
  };
  (async () => {
    sweep.hidden = false;
    const fonts = Promise.race([document.fonts.ready, new Promise((done) => setTimeout(done, 1200))]);
    await Promise.all([fonts, ...[...home.querySelectorAll(".lens img, .sweep img")].map((img) => img.decode())]);
    // Let the page draw the images once, so the sweep starts smoothly.
    for (let i = 0; i < 3; i += 1) await new Promise(requestAnimationFrame);
    if (over) return;
    clearTimeout(tooSlow);
    home.classList.add("is-sweeping");
    const pass = { duration: 1500, easing: "cubic-bezier(0.45, 0.05, 0.35, 1)" };
    await Promise.all([
      // The swath slides in while the ground inside it holds still. Transforms only, so it stays smooth.
      animate(swath, [{ transform: "translateX(-100%)" }, { transform: "none" }], pass),
      animate(ground, [{ transform: "translateX(100%)" }, { transform: "none" }], pass),
      animate(beam, [{ transform: "translateX(0)" }, { transform: `translateX(${home.clientWidth}px)` }], pass),
      animate(beam, [{ opacity: 1 }, { opacity: 1, offset: 0.9 }, { opacity: 0 }], { duration: pass.duration }),
    ]);
    await animate(swath,
      [{ clipPath: "circle(120vmax at var(--x) var(--y))" }, { clipPath: "circle(var(--lens-size) at var(--x) var(--y))" }],
      { duration: 700, delay: 100, easing: "cubic-bezier(0.3, 0.7, 0.2, 1)" });
    finish();
  })().catch(finish); // cancelled, or an image failed
  return finish;
}

function mountLens(home) {
  const lens = home.querySelector(".lens");
  const portrait = matchMedia("(max-width: 860px) and (orientation: portrait)");
  // Where the lens rests: over ground that changed, clear of the text.
  const rest = () => (portrait.matches ? [58, 24] : [70, 47]);
  let [x, y] = rest();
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

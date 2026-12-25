// The 15-second story between the first screen and the lens: cloud blocks an optical
// satellite, NISAR sends its own signal through, and the real change map appears.
//
// Every moving part is one animation on the same clock (see score()), so pausing
// and jumping can't pull the scene apart. With reduced motion, each beat is a still.
import * as voice from "../voice/voice.js";
import { coordinates, loadCase } from "./data.js";
import { escapeHtml, formatData } from "./format.js";
import { globePaths, project } from "./globe.js";
import { REST, scene } from "./lens.js";
import { createPresenter } from "./presenter.js";

const LENGTH = 20; // the score is written in 20 counts
const PACE = 1.35; // counts a second, so it plays in 15 seconds
const clock = (counts) => `0:${String(Math.round(counts / PACE)).padStart(2, "0")}`;
const BEATS = [
  { from: 0, still: 6.4, title: "Ordinary satellites need a clear sky",
    say: "They see what our eyes see. When cloud rolls in, they see nothing." },
  { from: 7, still: 12.3, title: "NISAR brings its own signal",
    say: "Its microwaves pass straight through cloud and echo back." },
  { from: 13, still: 18.2, title: "Radar shows what changed",
    say: "Twelve days apart, this river corridor sends back a far weaker echo. Why?" },
];
// Sar watches along: [second, state].
const FACES = [[0, "idle"], [2.7, "alert"], [4.8, "missed"], [7, "idle"], [9.8, "alert"], [13, "alert"], [15.8, "pointing"]];
const SETTLE = "cubic-bezier(0.22, 0.61, 0.36, 1)";
const SPRING = "cubic-bezier(0.3, 1.5, 0.5, 1)";

// The scene is drawn on a 1000 × 1000 stage.
const GLOBE = { x: 500, y: 700, r: 430, lat: -44, lng: 22 };
const DISH = [622, 262];

export async function mountIntro(host, { cases }) {
  const target = cases[0];
  const { data, brief } = await loadCase(target);
  const { before_date: first, after_date: second } = data.observation_period;
  const [corridor, , reference] = brief.explanation.readings;
  const spot = data.experiences.flatMap((e) => e.hotspots || []).find((p) => p.id === corridor.point);
  const ground = project(GLOBE, target.lng, target.lat);

  host.innerHTML = `
    <section class="intro" aria-label="Opening story">
      <div class="intro-world" aria-hidden="true">
        ${layer("globe", globeSvg())}
        <div class="intro-disc"><canvas class="cloud-low"></canvas><canvas class="cloud-high"></canvas><i></i></div>
        ${layer("target", targetSvg(ground))}
        ${layer("beam", `<path class="beam-long" d="M600 214L${ground[0] - 46} ${ground[1]}h92Z"/><path class="beam-short" d="M600 214L556 440h52Z"/>`)}
        ${layer("optical", opticalSvg())}
        ${layer("waves", wavesSvg(ground))}
        ${layer("nisar", nisarSvg())}
      </div>
      <div class="intro-card" aria-hidden="true"><div class="intro-flip">
        <dl class="intro-front">
          <div><dt>Sensor</dt><dd>Optical camera</dd></div>
          <div><dt>Target</dt><dd class="num">${coordinates(target)}</dd></div>
          <div><dt>Light</dt><dd>Reflected sunlight</dd></div>
          <div><dt>Ground</dt><dd>In view</dd></div>
        </dl>
        <p class="intro-back"><i class="fa-solid fa-cloud"></i><strong>NO DATA · SKY BLOCKED</strong></p>
      </div></div>
      <div class="intro-real">
        <div class="intro-pass">${scene("before", "")}</div>
        <div class="intro-change"><div class="intro-ground">${scene("change", "Radar change map of the ground around Chókwè, Mozambique")}</div></div>
        <div class="intro-sweep"></div>
        <div class="intro-shade"></div>
        <div class="intro-square"><div class="intro-reading" style="left:${spot.x}%;top:${spot.y}%"><i></i>
          <p>${escapeHtml(corridor.label)}<strong>${formatData(`${corridor.change} dB`)}</strong><small>Unchanged ground: ${formatData(`${reference.change} dB`)}</small></p></div></div>
      </div>
      <div class="intro-copy"><div class="intro-sar"></div><h1></h1><p></p></div>
      <p class="intro-note intro-note-drawn">Illustration, not a real pass</p>
      <p class="intro-note intro-note-real">${formatData(`NISAR HH change, ${first} to ${second}, 30 km scene.`)}
        <span><b class="is-before"></b>Brighter before</span> <span><b class="is-after"></b>Brighter after</span></p>
      <div class="intro-bar voice-controls" role="group" aria-label="Intro player">
        <div class="intro-play"></div>
        <p class="intro-time num"><span>0:00</span> / ${clock(LENGTH)}</p>
        <div class="intro-track">${BEATS.map((b, i) => `
          <button type="button" data-beat="${i}" data-sound="none" style="flex-grow:${end(i) - b.from}" aria-label="Part ${i + 1}: ${b.title}"><i></i></button>`).join("")}</div>
        <button type="button" class="tool-btn intro-skip" data-sound="none">Skip to map <span aria-hidden="true">→</span></button>
      </div>
    </section>`;

  const root = host.querySelector(".intro");
  const q = (s) => root.querySelector(s);
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  drawClouds(q(".cloud-low"), 7);
  drawClouds(q(".cloud-high"), 23);

  // Where the wave lands on screen, so the real image can open from that point.
  const aim = () => {
    const world = q(".intro-world").getBoundingClientRect();
    root.style.setProperty("--tx", `${world.left + (ground[0] / 1000) * world.width}px`);
    root.style.setProperty("--ty", `${world.top + (ground[1] / 1000) * world.height}px`);
    const [x, y] = REST();
    root.style.setProperty("--x", `${x}%`);
    root.style.setProperty("--y", `${y}%`);
  };
  aim();
  window.addEventListener("resize", aim);

  const presenter = createPresenter(q(".intro-sar"));
  let face = "idle";
  const tracks = score(root);
  const caption = voice.createCaption(q(".intro-copy p"));
  let playing = true;
  let over = false;
  let beat = -1;
  let time = 0; // counts
  let last = performance.now();
  let frame = 0;

  let ready = false; // the real images are decoded
  Promise.all([...root.querySelectorAll(".intro-real img")].map((img) => img.decode()))
    .then(() => { ready = true; }, () => finish());
  const skip = () => finish("#map");

  const syncPlay = voice.mountControls(q(".intro-play"), { label: "intro", isPlaying: () => playing, toggle });
  // The bar reads: play, time, progress, voice, skip.
  root.querySelector(".intro-bar").insertBefore(q(".intro-play").lastElementChild, q(".intro-skip"));
  syncPlay();

  function draw() {
    const now = BEATS.findLastIndex((b) => time >= b.from);
    if (now !== beat) {
      beat = now;
      root.dataset.beat = beat + 1;
      q(".intro-copy h1").textContent = BEATS[beat].title;
      voice.say(BEATS[beat].say, { caption, timed: true });
      if (!playing) voice.pause();
    }
    const mood = FACES.findLast(([from]) => (reduced.matches ? BEATS[beat].still : time) >= from)[1];
    if (mood !== face) { face = mood; presenter.set(face); }
    const at = reduced.matches ? BEATS[beat].still : time;
    tracks.forEach((t) => { if (!playing || reduced.matches || Math.abs(t.currentTime / 1000 - at) > 0.1) t.currentTime = at * 1000; });
    q(".intro-time span").textContent = clock(time);
    root.querySelectorAll(".intro-track i").forEach((el, i) => {
      const part = (time - BEATS[i].from) / (end(i) - BEATS[i].from);
      el.style.transform = `scaleX(${Math.min(1, Math.max(0, part))})`;
    });
  }
  function run(on) {
    tracks.forEach((t) => (on && !reduced.matches ? t.play() : t.pause()));
  }
  function tick(now) {
    if (over) return;
    if (playing) {
      const waiting = !ready && time >= BEATS[2].from - 0.1; // slow network: hold before the real image
      if (!waiting) time = Math.min(LENGTH, time + Math.min(0.1, Math.max(0, now - last) / 1000) * PACE);
      draw();
      if (time >= LENGTH) { finish(); return; }
    }
    last = now;
    frame = requestAnimationFrame(tick);
  }
  function setPlaying(on) {
    if (over || on === playing) return;
    playing = on;
    run(on);
    if (!on) voice.pause();
    else if (voice.getState() === "paused") voice.play();
    syncPlay();
  }
  function toggle() { setPlaying(!playing); }
  /** The story ends on the lens. Skipping it goes straight to the map. */
  function finish(to = "#lens") {
    if (over) return;
    over = true;
    location.replace(to); // Back then returns to the first screen, not into the intro
  }

  q(".intro-skip").addEventListener("click", skip);
  q(".intro-track").addEventListener("click", (event) => {
    const button = event.target.closest("[data-beat]");
    if (!button) return;
    time = BEATS[button.dataset.beat].from;
    beat = -1;
    draw();
  });
  const onKey = (event) => {
    if (event.key === "Escape") skip();
    if (event.key === " " && !event.target.closest("button")) { event.preventDefault(); toggle(); }
  };
  const onHide = () => document.hidden && setPlaying(false);
  document.addEventListener("keydown", onKey);
  document.addEventListener("visibilitychange", onHide);

  draw();
  run(true);
  frame = requestAnimationFrame(tick);
  return () => {
    over = true;
    presenter.destroy();
    cancelAnimationFrame(frame);
    tracks.forEach((t) => t.cancel());
    window.removeEventListener("resize", aim);
    document.removeEventListener("keydown", onKey);
    document.removeEventListener("visibilitychange", onHide);
    syncPlay.remove();
    voice.stop();
  };
}

const end = (i) => (BEATS[i + 1] ? BEATS[i + 1].from : LENGTH);

// ---------- the score: what moves, and when ----------

function score(root) {
  const tracks = [];
  /** frames: [second, styles, easing to the next frame] */
  const move = (target, frames) => {
    const el = typeof target === "string" ? root.querySelector(target) : target;
    const full = [[0, frames[0][1]], ...frames, [LENGTH, frames.at(-1)[1]]];
    const a = el.animate(
      full.map(([t, styles, easing = "linear"]) => ({ offset: t / LENGTH, easing, ...styles })),
      { duration: LENGTH * 1000, fill: "both" },
    );
    a.playbackRate = PACE;
    a.pause();
    tracks.push(a);
  };
  const fade = (target, ...frames) => move(target, frames.map(([t, opacity]) => [t, { opacity }]));
  const shift = (x, y) => ({ transform: `translate(${x}%, ${y}%)` });

  // Beat 1: the optical satellite scans, then cloud rolls over the target.
  move(".is-optical", [[0, shift(26, -14), SETTLE], [1.5, shift(0, 0)], [6.7, shift(-3, 0), "ease-in"], [8, shift(-170, -30)]]);
  move(".is-beam", [[1.4, { transform: "rotate(7deg)" }, "ease-in-out"], [2.5, { transform: "rotate(-6deg)" }, "ease-in-out"], [3.5, { transform: "rotate(0deg)" }]]);
  fade(".beam-long", [1.2, 0], [1.6, 1], [4.1, 1], [4.6, 0]);
  fade(".beam-short", [4.1, 0], [4.6, 1], [6.4, 1], [6.8, 0]);
  move(".cloud-low", [[2.7, { transform: "translateX(-100%)" }, "cubic-bezier(0.3, 0.2, 0.4, 1)"], [6.2, { transform: "translateX(-14%)" }], [LENGTH, { transform: "translateX(-4%)" }]]);
  move(".cloud-high", [[3.1, { transform: "translateX(-100%) scale(1.25)" }, "cubic-bezier(0.3, 0.2, 0.4, 1)"], [6.5, { transform: "translateX(-12%) scale(1.25)" }], [LENGTH, { transform: "translateX(2%) scale(1.25)" }]]);
  move(".intro-card", [[1, { opacity: 0, transform: "translateY(10px)" }, SETTLE], [1.5, { opacity: 1, transform: "none" }], [6.7, { opacity: 1, transform: "none" }, "ease-in"], [7, { opacity: 0, transform: "none" }]]);
  root.querySelectorAll(".intro-front div").forEach((row, i) => fade(row, [1.6 + i * 0.45, 0], [1.9 + i * 0.45, 1]));
  move(".intro-flip", [[4.7, { transform: "rotateX(0deg)" }, SETTLE], [5.3, { transform: "rotateX(180deg)" }]]);

  // Beat 2: NISAR arrives, opens its dish and sends pulses. Cyan goes out, amber comes back.
  move(".is-nisar", [[7, shift(62, -26), SETTLE], [9, shift(0, 0)], [14, shift(-2, 0)]]);
  move(".nisar-boom", [[8.3, { transform: "rotate(62deg)" }, SETTLE], [9.2, { transform: "rotate(0deg)" }]]);
  move(".nisar-dish", [[8.8, { transform: "scaleX(0.07)" }, SETTLE], [9.8, { transform: "scaleX(1)" }]]);
  const flight = 0.95; // seconds from the dish to the ground
  root.querySelectorAll(".wave-out").forEach((wave, i) => {
    const t = 9.8 + i * 0.4;
    move(wave, [[t, { transform: "scale(0.05)", opacity: 0 }], [t + 0.08, { transform: "scale(0.13)", opacity: 1 }], [t + flight, { transform: "scale(1)", opacity: 0.9 }], [t + flight + 0.05, { transform: "scale(1)", opacity: 0 }]]);
  });
  root.querySelectorAll(".wave-back").forEach((wave, i) => {
    const t = 9.8 + flight + i * 0.4;
    move(wave, [[t, { transform: "scale(0.05)", opacity: 0 }], [t + 0.08, { transform: "scale(0.13)", opacity: 0.9 }], [t + flight - 0.1, { transform: "scale(0.9)", opacity: 0.35 }], [t + flight, { transform: "scale(1)", opacity: 0 }]]);
  });
  move(".target-ping", [[10.7, { transform: "scale(0.2)", opacity: 0 }], [10.75, { transform: "scale(0.2)", opacity: 1 }, SETTLE], [11.7, { transform: "scale(1)", opacity: 0 }], [11.8, { transform: "scale(0.2)", opacity: 0 }], [11.85, { transform: "scale(0.2)", opacity: 1 }, SETTLE], [12.9, { transform: "scale(1)", opacity: 0 }]]);
  fade(".target-name", [0.6, 0], [1.1, 1], [4, 1], [4.5, 0]);

  // Beat 3: the first pass opens where the wave landed, then the change map sweeps across it.
  const from = "circle(0px at var(--tx) var(--ty))";
  const all = "circle(150vmax at var(--tx) var(--ty))";
  move(".intro-real", [[12.8, { clipPath: from }, "cubic-bezier(0.5, 0, 0.3, 1)"], [14, { clipPath: all }]]);
  fade(".intro-world", [13.9, 1], [14, 0]);
  const sweep = "cubic-bezier(0.45, 0.05, 0.35, 1)";
  // The swath slides in while the ground inside it holds still, so its edge stays on the line.
  move(".intro-change", [[14.2, { transform: "translateX(-100%)" }, sweep], [15.7, { transform: "translateX(0)" }]]);
  move(".intro-ground", [[14.2, { transform: "translateX(100%)" }, sweep], [15.7, { transform: "translateX(0)" }]]);
  move(".intro-sweep", [[14.2, { transform: "translateX(0)" }, sweep], [15.7, { transform: "translateX(100vw)" }]]);
  fade(".intro-sweep", [14.1, 0], [14.2, 1], [15.6, 1], [15.7, 0]);
  move(".intro-reading", [[15.7, { opacity: 0, transform: "scale(0.8)" }, SPRING], [16.05, { opacity: 1, transform: "scale(1)" }], [19.2, { opacity: 1, transform: "scale(1)" }], [19.4, { opacity: 0, transform: "scale(1)" }]]);
  // It ends on the lens: the map closes down to the circle the next screen starts with.
  move(".intro-change picture", [[19.2, { clipPath: "circle(150vmax at var(--x) var(--y))" }, "cubic-bezier(0.2, 0.7, 0.2, 1)"], [19.95, { clipPath: "circle(var(--lens-size) at var(--x) var(--y))" }]]);

  // The words change with the beat.
  const [here, below] = [{ opacity: 1, transform: "none" }, { opacity: 0, transform: "translateY(10px)" }];
  const gone = { opacity: 0, transform: "none" };
  move(".intro-copy", [[0, below, SETTLE], [0.5, here], [6.8, here], [6.98, gone], [7, below, SETTLE], [7.4, here], [12.8, here], [12.98, gone], [13, below, SETTLE], [13.4, here], [19.3, here], [19.6, gone]]);
  return tracks;
}

// ---------- drawing ----------

const layer = (name, content) => `<svg class="intro-layer is-${name}" viewBox="0 0 1000 1000">${content}</svg>`;

function globeSvg() {
  const { land, grid } = globePaths(GLOBE);
  const disc = `cx="${GLOBE.x}" cy="${GLOBE.y}" r="${GLOBE.r}"`;
  return `
    <circle class="globe-sea" ${disc}/>
    <path class="globe-grid" d="${grid}"/><path class="globe-land" d="${land}"/>
    <circle class="globe-rim" ${disc}/>`;
}

const targetSvg = ([x, y]) => `
  <g transform="translate(${x} ${y})">
    <circle class="target-ping" r="120"/>
    <circle class="target-back" r="33"/>
    <path class="target-mark" d="M-24 -12V-24H-12M12 -24H24V-12M24 12V24H12M-12 24H-24V12"/><circle class="target-dot" r="4.5"/>
    <text class="target-name" x="38" y="8">Chókwè, Mozambique</text>
  </g>`;

/** A plain camera satellite: body, barrel, two panels. */
const opticalSvg = () => `
  <g transform="translate(600 170)">
    <path class="sat-line" d="M-34 0H-22M22 0H34"/>
    ${panel(-104, -17, 70, 34, 4)}${panel(34, -17, 70, 34, 4)}
    <path class="sat-body" d="M-22 -26H22V14H-22Z"/><path class="sat-side" d="M8 -26H22V14H8Z"/>
    <path class="sat-body" d="M-13 14H13L16 42H-16Z"/><path class="sat-lens" d="M-16 42H16"/>
  </g>`;

/** NISAR: body, two solar wings, and the long boom that holds the mesh reflector. */
function nisarSvg() {
  const ribs = Array.from({ length: 7 }, (_, i) => -75 + i * 25)
    .map((x) => `M${x} ${(-20 * Math.sqrt(1 - (x / 100) ** 2)).toFixed(1)}Q${x * 0.9} 20 0 34`).join("");
  return `
    <g transform="translate(752 150)">
      <path class="sat-line" d="M30 -16L58 -30M-24 26L-44 40"/>
      <g transform="rotate(-27)">${panel(62, -22, 128, 40, 6)}</g>
      <g class="nisar-boom">
        <path class="sat-line" d="M-18 8L-74 62L-130 106M-18 18L-70 72L-130 106M-46 35L-48 48M-74 62L-70 72M-100 83L-98 88"/>
        <g transform="translate(-130 106) rotate(24)"><g class="nisar-dish">
          <path class="dish-bowl" d="M-100 0C-70 44 70 44 100 0Z"/>
          <ellipse class="dish-mesh" rx="100" ry="20"/>
          <path class="dish-ribs" d="${ribs}M-86 14Q0 34 86 14M-62 26Q0 40 62 26"/>
          <ellipse class="dish-rim" rx="100" ry="20"/>
        </g></g>
      </g>
      <path class="sat-body" d="M-28 -30L18 -38L36 -26V22L-10 32L-28 20Z"/><path class="sat-side" d="M-10 -20L36 -26V22L-10 32Z"/>
      <path class="sat-line" d="M-28 -30L-10 -20V32M-10 -20L36 -26"/>
    </g>`;
}

const panel = (x, y, w, h, cells) => `
  <path class="sat-panel" d="M${x} ${y}h${w}v${h}h${-w}Z"/>
  <path class="sat-cells" d="${Array.from({ length: cells - 1 }, (_, i) => `M${x + (w / cells) * (i + 1)} ${y}v${h}`).join("")}M${x} ${y + h / 2}h${w}"/>`;

/** Rings that keep a constant speed, as a radar pulse does. */
function wavesSvg(ground) {
  const reach = Math.hypot(ground[0] - DISH[0], ground[1] - DISH[1]);
  const angle = Math.atan2(ground[1] - DISH[1], ground[0] - DISH[0]);
  const arc = ([x, y], towards, name) => {
    const at = (offset) => `${(x + reach * Math.cos(towards + offset)).toFixed(1)} ${(y + reach * Math.sin(towards + offset)).toFixed(1)}`;
    return `<path class="${name}" style="transform-origin:${x}px ${y}px" d="M${at(-0.36)}A${reach} ${reach} 0 0 1 ${at(0.36)}"/>`;
  };
  return arc(DISH, angle, "wave-out").repeat(7) + arc(ground, angle + Math.PI, "wave-back").repeat(5);
}

/** A cloud deck from layered noise, with a ragged leading edge on the right, or solid when `full`. */
export function drawClouds(canvas, seed, { full = false } = {}) {
  const size = 420;
  canvas.width = canvas.height = size;
  const g = canvas.getContext("2d");
  const image = g.createImageData(size, size);
  const hash = (x, y) => {
    const n = Math.sin(x * 127.1 + y * 311.7 + seed * 74.7) * 43758.5453;
    return n - Math.floor(n);
  };
  const smooth = (t) => t * t * (3 - 2 * t);
  const noise = (x, y) => {
    const [ix, iy] = [Math.floor(x), Math.floor(y)];
    const [fx, fy] = [smooth(x - ix), smooth(y - iy)];
    const top = hash(ix, iy) * (1 - fx) + hash(ix + 1, iy) * fx;
    const low = hash(ix, iy + 1) * (1 - fx) + hash(ix + 1, iy + 1) * fx;
    return top * (1 - fy) + low * fy;
  };
  const layers = (x, y) => noise(x, y) * 0.5 + noise(x * 2.1, y * 2.1) * 0.26 + noise(x * 4.3, y * 4.3) * 0.14 + noise(x * 8.9, y * 8.9) * 0.1;
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const [u, v] = [(x / size) * 6, (y / size) * 5.5];
      const n = layers(u + layers(u + 9, v) * 1.6, v);
      const cover = Math.min(1, Math.max(0, (0.97 - x / size) / 0.3));
      const alpha = full ? 1 : smooth(Math.min(1, Math.max(0, (n - 0.72 + cover * 0.66) / 0.26)));
      const light = 84 + 118 * Math.min(1, Math.max(0, (n - 0.28) / 0.42));
      const i = (y * size + x) * 4;
      image.data[i] = light * 0.93;
      image.data[i + 1] = light * 0.96;
      image.data[i + 2] = light;
      image.data[i + 3] = alpha * 255;
    }
  }
  g.putImageData(image, 0, 0);
}

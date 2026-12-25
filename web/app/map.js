// Mission map: a 3D globe and a flat map with the same targets.
import * as game from "./game.js";
import { asset, coordinates, loadCase } from "./data.js";
import { escapeHtml } from "./format.js";
import { LAND } from "./land.js";
import { PLACES } from "./places.js";
import { createSar } from "./sar.js";
import { sfx } from "./sound.js";

const VIEWER = "https://cdn.jsdelivr.net/npm/@google/model-viewer@4.4.0/dist/model-viewer.min.js";
const reduced = matchMedia("(prefers-reduced-motion: reduce)");
const rad = (deg) => (deg * Math.PI) / 180;
/** Point on the globe model for a latitude and longitude. */
const onGlobe = ({ lat, lng }) => [
  -Math.cos(rad(lat)) * Math.sin(rad(lng)), Math.sin(rad(lat)), -Math.cos(rad(lat)) * Math.cos(rad(lng)),
];

const placeClass = ({ near, sea }) => `place num${near ? " is-near" : ""}${sea ? " is-sea" : ""}`;
const FLIGHT = 850; // ms

/** Land outlines for the chart. A shape that crosses 180 degrees is drawn whole on both sides, not joined across the map. */
function flatLand() {
  return LAND.split("M").filter(Boolean).map((shape) => {
    const points = shape.replace("Z", "").split("L").map((p) => p.split(",").map(Number));
    let turn = 0;
    const whole = points.map(([x, y], i) => {
      const step = i ? x - points[i - 1][0] : 0;
      if (Math.abs(step) > 180) turn -= Math.sign(step) * 360;
      return [x + turn, y];
    });
    if (whole.every(([x], i) => x === points[i][0]) || Math.abs(whole.at(-1)[0] - whole[0][0]) > 180) return `M${shape}`;
    return [-360, 0, 360].map((by) => `M${whole.map(([x, y]) => `${x + by},${y}`).join("L")}Z`).join("");
  }).join("");
}

export async function mountMap(host, { cases, bonus, getMapMode }) {
  const status = (c) => {
    const { stage } = game.record(c.id);
    const solved = game.solved(c.id);
    const xp = game.caseXp(c.id);
    if (solved) return `<span class="status is-solved"><i class="fa-solid fa-check" aria-hidden="true"></i> Solved</span> <span class="num">${xp} / ${game.CASE_MAX} XP</span>`;
    return `<span class="status">${xp || stage ? "In progress" : "Unsolved"}</span> <span class="num">${xp ? `${xp} / ${game.CASE_MAX}` : `Up to ${game.CASE_MAX}`} XP</span>`;
  };
  const pin = (c, attributes, detail = "") => `
    <button type="button" class="pin${game.solved(c.id) ? " is-solved" : ""}" data-case="${c.id}" data-sound="case-select" ${attributes}
      aria-label="${escapeHtml(c.title)}, ${game.solved(c.id) ? "solved" : "unsolved"}">
      <span class="pin-label">${escapeHtml(c.title.split(",").pop().trim())}${detail}</span></button>`;

  function bonusRow() {
    const solved = game.solved(bonus.id);
    const open = game.solved(bonus.needs) || solved;
    const xp = game.caseXp(bonus.id);
    return `
      <li class="target is-bonus${solved ? " is-solved" : ""}">
        <i class="fa-solid ${open ? "fa-circle-question" : "fa-lock"}" aria-hidden="true"></i>
        <div>
          <a href="#bonus" data-sound="none">${escapeHtml(bonus.title)}</a>
          <p class="target-status">${solved
            ? `<span class="status is-solved">Solved</span> <span class="num">${xp} / ${game.BONUS_MAX} XP</span>`
            : `<span class="status">Bonus</span> ${open ? `<span class="num">Up to ${game.BONUS_MAX} XP</span>` : "Opens after the Kamchatka case"}`}</p>
        </div>
      </li>`;
  }

  host.innerHTML = `
    <section class="map">
      <div class="map-stage">
        <div class="globe">
          <p class="globe-status" role="status">Loading the globe…</p>
          <model-viewer alt="Globe with the case locations" camera-controls disable-zoom min-camera-orbit="auto auto 1.4m" touch-action="pan-y" interaction-prompt="none"
            camera-orbit="-107.5deg 61deg auto" interpolation-decay="160" auto-rotate-delay="1200" rotation-per-second="4deg">
            <div slot="progress-bar"></div>
            ${cases.map((c) => {
              const p = onGlobe(c).map((n) => `${n.toFixed(4)}m`).join(" ");
              return pin(c, `slot="hotspot-${c.id}" data-position="${p}" data-normal="${p}" data-visibility-attribute="visible"`, `<small class="num">${coordinates(c)}</small>`);
            }).join("")}
            ${PLACES.map((place, i) => {
              const p = onGlobe(place).map((n) => `${n.toFixed(4)}m`).join(" ");
              return `<span slot="hotspot-place-${i}" class="${placeClass(place)}" data-position="${p}" data-normal="${p}" data-visibility-attribute="visible" aria-hidden="true">${place.name}</span>`;
            }).join("")}
          </model-viewer>
        </div>
        <div class="flat">
          <svg aria-hidden="true">
            <defs><pattern id="dots" width="2.4" height="2.4" patternUnits="userSpaceOnUse"><circle cx="1.2" cy="1.2" r="0.62"/></pattern></defs>
            <path class="flat-grid is-fine" d="${gridPath(10)}"/><path class="flat-grid" d="${gridPath(30)}"/>
            <path class="flat-land" d="${flatLand()}"/>
          </svg>
          <div class="flat-ticks num" aria-hidden="true"></div>
          <div class="flat-places" aria-hidden="true">${PLACES.map((p) => `<span class="${placeClass(p)}">${p.name}</span>`).join("")}</div>
          ${cases.map((c) => pin(c, "", `<small class="num">${coordinates(c)}</small><small>${game.solved(c.id) ? "Solved" : "Unsolved"}, <span class="num">${game.caseXp(c.id)} / ${game.CASE_MAX} XP</span></small>`)).join("")}
        </div>
      </div>
      <div class="targets">
        <h1>Choose a target</h1>
        <ul>${cases.map((c) => `
          <li class="target${game.solved(c.id) ? " is-solved" : ""}" data-case="${c.id}">
            <img src="${asset(c, "before_HH.png")}" alt="" loading="lazy">
            <div>
              <a href="#case/${c.id}" data-sound="none">${escapeHtml(c.title)}</a>
              <p class="num">${coordinates(c)}</p>
              <p class="target-status">${status(c)}</p>
            </div>
          </li>`).join("")}
          ${bonusRow()}</ul>
        <div class="map-sar"></div>
      </div>
    </section>`;

  const root = host.querySelector(".map");
  const globe = root.querySelector("model-viewer");
  const globeBox = root.querySelector(".globe");
  const flat = root.querySelector(".flat");
  const allSolved = game.solvedCount() === cases.length;
  const sar = createSar(root.querySelector(".map-sar"));
  sar.say(allSolved
    ? ["Every case solved. Good work, detective."]
    : ["Two places changed between radar passes.", "Pick a target and find out why."], allSolved ? "celebrating" : "idle");
  cases.forEach((c) => loadCase(c).catch(() => {})); // ready before the visitor clicks

  // ---------- globe ----------

  const failed = () => { root.querySelector(".globe-status").textContent = "The globe couldn't load. Use the 2D map or the list."; };
  globe.addEventListener("load", () => { globeBox.dataset.ready = "true"; }, { once: true });
  globe.addEventListener("error", failed);
  // A smaller texture on small screens. Graded by scripts/grade_globe.py.
  globe.setAttribute("src", `models/earth-slate-${matchMedia("(max-width: 860px)").matches ? 2048 : 4096}.glb`);
  if (!customElements.get("model-viewer") && !document.querySelector(`script[src="${VIEWER}"]`)) {
    const script = document.createElement("script");
    script.type = "module";
    script.src = VIEWER;
    script.onerror = failed;
    document.head.append(script);
  }

  // Slow rotation, stopped while the visitor uses the globe or the list.
  const areas = [globe, root.querySelector(".targets ul")];
  let selected = null;
  function rotate() {
    const busy = selected || areas.some((el) => el.matches(":hover, :focus-within, :focus-visible"));
    globe.toggleAttribute("auto-rotate", !busy && !reduced.matches && getMapMode() === "globe");
  }
  areas.forEach((el) => ["pointerenter", "pointerleave", "pointerup", "focusin", "focusout"]
    .forEach((type) => el.addEventListener(type, () => setTimeout(rotate))));

  /** Turn the globe to a target. `near` also flies the camera down to it. */
  function face(id, near = false) {
    globeBox.classList.toggle("is-near", near);
    if (!globe.loaded) return;
    const [x, y, z] = onGlobe(cases.find((c) => c.id === id));
    const now = globe.getCameraOrbit().theta;
    const target = Math.atan2(x, z) + globe.turntableRotation;
    const turn = Math.atan2(Math.sin(target - now), Math.cos(target - now)); // shortest way round
    globe.cameraOrbit = `${now + turn}rad ${near ? Math.acos(y) : Math.min(1.75, Math.max(0.85, Math.acos(y)))}rad ${near ? "2.3m" : "auto"}`;
    if (reduced.matches) globe.jumpCameraToGoal();
  }

  /** Hide any place name that would touch a target, the list, the edge or another name. */
  function declutter(box, near) {
    const edge = box.getBoundingClientRect();
    if (!edge.width) return;
    const shown = (el) => box === flat || "visible" in el.dataset;
    const taken = [root.querySelector(".targets").getBoundingClientRect()];
    box.querySelectorAll(".pin").forEach((el) => {
      if (shown(el)) taken.push(el.getBoundingClientRect(), el.firstElementChild.getBoundingClientRect());
    });
    const names = [...box.querySelectorAll(".place")].filter((el) => {
      const ok = shown(el) && (near || !el.classList.contains("is-near"));
      if (!ok) el.classList.remove("is-on");
      return ok;
    });
    if (near) names.sort((a, b) => b.classList.contains("is-near") - a.classList.contains("is-near"));
    names.map((el) => [el, el.getBoundingClientRect()]).forEach(([el, r]) => {
      const free = r.left > edge.left + 4 && r.right < edge.right - 4 && r.top > edge.top + 4 && r.bottom < edge.bottom - 4
        && !taken.some((t) => r.left < t.right + 6 && r.right > t.left - 6 && r.top < t.bottom + 4 && r.bottom > t.top - 4);
      el.classList.toggle("is-on", free);
      if (free) taken.push(r);
    });
  }
  // The globe turns under its labels, so check them a few times a second.
  const tidy = setInterval(() => {
    if (getMapMode() !== "globe" || !globe.loaded) return;
    const { left, width } = globeBox.getBoundingClientRect();
    globe.querySelectorAll(".pin").forEach((el) => el.classList.toggle("is-right", el.getBoundingClientRect().left - left > width * 0.62));
    declutter(globeBox, globeBox.classList.contains("is-near"));
  }, 200);

  // ---------- flat map ----------

  let home = null; // the view that shows every target: { left, top, w } in degrees
  let view = null;
  let near = null; // target the chart has flown to
  let flight = 0;
  let size = { width: 0, height: 0, covered: 0 };

  // Fill the box with the map, keeping every target in view.
  function layoutFlat() {
    const { width, height, bottom } = flat.getBoundingClientRect();
    if (!width) return;
    const panel = root.querySelector(".targets").getBoundingClientRect();
    const covered = panel.top < bottom ? panel.right : 0; // the list sits over the left side on wide screens
    size = { width, height, covered };
    const free = width - covered;
    const lngs = cases.map((c) => c.lng);
    const [west, east] = [Math.min(...lngs), Math.max(...lngs)];
    // Wide enough to fill the height, and to fit all targets beside the list.
    const w = Math.min(360, Math.max((142 * width) / height, ((east - west) / 0.68) * (width / free)));
    const left = Math.min(180 - w, Math.max(-180, (west + east) / 2 - (w * (covered + free / 2)) / width));
    home = { left, top: 11 + (w * height) / width / 2, w };
    cancelAnimationFrame(flight);
    drawFlat(near ? close(near) : home);
  }

  /** The view with one target in the middle of the free space. */
  function close(id) {
    const c = cases.find((item) => item.id === id);
    const { width, height, covered } = size;
    const w = home.w * 0.36;
    return { left: c.lng - (w * (covered + (width - covered) / 2)) / width, top: c.lat + (w * height) / width / 2, w };
  }

  function drawFlat(next) {
    view = next;
    const { width, height, covered } = size;
    const { left, top, w } = view;
    const h = (w * height) / width;
    const put = (el, { lat, lng }) => {
      const x = ((lng - left) / w) * 100;
      el.style.left = `${x}%`;
      el.style.top = `${((top - lat) / h) * 100}%`;
      return x;
    };
    flat.querySelector("svg").setAttribute("viewBox", `${left + 180} ${90 - top} ${w} ${h}`);
    flat.classList.toggle("is-near", w < home.w * 0.6);
    flat.querySelector("#dots").setAttribute("patternTransform", `scale(${w < home.w * 0.6 ? 0.4 : 1})`); // same dot size up close
    // Longitudes of the grid lines in view.
    const step = w < home.w * 0.6 ? 10 : 30;
    flat.querySelector(".flat-ticks").innerHTML = Array.from({ length: 360 / step + 1 }, (_, i) => i * step - 180)
      .map((lng) => [lng, ((lng - left) / w) * 100])
      .filter(([, x]) => (x * width) / 100 > covered + 30 && x < 97)
      .map(([lng, x]) => `<span style="left:${x}%">${Math.abs(lng)}°${lng % 180 ? (lng < 0 ? " W" : " E") : ""}</span>`).join("");
    flat.querySelectorAll(".place").forEach((el, i) => put(el, PLACES[i]));
    flat.querySelectorAll(".pin").forEach((el) => {
      el.classList.toggle("is-right", put(el, cases.find((item) => item.id === el.dataset.case)) > 70);
    });
    declutter(flat, flat.classList.contains("is-near"));
  }

  /** Fly the chart to a target, or back out with null. */
  function flyFlat(id) {
    near = id;
    cancelAnimationFrame(flight);
    if (!home) return;
    const from = view;
    const to = id ? close(id) : home;
    if (reduced.matches) { drawFlat(to); return; }
    const started = performance.now();
    const step = (now) => {
      const t = Math.min(1, (now - started) / FLIGHT);
      const e = t < 0.5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2;
      const w = from.w * (to.w / from.w) ** e; // zoom at an even rate
      const k = from.w === to.w ? e : (w - from.w) / (to.w - from.w); // keep the target on a straight path
      drawFlat({ left: from.left + (to.left - from.left) * k, top: from.top + (to.top - from.top) * k, w });
      if (t < 1) flight = requestAnimationFrame(step);
    };
    flight = requestAnimationFrame(step);
  }
  const observer = new ResizeObserver(layoutFlat);
  observer.observe(flat);

  // ---------- selection ----------

  function highlight(id) {
    root.querySelectorAll("[data-case]").forEach((el) => el.classList.toggle("is-active", el.dataset.case === id));
    if (id) face(id);
  }
  function flyTo(id) {
    if (id) face(id, true);
    else { globeBox.classList.remove("is-near"); globe.cameraOrbit = `${globe.getCameraOrbit().theta}rad 61deg auto`; }
    flyFlat(id);
  }

  // Opening a case flies there first. A second press skips the flight.
  let leaving = 0;
  root.querySelector(".targets ul").addEventListener("click", (event) => {
    const link = event.target.closest(".target[data-case] a");
    if (!link || event.ctrlKey || event.metaKey || event.shiftKey || reduced.matches || leaving) return;
    if (root.querySelector(".map-stage").getBoundingClientRect().bottom < 140) return; // scrolled out of sight
    event.preventDefault();
    selected = link.closest(".target").dataset.case;
    highlight(selected);
    flyTo(selected);
    rotate();
    sfx("enter");
    leaving = setTimeout(() => { location.href = link.href; }, FLIGHT);
  });
  root.querySelectorAll(".pin").forEach((el) => el.addEventListener("click", () => {
    selected = el.dataset.case;
    highlight(selected);
    flyTo(selected);
    rotate();
    const card = root.querySelector(`.target[data-case="${selected}"]`);
    card.scrollIntoView({ block: "nearest" });
    card.querySelector("a").focus({ preventScroll: true });
  }));
  root.querySelectorAll(".target[data-case]").forEach((el) => {
    el.addEventListener("pointerenter", () => { if (!selected) highlight(el.dataset.case); });
    el.addEventListener("focusin", () => { if (selected !== el.dataset.case) highlight(el.dataset.case); });
    el.addEventListener("pointerleave", () => { if (!selected) highlight(null); });
  });
  // Press empty ground to fly back out.
  [globe, flat].forEach((el) => el.addEventListener("pointerdown", (event) => {
    if (event.target.closest(".pin") || !selected || leaving) return;
    selected = null;
    highlight(null);
    flyTo(null);
  }));

  function setMode() {
    root.dataset.mode = getMapMode();
    layoutFlat();
    rotate();
  }
  document.addEventListener("sarlock:map-mode", setMode);
  setMode();

  return () => {
    clearTimeout(leaving);
    clearInterval(tidy);
    cancelAnimationFrame(flight);
    document.removeEventListener("sarlock:map-mode", setMode);
    observer.disconnect();
    sar.destroy();
  };
}

/** Lines every `step` degrees. */
function gridPath(step) {
  let d = "";
  for (let x = 0; x <= 360; x += step) d += `M${x},0V180`;
  for (let y = 0; y <= 180; y += step) d += `M0,${y}H360`;
  return d;
}

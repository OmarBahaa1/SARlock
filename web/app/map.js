// Mission map: a 3D globe and a flat map with the same targets.
import * as game from "./game.js";
import { asset, coordinates, loadCase } from "./data.js";
import { escapeHtml } from "./format.js";
import { LAND } from "./land.js";
import { createSar } from "./sar.js";

const VIEWER = "https://cdn.jsdelivr.net/npm/@google/model-viewer@4.4.0/dist/model-viewer.min.js";
const reduced = matchMedia("(prefers-reduced-motion: reduce)");
const rad = (deg) => (deg * Math.PI) / 180;
/** Point on the globe model for a latitude and longitude. */
const onGlobe = ({ lat, lng }) => [
  -Math.cos(rad(lat)) * Math.sin(rad(lng)), Math.sin(rad(lat)), -Math.cos(rad(lat)) * Math.cos(rad(lng)),
];

export async function mountMap(host, { cases, bonus, getMapMode }) {
  const status = (c) => {
    const { solved, stage } = game.record(c.id);
    const xp = game.caseXp(c.id);
    if (solved) return `<span class="status is-solved"><i class="fa-solid fa-check" aria-hidden="true"></i> Solved</span> <span class="num">${xp} / ${game.CASE_MAX} XP</span>`;
    return `<span class="status">${xp || stage ? "In progress" : "Unsolved"}</span> <span class="num">${xp ? `${xp} / ${game.CASE_MAX}` : `Up to ${game.CASE_MAX}`} XP</span>`;
  };
  const pin = (c, attributes, detail = "") => `
    <button type="button" class="pin${game.record(c.id).solved ? " is-solved" : ""}" data-case="${c.id}" data-sound="case-select" ${attributes}
      aria-label="${escapeHtml(c.title)}, ${game.record(c.id).solved ? "solved" : "unsolved"}">
      <span class="pin-label">${escapeHtml(c.title.split(",").pop().trim())}${detail}</span></button>`;

  function bonusRow() {
    const { solved } = game.record(bonus.id);
    const open = game.record(bonus.needs).solved || solved;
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
          <model-viewer alt="Globe with the case locations" camera-controls disable-zoom touch-action="pan-y" interaction-prompt="none"
            camera-orbit="-107.5deg 61deg auto" interpolation-decay="160" auto-rotate-delay="1200" rotation-per-second="4deg">
            <div slot="progress-bar"></div>
            ${cases.map((c) => {
              const p = onGlobe(c).map((n) => `${n.toFixed(4)}m`).join(" ");
              return pin(c, `slot="hotspot-${c.id}" data-position="${p}" data-normal="${p}" data-visibility-attribute="visible"`);
            }).join("")}
          </model-viewer>
        </div>
        <div class="flat">
          <svg aria-hidden="true">
            <defs><pattern id="dots" width="2.4" height="2.4" patternUnits="userSpaceOnUse"><circle cx="1.2" cy="1.2" r="0.62"/></pattern></defs>
            <path class="flat-grid" d="${gridPath()}"/>
            <path class="flat-land" d="${LAND}"/>
          </svg>
          <div class="flat-ticks num" aria-hidden="true"></div>
          ${cases.map((c) => pin(c, "", `<small class="num">${coordinates(c)}</small><small>${game.record(c.id).solved ? "Solved" : "Unsolved"}, <span class="num">${game.caseXp(c.id)} / ${game.CASE_MAX} XP</span></small>`)).join("")}
        </div>
      </div>
      <div class="targets">
        <h1>Choose a target</h1>
        <ul>${cases.map((c) => `
          <li class="target${game.record(c.id).solved ? " is-solved" : ""}" data-case="${c.id}">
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
    : ["Two places changed between radar passes.", "Pick a target and find out why."], allSolved ? "celebrating" : "curious");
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

  function face(id) {
    if (!globe.loaded) return;
    const [x, y, z] = onGlobe(cases.find((c) => c.id === id));
    const now = globe.getCameraOrbit().theta;
    const target = Math.atan2(x, z) + globe.turntableRotation;
    const turn = Math.atan2(Math.sin(target - now), Math.cos(target - now)); // shortest way round
    globe.cameraOrbit = `${now + turn}rad ${Math.min(1.75, Math.max(0.85, Math.acos(y)))}rad auto`;
    if (reduced.matches) globe.jumpCameraToGoal();
  }

  // ---------- flat map ----------

  // Fill the box with the map, keeping every target in view.
  function layoutFlat() {
    const { width, height, bottom } = flat.getBoundingClientRect();
    if (!width) return;
    const panel = root.querySelector(".targets").getBoundingClientRect();
    const covered = panel.top < bottom ? panel.right : 0; // the list sits over the left side on wide screens
    const free = width - covered;
    const lngs = cases.map((c) => c.lng);
    const [west, east] = [Math.min(...lngs), Math.max(...lngs)];
    // Wide enough to fill the height, and to fit all targets beside the list.
    const w = Math.min(360, Math.max((142 * width) / height, ((east - west) / 0.68) * (width / free)));
    const h = (w * height) / width;
    const left = Math.min(180 - w, Math.max(-180, (west + east) / 2 - (w * (covered + free / 2)) / width));
    const top = 11 + h / 2;
    flat.querySelector("svg").setAttribute("viewBox", `${left + 180} ${90 - top} ${w} ${h}`);
    // Longitudes of the grid lines in view.
    flat.querySelector(".flat-ticks").innerHTML = Array.from({ length: 13 }, (_, i) => i * 30 - 180)
      .map((lng) => [lng, ((lng - left) / w) * 100])
      .filter(([, x]) => (x * width) / 100 > covered + 30 && x < 97)
      .map(([lng, x]) => `<span style="left:${x}%">${Math.abs(lng)}°${lng % 180 ? (lng < 0 ? " W" : " E") : ""}</span>`).join("");
    flat.querySelectorAll(".pin").forEach((el) => {
      const c = cases.find((item) => item.id === el.dataset.case);
      const x = ((c.lng - left) / w) * 100;
      el.style.left = `${x}%`;
      el.style.top = `${((top - c.lat) / h) * 100}%`;
      el.classList.toggle("is-right", x > 70);
    });
  }
  const observer = new ResizeObserver(layoutFlat);
  observer.observe(flat);

  // ---------- selection ----------

  function highlight(id) {
    root.querySelectorAll("[data-case]").forEach((el) => el.classList.toggle("is-active", el.dataset.case === id));
    if (id) face(id);
  }
  root.querySelectorAll(".pin").forEach((el) => el.addEventListener("click", () => {
    selected = el.dataset.case;
    highlight(selected);
    rotate();
    const card = root.querySelector(`.target[data-case="${selected}"]`);
    card.scrollIntoView({ block: "nearest" });
    card.querySelector("a").focus({ preventScroll: true });
  }));
  root.querySelectorAll(".target[data-case]").forEach((el) => {
    el.addEventListener("pointerenter", () => { selected = null; highlight(el.dataset.case); });
    el.addEventListener("focusin", () => highlight(el.dataset.case));
    el.addEventListener("pointerleave", () => { selected = null; highlight(null); });
  });
  globe.addEventListener("pointerdown", (event) => {
    if (!event.target.closest(".pin")) { selected = null; highlight(null); }
  });

  function setMode() {
    root.dataset.mode = getMapMode();
    layoutFlat();
    rotate();
  }
  document.addEventListener("sarlock:map-mode", setMode);
  setMode();

  return () => {
    document.removeEventListener("sarlock:map-mode", setMode);
    observer.disconnect();
    sar.destroy();
  };
}

/** Lines every 30 degrees. */
function gridPath() {
  let d = "";
  for (let x = 0; x <= 360; x += 30) d += `M${x},0V180`;
  for (let y = 0; y <= 180; y += 30) d += `M0,${y}H360`;
  return d;
}

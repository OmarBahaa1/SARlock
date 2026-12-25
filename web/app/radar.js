// The radar board: one square image that every stage of a case plays on.
// It can compare two dates, show the change map, hold clue points, and take
// the visitor's marker and score it against the measured change zone.
import { asset } from "./data.js";
import { escapeHtml, formatData } from "./format.js";
import { sfx } from "./sound.js";

const clamp = (n, lo = 0, hi = 100) => Math.min(hi, Math.max(lo, n));
const COMPASS = ["east", "southeast", "south", "southwest", "west", "northwest", "north", "northeast"];
// Accuracy falls from 100% at the edge of the zone to 0% at this share of the scene width.
const MISS_LIMIT = 0.2;

export function createRadar(host, { entry, data, brief, stage }, { onCompared, onChannels }) {
  const discovery = stage("discovery");
  const { before, after } = discovery.slider_comparison;
  const change = discovery.change_map;
  const zone = discovery.change_zone;
  const scaleKm = zone.scene_km >= 25 ? 5 : 3;
  const key = brief.discovery.legend;

  host.innerHTML = `
    <div class="radar-bar">
      <div class="seg" data-seg="layer" role="group" aria-label="View"></div>
      <div class="seg num" data-seg="channel" role="group" aria-label="Radar channel">
        ${data.channels.map((c) => `<button type="button" data-channel="${escapeHtml(c)}">${escapeHtml(c)}</button>`).join("")}
      </div>
    </div>
    <div class="radar-view">
      <img data-img="before" alt="" draggable="false">
      <img data-img="after" alt="" draggable="false">
      <img data-img="change" alt="" draggable="false">
      <img data-img="zone" src="${asset(entry, zone.image)}" alt="" draggable="false">
      <div class="radar-handle" aria-hidden="true"><i class="fa-solid fa-left-right"></i></div>
      <span class="radar-tag is-before">${formatData(before.date)}</span>
      <span class="radar-tag is-after">${formatData(after.date)}</span>
      <svg class="radar-line" viewBox="0 0 100 100" aria-hidden="true"><line></line></svg>
      <div class="radar-points"></div>
      <div class="radar-ping" aria-hidden="true"></div>
      <div class="radar-marker" hidden aria-hidden="true"></div>
      <div class="radar-scale num" style="width:${(scaleKm / zone.scene_km) * 100}%">${scaleKm} km</div>
    </div>
    <p class="radar-legend"></p>`;

  const view = host.querySelector(".radar-view");
  const images = Object.fromEntries([...view.querySelectorAll("[data-img]")].map((img) => [img.dataset.img, img]));
  const layerSeg = host.querySelector('[data-seg="layer"]');
  const marker = view.querySelector(".radar-marker");
  const line = view.querySelector("line");
  const pointLayer = view.querySelector(".radar-points");
  const legend = host.querySelector(".radar-legend");

  let channel = discovery.default_channel;
  let layer = "compare";
  let position = 50;
  let range = [50, 50];
  let mark = null; // { x, y } in percent while marking
  let onMark = null;
  let frame = 0;
  const seen = new Set();

  // ---------- layers and channels ----------

  function setChannel(next) {
    channel = next;
    seen.add(next);
    images.before.src = asset(entry, before.images[channel]);
    images.after.src = asset(entry, after.images[channel]);
    images.change.src = asset(entry, change.images[channel]);
    images.before.alt = `Radar image, ${before.date}, ${channel}`;
    images.after.alt = `Radar image, ${after.date}, ${channel}`;
    images.change.alt = change.alt;
    host.querySelectorAll("[data-channel]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.channel === channel)));
    if (seen.size === data.channels.length) onChannels();
  }

  /** layers: [{ key, label, locked }] */
  function setLayers(layers, active) {
    layerSeg.innerHTML = layers.map((l) => `
      <button type="button" data-layer="${l.key}"${l.locked ? " disabled" : ""}>
        ${l.locked ? '<i class="fa-solid fa-lock" aria-hidden="true"></i> ' : ""}${escapeHtml(l.label)}</button>`).join("");
    setLayer(active);
  }

  function setLayer(next) {
    layer = next;
    host.dataset.layer = layer;
    layerSeg.querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.layer === layer)));
    legend.innerHTML = layer === "change"
      ? `<span class="key-before">${formatData(key.before)}</span><span class="key-after">${formatData(key.after)}</span><span class="key-same">${formatData(key.same)}</span>`
      : "Brighter means a stronger radar echo.";
    const comparing = layer === "compare" && !onMark;
    view.tabIndex = comparing || onMark ? 0 : -1;
    if (comparing) {
      view.setAttribute("role", "slider");
      view.setAttribute("aria-label", "Compare the two dates");
      view.setAttribute("aria-valuemin", "0");
      view.setAttribute("aria-valuemax", "100");
      setPosition(position);
    } else {
      view.setAttribute("role", "group");
      view.setAttribute("aria-label", onMark ? "Radar image. Use the arrow keys to move your marker." : "Radar image");
      ["aria-valuenow", "aria-valuemin", "aria-valuemax"].forEach((a) => view.removeAttribute(a));
    }
  }

  // ---------- compare slider ----------

  function setPosition(value) {
    position = clamp(value);
    view.style.setProperty("--split", `${position}%`);
    if (view.getAttribute("role") === "slider") view.setAttribute("aria-valuenow", String(Math.round(position)));
  }

  function userMoves(value) {
    cancelAnimationFrame(frame);
    setPosition(value);
    range = [Math.min(range[0], position), Math.max(range[1], position)];
    if (range[0] <= 25 && range[1] >= 75) onCompared();
  }

  /** Wipe from the first date to the second, once, to show that something changed. */
  function sweep() {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setPosition(50);
      return;
    }
    const started = performance.now() + 500;
    const step = (now) => {
      const t = clamp((now - started) / 1800, 0, 1);
      setPosition(100 - 100 * (t * t * (3 - 2 * t)));
      if (t < 1) frame = requestAnimationFrame(step);
    };
    setPosition(100);
    frame = requestAnimationFrame(step);
  }

  // ---------- pointer and keyboard ----------

  const at = (event) => {
    const box = view.getBoundingClientRect();
    return { x: clamp(((event.clientX - box.left) / box.width) * 100), y: clamp(((event.clientY - box.top) / box.height) * 100) };
  };
  let dragging = false;
  const drag = (event) => (onMark ? placeMark(at(event)) : userMoves(at(event).x));
  view.addEventListener("pointerdown", (event) => {
    if (!onMark && layer !== "compare") return;
    if (event.target.closest(".radar-point")) return;
    dragging = true;
    view.setPointerCapture(event.pointerId);
    sfx("slider");
    drag(event);
  });
  view.addEventListener("pointermove", (event) => dragging && drag(event));
  ["pointerup", "pointercancel"].forEach((type) => view.addEventListener(type, () => { dragging = false; }));
  view.addEventListener("keydown", (event) => {
    const step = { ArrowLeft: [-2, 0], ArrowRight: [2, 0], ArrowUp: [0, -2], ArrowDown: [0, 2] }[event.key];
    if (!step || event.target !== view) return;
    if (onMark) {
      event.preventDefault();
      const from = mark || { x: 50, y: 50 };
      placeMark({ x: clamp(from.x + step[0]), y: clamp(from.y + step[1]) });
    } else if (layer === "compare" && step[0]) {
      event.preventDefault();
      userMoves(position + step[0] * 2);
    }
  });
  layerSeg.addEventListener("click", (event) => {
    const button = event.target.closest("[data-layer]");
    if (button) { sfx("toggle"); setLayer(button.dataset.layer); }
  });
  host.querySelector('[data-seg="channel"]').addEventListener("click", (event) => {
    const button = event.target.closest("[data-channel]");
    if (button) { sfx("toggle"); setChannel(button.dataset.channel); }
  });

  // ---------- clue points ----------

  function showPoints(points, isFound, onOpen) {
    pointLayer.innerHTML = points.map((p, i) => `
      <button type="button" class="radar-point${isFound(p) ? " is-found" : ""}" data-id="${escapeHtml(p.id)}" data-sound="toggle"
        style="left:${clamp(p.x)}%;top:${clamp(p.y)}%" aria-label="Clue ${i + 1}: ${escapeHtml(p.label)}"><span class="num">${i + 1}</span></button>`).join("");
    pointLayer.onclick = (event) => {
      const button = event.target.closest(".radar-point");
      if (button) onOpen(points.find((p) => p.id === button.dataset.id));
    };
  }

  function selectPoint(id) {
    pointLayer.querySelectorAll(".radar-point").forEach((b) => {
      b.classList.toggle("is-active", b.dataset.id === id);
      if (b.dataset.id === id) b.classList.add("is-found");
    });
  }

  // ---------- mark the change ----------

  function placeMark(point) {
    mark = point;
    marker.hidden = false;
    marker.style.left = `${point.x}%`;
    marker.style.top = `${point.y}%`;
    onMark(point);
  }

  function startMark(callback) {
    clearMark();
    onMark = callback;
    host.classList.add("is-marking");
  }

  function stopMark() {
    onMark = null;
    host.classList.remove("is-marking");
  }

  function clearMark() {
    mark = null;
    marker.hidden = true;
    line.removeAttribute("x1");
    host.classList.remove("has-line");
  }

  // Zone pixels, read once from the mask image.
  const zonePixels = images.zone.decode().then(() => {
    const canvas = document.createElement("canvas");
    const size = images.zone.naturalWidth;
    canvas.width = canvas.height = size;
    const g = canvas.getContext("2d", { willReadFrequently: true });
    g.drawImage(images.zone, 0, 0);
    const { data: rgba } = g.getImageData(0, 0, size, size);
    const pixels = [];
    for (let i = 3; i < rgba.length; i += 4) {
      if (rgba[i]) pixels.push([(((i >> 2) % size) + 0.5) / size * 100, (Math.floor((i >> 2) / size) + 0.5) / size * 100]);
    }
    return { pixels, reach: 100 / size };
  });

  /** Compare the marker with the measured zone. */
  async function scoreMark() {
    const { pixels, reach } = await zonePixels;
    let nearest = null;
    let best = Infinity;
    for (const p of pixels) {
      const d = (p[0] - mark.x) ** 2 + (p[1] - mark.y) ** 2;
      if (d < best) { best = d; nearest = p; }
    }
    const distance = Math.sqrt(best) <= reach ? 0 : Math.sqrt(best);
    const angle = Math.atan2(nearest[1] - mark.y, nearest[0] - mark.x);
    return {
      accuracy: Math.round(100 * (1 - Math.min(1, distance / 100 / MISS_LIMIT))),
      km: (distance / 100) * zone.scene_km,
      direction: COMPASS[(Math.round(angle / (Math.PI / 4)) + 8) % 8],
      nearest: { x: nearest[0], y: nearest[1] },
    };
  }

  /**
   * The echo. A ring leaves the marker and stops where it reaches the change zone.
   * It takes longer over a longer distance, which is how radar measures range.
   */
  async function ping({ nearest }) {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const reachPct = Math.max(6, Math.hypot(nearest.x - mark.x, nearest.y - mark.y));
    const ring = view.querySelector(".radar-ping");
    ring.style.left = `${mark.x}%`;
    ring.style.top = `${mark.y}%`;
    ring.style.width = `${reachPct * 2}%`;
    await ring.animate(
      [{ transform: "translate(-50%, -50%) scale(0)", opacity: 1 }, { transform: "translate(-50%, -50%) scale(1)", opacity: 1, offset: 0.85 }, { transform: "translate(-50%, -50%) scale(1)", opacity: 0 }],
      { duration: 380 + Math.min(620, reachPct * 14), easing: "linear" },
    ).finished;
  }

  function showZone(on, target = null) {
    // The zone opens outward from the point the echo came back from.
    const from = target || mark || { x: 50, y: 50 };
    images.zone.style.setProperty("--from", `${from.x}% ${from.y}%`);
    host.classList.toggle("has-zone", on);
    host.classList.toggle("has-line", Boolean(target && mark));
    if (target && mark) {
      Object.entries({ x1: mark.x, y1: mark.y, x2: target.x, y2: target.y }).forEach(([k, v]) => line.setAttribute(k, v));
    }
  }

  setChannel(channel);
  setPosition(position);

  return {
    setLayers, setLayer, sweep, showPoints, selectPoint, startMark, stopMark, clearMark, scoreMark, ping, showZone,
    clearPoints: () => { pointLayer.innerHTML = ""; },
    destroy: () => cancelAnimationFrame(frame),
  };
}

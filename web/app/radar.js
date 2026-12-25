// The radar board: one square image that every stage of a case plays on.
// It can compare two dates, show the change map, hold clue points, and take
// the visitor's marker and score it against the measured change zone.
import { asset, coordinates, longitude } from "./data.js";
import { escapeHtml, formatData } from "./format.js";
import { haptic, sfx } from "./sound.js";

const clamp = (n, lo = 0, hi = 100) => Math.min(hi, Math.max(lo, n));
const COMPASS = ["east", "southeast", "south", "southwest", "west", "northwest", "north", "northeast"];
const PLAY_STEP = 1100; // ms each pass stays on screen
const DAY = 86400000;
const reduced = matchMedia("(prefers-reduced-motion: reduce)");
/** "2026-06-23" -> "Jun 23", or "Jun 2026" in a series that spans two years */
const shortDate = (iso, years) => new Date(iso).toLocaleDateString("en-US", { month: "short", ...(years ? { year: "numeric" } : { day: "numeric" }), timeZone: "UTC" });

export function createRadar(host, { entry, data, brief, stage }, { onCompared = () => {}, onChannels = () => {}, onPass = () => {} } = {}) {
  const discovery = stage("discovery");
  const { before, after } = discovery.slider_comparison;
  const change = discovery.change_db;
  const zone = discovery.change_zone;
  const scaleKm = zone.scene_km >= 25 ? 5 : 3;
  const { west, south, east, north } = data.bbox;
  /** Position on the board, in percent, to latitude and longitude. */
  const place = ({ x, y }) => ({ lat: north - ((north - south) * y) / 100, lng: west + ((east - west) * x) / 100 });
  const key = brief.discovery.legend;
  const passes = discovery.time_series ? discovery.time_series.passes : [];
  const days = passes.map((p) => (new Date(p.date) - new Date(passes[0].date)) / DAY);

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
      ${passes.map((p, i) => `<img data-pass="${i}" alt="" draggable="false">`).join("")}
      <img data-img="zone" src="${asset(entry, zone.image)}" alt="" draggable="false">
      <div class="radar-handle" aria-hidden="true"><i class="fa-solid fa-left-right"></i></div>
      <span class="radar-tag is-before">${formatData(before.date)}</span>
      <span class="radar-tag is-after">${formatData(after.date)}</span>
      <span class="radar-tag is-db"></span>
      <button type="button" class="radar-tag is-raw" data-sound="toggle"></button>
      <span class="radar-tag is-pass num"></span>
      <svg class="radar-line" viewBox="0 0 100 100" aria-hidden="true"><line></line></svg>
      <div class="radar-cross" aria-hidden="true"></div>
      <div class="radar-line-scan" aria-hidden="true"></div>
      <div class="radar-points"></div>
      <div class="radar-ping" aria-hidden="true"></div>
      <div class="radar-marker" hidden aria-hidden="true"></div>
      <div class="radar-scale num" style="width:${(scaleKm / zone.scene_km) * 100}%">${scaleKm} km</div>
      <span class="radar-readout num" aria-hidden="true"></span>
    </div>
    <div class="radar-ruler num" aria-hidden="true">${[25, 50, 75].map((x) => `<span style="left:${x}%">${longitude(place({ x, y: 0 }).lng)}</span>`).join("")}</div>
    ${passes.length ? `
      <div class="radar-time">
        <button type="button" class="btn time-play" data-sound="none"></button>
        <div class="time-track">
          <input type="range" min="0" max="${days.at(-1)}" step="1" value="0" aria-label="Radar pass">
          <div class="time-ticks num${passes.length > 4 ? " is-many" : ""}" aria-hidden="true">${passes.map((p, i) => `<span style="--at:${days[i] / days.at(-1)}">${shortDate(p.date, passes[0].date.slice(0, 4) !== passes.at(-1).date.slice(0, 4))}</span>`).join("")}</div>
        </div>
      </div>` : ""}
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
  const splits = { compare: 50, change: 68 }; // where the divider rests in each view, in percent
  let raw = "after"; // the pass shown beside the change map
  let range = [50, 50];
  let mark = null; // { x, y } in percent while marking
  let onMark = null;
  let frame = 0;
  let pass = Math.max(0, passes.length - 1);
  let playing = 0; // timer id, or -1 while the images load
  const seen = new Set();

  // ---------- layers and channels ----------

  function setChannel(next) {
    if (next !== channel) scan();
    channel = next;
    seen.add(next);
    images.before.src = asset(entry, before.images[channel]);
    images.after.src = asset(entry, after.images[channel]);
    images.change.src = asset(entry, change.images[channel]);
    images.before.alt = `Radar image, ${before.date}, ${channel}`;
    images.after.alt = `Radar image, ${after.date}, ${channel}`;
    images.change.alt = `Change in ${channel} brightness from ${before.date} to ${after.date}, in dB. Red fell, cyan rose.`;
    drawRaw();
    if (layer === "passes") loadPasses();
    host.querySelectorAll("[data-channel]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.channel === channel)));
    if (seen.size === data.channels.length) onChannels();
  }

  function drawRaw() {
    host.dataset.raw = raw;
    view.querySelector(".is-db").innerHTML = `Change in <span class="num">${channel}</span>`;
    const tag = view.querySelector(".is-raw");
    tag.innerHTML = `Raw <span class="num">${channel} ${{ before, after }[raw].date}</span> <i class="fa-solid fa-right-left" aria-hidden="true"></i>`;
    tag.setAttribute("aria-label", `Raw ${channel}, ${{ before, after }[raw].date}. Show the other date`);
  }

  /** A line crosses the board when the image under it changes, as if it were read again. */
  function scan() {
    if (reduced.matches) return;
    view.querySelector(".radar-line-scan").animate(
      [{ transform: "translateY(0)", opacity: 1 }, { transform: `translateY(${view.clientHeight}px)`, opacity: 1, offset: 0.95 }, { opacity: 0 }],
      { duration: 280, easing: "cubic-bezier(0.4, 0, 0.6, 1)" },
    );
  }

  /** layers: [{ key, label, locked }] */
  function setLayers(layers, active) {
    layerSeg.innerHTML = layers.map((l) => `
      <button type="button" data-layer="${l.key}"${l.locked ? " disabled" : ""}>
        ${l.locked ? '<i class="fa-solid fa-lock" aria-hidden="true"></i> ' : ""}${escapeHtml(l.label).replace(" map", '<span class="wide"> map</span>')}</button>`).join("");
    setLayer(active);
  }

  function setLayer(next) {
    layer = next;
    if (layer === "passes") { loadPasses(); showPass(pass); } else stopPlay();
    host.dataset.layer = layer;
    layerSeg.querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.layer === layer)));
    legend.innerHTML = layer === "change"
      ? `<span class="db-scale"><b>Darker</b> <span class="num">\u2212${change.range_db}</span><i></i><span class="num">+${change.range_db} dB</span> <b>Brighter</b></span>`
      : "Brighter means a stronger radar echo.";
    const comparing = layer in splits && !onMark;
    view.tabIndex = comparing || onMark ? 0 : -1;
    if (comparing) {
      view.setAttribute("role", "slider");
      view.setAttribute("aria-label", layer === "change" ? "Compare the change map with the raw radar image" : "Compare the two dates");
      view.setAttribute("aria-valuemin", "0");
      view.setAttribute("aria-valuemax", "100");
      setPosition(splits[layer]);
    } else {
      view.setAttribute("role", "group");
      view.setAttribute("aria-label", onMark ? "Radar image. Use the arrow keys to move your marker." : "Radar image");
      ["aria-valuenow", "aria-valuemin", "aria-valuemax"].forEach((a) => view.removeAttribute(a));
    }
  }

  // ---------- passes over time ----------

  const passImages = [...view.querySelectorAll("[data-pass]")];
  const passInput = host.querySelector(".time-track input");
  const playButton = host.querySelector(".time-play");

  function loadPasses() {
    passImages.forEach((img, i) => {
      img.src = asset(entry, passes[i].images[channel]);
      img.alt = i === pass ? `Radar image, ${passes[i].date}, ${channel}` : "";
    });
  }

  /** Only real passes are shown. The slider snaps to them; nothing is filled in between. */
  function showPass(index) {
    pass = index;
    // Each pass covers the ones before it, so a change of date fades straight across.
    passImages.forEach((img, i) => {
      img.classList.toggle("is-now", i <= pass);
      img.alt = i === pass ? `Radar image, ${passes[i].date}, ${channel}` : "";
    });
    view.querySelector(".is-pass").textContent = passes[pass].date;
    passInput.value = days[pass];
    passInput.setAttribute("aria-valuetext", passes[pass].date);
    host.querySelectorAll(".time-ticks span").forEach((el, i) => el.classList.toggle("is-now", i === pass));
    onPass(pass);
  }

  function drawPlay() {
    if (playButton) playButton.innerHTML = playing
      ? '<i class="fa-solid fa-pause" aria-hidden="true"></i><span class="time-word">Pause</span>'
      : '<i class="fa-solid fa-play" aria-hidden="true"></i><span class="time-word">Play</span>';
  }
  function stopPlay() {
    clearTimeout(playing);
    playing = 0;
    drawPlay();
  }
  async function playPasses() {
    stopPlay();
    if (layer !== "passes") setLayer("passes");
    showPass(0);
    playing = -1;
    drawPlay();
    await Promise.all(passImages.map((img) => img.decode().catch(() => {})));
    if (playing !== -1) return; // paused or left meanwhile
    const next = () => {
      if (pass === passes.length - 1) { stopPlay(); return; }
      sfx("slider");
      showPass(pass + 1);
      playing = setTimeout(next, PLAY_STEP);
    };
    playing = setTimeout(next, PLAY_STEP);
  }
  if (passes.length) {
    drawPlay();
    playButton.addEventListener("click", () => { if (playing) stopPlay(); else playPasses(); });
    const pick = (index) => { stopPlay(); if (index !== pass) sfx("slider"); showPass(clamp(index, 0, passes.length - 1)); };
    passInput.addEventListener("input", () => {
      const day = Number(passInput.value);
      pick(days.reduce((best, d, i) => (Math.abs(d - day) < Math.abs(days[best] - day) ? i : best), 0));
    });
    passInput.addEventListener("keydown", (event) => {
      const step = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 }[event.key];
      if (step) { event.preventDefault(); pick(pass + step); }
    });
  }

  // ---------- compare slider ----------

  function setPosition(value) {
    const position = clamp(value);
    if (layer in splits) splits[layer] = position;
    view.style.setProperty("--split", `${position}%`);
    if (view.getAttribute("role") === "slider") view.setAttribute("aria-valuenow", String(Math.round(position)));
  }

  function userMoves(value) {
    cancelAnimationFrame(frame);
    host.classList.remove("is-sweeping");
    setPosition(value);
    if (layer !== "compare") return;
    range = [Math.min(range[0], splits.compare), Math.max(range[1], splits.compare)];
    if (range[0] <= 25 && range[1] >= 75) onCompared();
  }

  /** Wipe from the first date to the second, once, to show that something changed. */
  function sweep() {
    if (reduced.matches) {
      setPosition(50);
      return;
    }
    const started = performance.now() + 500;
    host.classList.add("is-sweeping");
    const step = (now) => {
      if (layer !== "compare") { host.classList.remove("is-sweeping"); return; } // moved on during the sweep
      const t = clamp((now - started) / 1800, 0, 1);
      setPosition(100 - 100 * (t * t * (3 - 2 * t)));
      if (t < 1) frame = requestAnimationFrame(step);
      else host.classList.remove("is-sweeping");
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
    if (!onMark && !(layer in splits)) return;
    if (event.target.closest("button")) return;
    dragging = true;
    view.setPointerCapture(event.pointerId);
    sfx("slider");
    drag(event);
  });
  /** Crosshair and coordinates, for the pointer or the marker. */
  function readout(point) {
    view.style.setProperty("--cx", `${point.x}%`);
    view.style.setProperty("--cy", `${point.y}%`);
    view.querySelector(".radar-readout").textContent = coordinates(place(point));
  }
  view.addEventListener("pointermove", (event) => {
    if (event.pointerType === "mouse" && !onMark) readout(at(event));
    if (dragging) drag(event);
  });
  ["pointerup", "pointercancel"].forEach((type) => view.addEventListener(type, () => { dragging = false; }));
  view.addEventListener("pointerup", () => { if (onMark && mark) land(); });
  view.addEventListener("keydown", (event) => {
    const step = { ArrowLeft: [-2, 0], ArrowRight: [2, 0], ArrowUp: [0, -2], ArrowDown: [0, 2] }[event.key];
    if (!step || event.target !== view) return;
    if (onMark) {
      event.preventDefault();
      const from = mark || { x: 50, y: 50 };
      placeMark({ x: clamp(from.x + step[0]), y: clamp(from.y + step[1]) });
    } else if (layer in splits && step[0]) {
      event.preventDefault();
      userMoves(splits[layer] + step[0] * 2);
    }
  });
  view.querySelector(".is-raw").addEventListener("click", () => { raw = raw === "after" ? "before" : "after"; scan(); drawRaw(); });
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
      <button type="button" class="radar-point${isFound(p) ? " is-found" : ""}${p.x > 62 ? " is-right" : ""}" data-id="${escapeHtml(p.id)}" data-sound="toggle"
        style="left:${clamp(p.x)}%;top:${clamp(p.y)}%" aria-label="Clue ${i + 1}: ${escapeHtml(p.label)}"><span class="num">${i + 1}</span></button>`).join("");
    pointLayer.onclick = (event) => {
      const button = event.target.closest(".radar-point");
      if (button) onOpen(points.find((p) => p.id === button.dataset.id));
    };
  }

  /** value: a measurement to show beside the point */
  function selectPoint(id, value = "") {
    pointLayer.querySelectorAll(".radar-point").forEach((b) => {
      b.classList.toggle("is-active", b.dataset.id === id);
      if (b.dataset.id === id) b.classList.add("is-found");
      if (b.dataset.id === id && value) b.dataset.value = value;
      else delete b.dataset.value;
    });
  }

  // ---------- mark the change ----------

  function placeMark(point) {
    mark = point;
    marker.hidden = false;
    marker.style.left = `${point.x}%`;
    marker.style.top = `${point.y}%`;
    readout(point);
    onMark(point);
  }

  /** The marker locks on: its corners snap in and a ring leaves it. */
  function land() {
    sfx("click");
    haptic(12);
    if (reduced.matches) return;
    marker.animate([{ transform: "translate(-50%, -50%) scale(1.5)" }, { transform: "translate(-50%, -50%) scale(1)" }], { duration: 200, easing: "cubic-bezier(0.3, 1.5, 0.5, 1)" });
    pulse(mark, 9, 320);
  }

  /** One ring, out from a point. `reach` is its radius in percent of the board. */
  function pulse(from, reach, duration) {
    const ring = view.querySelector(".radar-ping");
    ring.style.left = `${from.x}%`;
    ring.style.top = `${from.y}%`;
    ring.style.width = `${reach * 2}%`;
    return ring.animate(
      [{ transform: "translate(-50%, -50%) scale(0)", opacity: 1 }, { transform: "translate(-50%, -50%) scale(1)", opacity: 1, offset: 0.85 }, { transform: "translate(-50%, -50%) scale(1)", opacity: 0 }],
      { duration, easing: "linear" },
    ).finished;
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
    const km = (distance / 100) * zone.scene_km;
    const { full_km: full, zero_km: zero } = zone.score; // set per case in scripts/change_zones.py
    return {
      accuracy: Math.round(100 * (1 - clamp((km - full) / (zero - full), 0, 1))),
      inside: distance === 0,
      km,
      bearing: Math.round((angle * 180) / Math.PI), // 0 is east, 90 is south
      direction: COMPASS[(Math.round(angle / (Math.PI / 4)) + 8) % 8],
      nearest: { x: nearest[0], y: nearest[1] },
    };
  }

  /**
   * The echo. A ring leaves the marker and stops where it reaches the change zone.
   * It takes longer over a longer distance, which is how radar measures range.
   */
  async function ping({ nearest }) {
    if (reduced.matches) return;
    const reachPct = Math.max(6, Math.hypot(nearest.x - mark.x, nearest.y - mark.y));
    await pulse(mark, reachPct, 380 + Math.min(620, reachPct * 14));
  }

  // ---------- the reveal: how each event arrives (brief.explanation.motion) ----------

  /**
   * The second pass takes over from the first behind a moving edge. Only the real images are used.
   * outline(t, now) gives the edge as points in percent; `t` runs from 0 to 1. `closed` is a shape
   * that holds the second pass, otherwise the second pass lies on `side` ("below" or "above") of the edge.
   */
  async function wash(outline, { ms = 1300, side = "closed" } = {}) {
    if (reduced.matches) return;
    const layer = document.createElement("div");
    layer.className = "radar-wash";
    layer.innerHTML = `<img alt="" src="${images.before.src}"><img alt="" src="${images.after.src}">
      <svg viewBox="0 0 100 100" preserveAspectRatio="none"><polyline></polyline></svg><span class="radar-tag num"></span>`;
    view.append(layer);
    const [, later] = layer.querySelectorAll("img");
    const edge = layer.querySelector("polyline");
    const tag = layer.querySelector(".radar-tag");
    const rest = { closed: "", below: ", 100% 101%, 0% 101%", above: ", 100% -1%, 0% -1%" }[side];
    await Promise.all([...layer.querySelectorAll("img")].map((img) => img.decode().catch(() => {})));
    const started = performance.now();
    await new Promise((done) => {
      const step = (now) => {
        const t = clamp((now - started - 250) / ms, 0, 1);
        const points = outline(t, now);
        later.style.clipPath = `polygon(${points.map(([x, y]) => `${x}% ${y}%`).join(",")}${rest})`;
        edge.setAttribute("points", [...points, ...(side === "closed" ? [points[0]] : [])].map((p) => p.join(",")).join(" "));
        tag.textContent = t < 0.5 ? before.date : after.date;
        if (t < 1 && layer.isConnected) { requestAnimationFrame(step); return; }
        done();
        layer.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 420, delay: 350, fill: "forwards" }).finished.then(() => layer.remove(), () => {});
      };
      requestAnimationFrame(step);
    });
  }
  const ease = (t) => t * t * (3 - 2 * t);
  const across = (level, now) => Array.from({ length: 41 }, (_, i) => {
    const x = i * 2.5;
    return [x, level + 1.5 * Math.sin(x * 0.16 + now * 0.007) + 0.8 * Math.sin(x * 0.37 - now * 0.011)];
  });
  /** An edge around a point. reach(angle) is its distance, in percent of the board. */
  const around = (from, reach) => Array.from({ length: 120 }, (_, i) => {
    const angle = (i / 120) * Math.PI * 2;
    const r = reach(angle);
    return [from.x + r * Math.cos(angle), from.y + r * Math.sin(angle)];
  });

  /** Water rises from the bottom of the board. */
  const waterline = () => wash((t, now) => across(104 - 110 * ease(t), now), { side: "below" });
  /** Water sinks away, and leaves the later shore above it. */
  const drawdown = () => wash((t, now) => across(-4 + 110 * ease(t), now), { side: "above", ms: 1700 });
  /** A ragged front spreads from where it started, slowly and then fast. */
  const front = (from) => wash((t, now) => around(from, (a) => 200 * t ** 1.8 * (1
    + 0.16 * Math.sin(a * 3 + 1 + now * 0.0011) + 0.09 * Math.sin(a * 7 - now * 0.0017) + 0.05 * Math.sin(a * 17 + now * 0.004))), { ms: 1700 });
  /** The ground shakes, then long tongues run out from the ridge. */
  async function slide(from) {
    await seismic(from);
    await wash((t) => around(from, (a) => 170 * (t ** (1.3 + 0.55 * (0.5 + 0.5 * Math.sin(a * 6 + 1.4 * Math.sin(a * 2)))))), { ms: 900 });
  }

  /** One short shake, and a ring from the point that changed most. */
  function seismic(from) {
    haptic([30, 40, 18]);
    if (reduced.matches) return Promise.resolve();
    const kicks = [0, -7, 6, -5, 4, -2, 1, 0];
    pulse(from, 70, 760);
    return view.animate(kicks.map((x, i) => ({ transform: `translate(${x}px, ${i % 2 ? 3 : -2}px)` })), { duration: 380 }).finished;
  }
  const REVEALS = { waterline, drawdown, front, seismic, slide };
  const reveal = (motion, from) => (REVEALS[motion] ? REVEALS[motion](from) : Promise.resolve());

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
  setPosition(splits.compare);

  return {
    setLayers, setLayer, setChannel, sweep, playPasses, showPass, getPass: () => pass, showPoints, selectPoint, startMark, stopMark, clearMark, scoreMark, ping, reveal, showZone,
    clearPoints: () => { pointLayer.innerHTML = ""; },
    destroy: () => { cancelAnimationFrame(frame); stopPlay(); },
  };
}

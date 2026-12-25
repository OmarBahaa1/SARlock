// Mission map: one real map of the Earth, shown as a globe (3D) or flat (2D).
// Picking a target flies there, lays the NISAR scene on the ground and opens its site panel.
import * as game from "./game.js";
import { FONT, basemap, plateImage, token } from "./basemap.js";
import { asset, coordinates, loadCase } from "./data.js";
import { escapeHtml } from "./format.js";
import { guideButton } from "./guide.js";
import { createSar } from "./sar.js";
import { sfx } from "./sound.js";

const ENGINE = "https://cdn.jsdelivr.net/npm/maplibre-gl@6.23.1/dist/maplibre-gl";
const reduced = matchMedia("(prefers-reduced-motion: reduce)");
const FLIGHT = 2400; // ms
const TURN = 3; // degrees a second
const DAY = 86400000;
const RAD = Math.PI / 180;
const count = (n) => ["No", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine"][n] || String(n);

/** The side of the globe that shows the most targets, and shows them best. */
function bestSide(places) {
  let best = null;
  for (let lat = 0; lat <= 60; lat += 5) {
    for (let lng = -180; lng < 180; lng += 5) {
      // 1 is the middle of the disc, 0 is its edge.
      const depth = places.map((p) => Math.sin(lat * RAD) * Math.sin(p.lat * RAD) + Math.cos(lat * RAD) * Math.cos(p.lat * RAD) * Math.cos((p.lng - lng) * RAD));
      const seen = depth.filter((d) => d > 0.22);
      const score = seen.length + Math.min(...seen, 1) - lat / 400;
      if (!best || score > best.score) best = { score, center: [lng, lat] };
    }
  }
  return best.center;
}

/** The narrowest band of longitudes that holds every target: [middle, width]. It may cross the 180 degree line. */
function band(places) {
  const lngs = places.map((p) => p.lng).sort((a, b) => a - b);
  const gaps = lngs.map((lng, i) => (i + 1 < lngs.length ? lngs[i + 1] : lngs[0] + 360) - lng);
  const widest = gaps.indexOf(Math.max(...gaps));
  const width = 360 - gaps[widest];
  const middle = lngs[(widest + 1) % lngs.length] + width / 2;
  return [((middle + 540) % 360) - 180, width];
}

export async function mountMap(host, { cases, bonus, getMapMode }) {
  const status = (c) => {
    const { stage } = game.record(c.id);
    const xp = game.caseXp(c.id);
    if (game.solved(c.id)) return `<span class="status is-solved"><i class="fa-solid fa-check" aria-hidden="true"></i> Solved</span> <span class="num">${xp} / ${game.CASE_MAX} XP</span>`;
    return `<span class="status">${xp || stage ? "In progress" : "Unsolved"}</span> <span class="num">${xp ? `${xp} / ${game.CASE_MAX}` : `Up to ${game.CASE_MAX}`} XP</span>`;
  };

  function bonusRow() {
    const solved = game.solved(bonus.id);
    const open = game.solved(bonus.needs) || solved;
    const xp = game.caseXp(bonus.id);
    return `
      <li class="target is-bonus${solved ? " is-solved" : ""}">
        <i class="fa-solid ${open ? "fa-circle-question" : "fa-lock"}" aria-hidden="true"></i>
        <div>
          <a class="target-title" href="#bonus" data-sound="none">${escapeHtml(bonus.title)}</a>
          <p class="target-status">${solved
            ? `<span class="status is-solved">Solved</span> <span class="num">${xp} / ${game.BONUS_MAX} XP</span>`
            : `<span class="status">Bonus</span> ${open ? `<span class="num">Up to ${game.BONUS_MAX} XP</span>` : `Opens after ${escapeHtml(cases.find((c) => c.id === bonus.needs).title)}`}`}</p>
        </div>
      </li>`;
  }

  host.innerHTML = `
    <section class="map">
      <div class="map-stage">
        <div class="map-earth" aria-label="Map with the case locations"></div>
        <p class="map-status" role="status">Loading the map…</p>
        <div class="map-read num" aria-hidden="true"><span class="map-pass" hidden></span><span class="map-at"></span></div>
        <div class="map-tools" role="group" aria-label="Map view">
          <button type="button" class="tool-btn" data-out data-sound="toggle" aria-label="Show the whole Earth" hidden><i class="fa-solid fa-earth-africa" aria-hidden="true"></i></button>
          <button type="button" class="tool-btn" data-zoom="1" data-sound="none" aria-label="Zoom in"><i class="fa-solid fa-plus" aria-hidden="true"></i></button>
          <button type="button" class="tool-btn" data-zoom="-1" data-sound="none" aria-label="Zoom out"><i class="fa-solid fa-minus" aria-hidden="true"></i></button>
        </div>
      </div>
      <div class="targets">
        <div class="targets-head"><h1>Choose a target</h1>${guideButton()}</div>
        <ul>${cases.map((c) => `
          <li class="target${game.solved(c.id) ? " is-solved" : ""}" data-case="${c.id}">
            <img src="${asset(c, "before_HH.png")}" alt="" loading="lazy">
            <div>
              <button type="button" class="target-title" data-pick aria-expanded="false" data-sound="case-select">${escapeHtml(c.title)}</button>
              <p class="num">${coordinates(c)}</p>
              <p class="target-status">${status(c)}</p>
            </div>
            <div class="site" hidden></div>
          </li>`).join("")}
          ${bonusRow()}</ul>
        <div class="map-sar"></div>
      </div>
    </section>`;

  const root = host.querySelector(".map");
  const q = (s) => root.querySelector(s);
  const stage = q(".map-stage");
  const cards = [...root.querySelectorAll(".target[data-case]")];
  const allSolved = game.solvedCount() === cases.length;
  const sar = createSar(q(".map-sar"));
  sar.say(allSolved
    ? ["Every case solved. Good work, detective."]
    : [`${count(cases.length)} places changed between radar passes.`, "Pick a target and find out why."], allSolved ? "celebrating" : "idle");

  let map = null;
  let selected = null;
  let touched = false; // the visitor has moved the map: leave it where they put it
  let frame = 0;
  let gone = false;
  let styled = false;
  const scenes = new Map(); // case id: { data, corners, box, layers, shown }
  const scenesReady = Promise.all(cases.map((c) => loadCase(c).then(({ data, stage: part }) => {
    const { before, after } = part("discovery").slider_comparison;
    const discovery = part("discovery");
    scenes.set(c.id, {
      corners: data.corners,
      width: data.bbox.east - data.bbox.west,
      center: [(data.bbox.east + data.bbox.west) / 2, (data.bbox.north + data.bbox.south) / 2],
      km: discovery.change_zone.scene_km,
      days: Math.round((new Date(after.date) - new Date(before.date)) / DAY),
      range: discovery.change_db.range_db,
      shown: "before",
      layers: {
        before: { label: before.date, file: "before_HH.png" },
        after: { label: after.date, file: "after_HH.png" },
        change: { label: "Change", file: discovery.change_db.images.HH },
      },
    });
  }))).catch(() => {}); // the list still works

  // ---------- site panel ----------

  function drawSite(id) {
    const site = q(`.target[data-case="${id}"] .site`);
    const scene = scenes.get(id);
    const open = `<a class="btn btn-primary" href="#case/${id}" data-sound="none">${game.solved(id) ? "Review the case" : "Open the case"}</a>`;
    if (!scene) { site.innerHTML = open; return; }
    const locked = !game.marked(id); // the change map gives the answer away
    const tab = (key) => `<button type="button" data-scene="${key}" data-sound="toggle" aria-pressed="${scene.shown === key}"${key === "change" && locked ? ' disabled title="Opens once you have marked the change"' : ""}>${key === "change" && locked ? '<i class="fa-solid fa-lock" aria-hidden="true"></i> ' : ""}${scene.layers[key].label}</button>`;
    site.innerHTML = `
      <dl><div><dt>Scene</dt><dd class="num">${scene.km} × ${scene.km} km</dd></div><div><dt>Between passes</dt><dd class="num">${scene.days} days</dd></div><div><dt>Channel</dt><dd class="num">HH</dd></div></dl>
      <div class="seg num" role="group" aria-label="Radar image on the map">${["before", "after", "change"].map(tab).join("")}</div>
      <p class="site-key">${scene.shown === "change"
        ? `<span class="db-scale"><b>Darker</b> <span class="num">\u2212${scene.range}</span><i></i><span class="num">+${scene.range} dB</span> <b>Brighter</b></span>`
        : "Brighter means a stronger radar echo."}</p>
      ${open}`;
  }

  function showScene(id, key) {
    const scene = scenes.get(id);
    scene.shown = key;
    drawSite(id);
    drawPass();
    const source = map && map.getSource(`scene-${id}`);
    if (source) source.updateImage({ url: sceneUrl(id), coordinates: scene.corners });
  }
  const sceneUrl = (id) => {
    const { layers, shown } = scenes.get(id);
    return new URL(asset(cases.find((c) => c.id === id), layers[shown].file), document.baseURI).href;
  };
  /** Which image is on the ground, named on the map itself. */
  function drawPass() {
    const scene = selected && scenes.get(selected);
    const pass = q(".map-pass");
    pass.hidden = !scene;
    if (scene) pass.textContent = scene.shown === "change" ? `NISAR HH change, ${scene.layers.before.label} to ${scene.layers.after.label}` : `NISAR HH ${scene.layers[scene.shown].label}`;
  }

  // ---------- camera ----------

  /** Free part of the map: the list covers the left side on wide screens. */
  function room() {
    const { width, height, bottom } = stage.getBoundingClientRect();
    const list = q(".targets").getBoundingClientRect();
    const left = list.top < bottom - 1 && list.right < width * 0.8 ? list.right : 0;
    return { width: width - left, height, padding: { left, top: 0, right: 0, bottom: 0 } };
  }

  function wholeEarth() {
    const { width, height, padding } = room();
    if (getMapMode() === "flat") {
      const [middle, span] = band(cases);
      const zoom = Math.log2(Math.max((width * 360) / (512 * Math.min(360, span + 70)), (height * 1.05) / 512));
      return { center: [middle, 25], zoom, padding };
    }
    // Zoom that draws the globe with this radius, allowing for perspective.
    const [lng, lat] = bestSide(cases);
    const far = height * 1.5;
    const angle = Math.sin(Math.atan((Math.min(width, height) * 0.45) / far));
    const radius = (far * angle) / (1 - angle);
    return { center: [lng, lat], zoom: Math.log2((2 * Math.PI * radius * Math.cos(lat * RAD)) / 512), padding };
  }

  function closeUp(id) {
    const { width, height, padding } = room();
    const scene = scenes.get(id);
    const c = cases.find((item) => item.id === id);
    if (!scene) return { center: [c.lng, c.lat], zoom: 8, padding };
    return { center: scene.center, zoom: Math.log2((Math.min(width, height) * 0.68 * 360) / (512 * scene.width)), padding };
  }

  /** Move the camera. MapLibre jumps instead when the visitor prefers reduced motion. */
  function go(jump = false) {
    if (!map) return;
    const to = selected ? closeUp(selected) : wholeEarth();
    if (jump) map.jumpTo(to);
    else map.flyTo({ ...to, duration: FLIGHT, curve: 1.5 });
  }

  /** The map opens from a little further out, as if still on the way down. */
  function arrive() {
    if (selected || touched || reduced.matches) return;
    const to = wholeEarth();
    map.jumpTo({ ...to, center: [to.center[0] - 24, to.center[1]], zoom: to.zoom - 0.7 });
    map.easeTo({ ...to, duration: 1100, easing: (t) => 1 - (1 - t) ** 3 });
  }

  function select(id) {
    if (selected && selected === id) return;
    selected = id;
    touched = false;
    cards.forEach((card) => {
      const on = card.dataset.case === id;
      card.classList.toggle("is-active", on);
      card.querySelector("[data-pick]").setAttribute("aria-expanded", String(on));
      card.querySelector(".site").hidden = !on;
      if (on) drawSite(id);
    });
    root.querySelectorAll(".pin").forEach((el) => el.classList.toggle("is-active", el.dataset.case === id));
    q("[data-out]").hidden = !id;
    drawPass();
    go();
    if (id) {
      sfx("enter");
      cards.find((card) => card.dataset.case === id).scrollIntoView({ block: "nearest", behavior: reduced.matches ? "auto" : "smooth" });
    }
  }

  // Slow rotation. It stops on hover, drag, focus and selection.
  let last = 0;
  function rotate(now) {
    frame = requestAnimationFrame(rotate);
    const step = Math.min(now - last, 100);
    last = now;
    const busy = selected || touched || reduced.matches || getMapMode() !== "globe" || map.isMoving()
      || [stage, q(".targets ul")].some((el) => el.matches(":hover, :focus-within"));
    if (busy) return;
    const { lng, lat } = map.getCenter();
    map.jumpTo({ center: [lng + (TURN * step) / 1000, lat] });
  }

  // ---------- map ----------

  function addScenes() {
    map.addImage("plate", plateImage());
    scenes.forEach((scene, id) => {
      map.addSource(`scene-${id}`, { type: "image", url: sceneUrl(id), coordinates: scene.corners });
      // The radar image is laid down untouched, over the ground and under the names.
      map.addLayer({ id: `scene-${id}`, type: "raster", source: `scene-${id}`, minzoom: 5, paint: { "raster-fade-duration": 0, "raster-opacity": ["interpolate", ["linear"], ["zoom"], 5, 0, 7, 1] } }, "grid-30-names");
      map.addSource(`frame-${id}`, { type: "geojson", data: { type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: [...scene.corners, scene.corners[0]] } } });
      map.addLayer({ id: `frame-${id}`, type: "line", source: `frame-${id}`, minzoom: 5, paint: { "line-color": token("--action"), "line-width": 1.5 } }, "grid-30-names");
    });
  }

  /** Keep place names clear of the target labels: an unseen copy of each label takes the space first. */
  function reserve(flipped) {
    const data = { type: "FeatureCollection", features: cases.map((c) => ({ type: "Feature", properties: { name: `${country(c)}\n${coordinates(c)}`, flip: flipped.has(c.id) }, geometry: { type: "Point", coordinates: [c.lng, c.lat] } })) };
    if (map.getSource("targets")) { map.getSource("targets").setData(data); return; }
    map.addSource("targets", { type: "geojson", data });
    map.addLayer({
      id: "targets", type: "symbol", source: "targets", maxzoom: 7,
      layout: { "text-field": ["get", "name"], "text-font": [FONT], "text-size": 14, "text-line-height": 1.6, "text-max-width": 30, "text-allow-overlap": true, "text-padding": 10, "text-anchor": ["case", ["get", "flip"], "right", "left"], "text-offset": ["case", ["get", "flip"], ["literal", [-1, 0]], ["literal", [1, 0]]] },
      paint: { "text-opacity": 0.01 },
    });
  }
  const country = (c) => c.title.split(",").pop().trim();

  async function build() {
    if (!document.querySelector("link[data-engine]")) {
      const css = Object.assign(document.createElement("link"), { rel: "stylesheet", href: `${ENGINE}.css` });
      css.dataset.engine = "";
      document.head.prepend(css); // before ours, so our styles win
    }
    const [engine] = await Promise.all([import(`${ENGINE}.mjs`), scenesReady]);
    if (gone) return;
    map = new engine.Map({
      container: q(".map-earth"), style: basemap(), ...wholeEarth(), minZoom: -1, maxZoom: 13, maxPitch: 0,
      dragRotate: false, pitchWithRotate: false, attributionControl: false,
    });
    map.touchZoomRotate.disableRotation();
    map.addControl(new engine.AttributionControl({ compact: true }), "bottom-right");
    map.addControl(new engine.ScaleControl({ maxWidth: 110 }), "bottom-left");

    const pins = cases.map((c) => {
      const holder = document.createElement("div");
      holder.innerHTML = `
        <button type="button" class="pin${game.solved(c.id) ? " is-solved" : ""}" data-case="${c.id}" data-sound="case-select" aria-label="${escapeHtml(c.title)}, ${game.solved(c.id) ? "solved" : "unsolved"}">
          <span class="pin-label">${escapeHtml(country(c))}<small class="num">${coordinates(c)}</small></span></button>`;
      const marker = new engine.Marker({ element: holder, opacityWhenCovered: "0" }).setLngLat([c.lng, c.lat]).addTo(map);
      const pin = holder.firstElementChild;
      pin.addEventListener("click", () => {
        select(c.id);
        cards.find((card) => card.dataset.case === c.id).querySelector("[data-pick]").focus({ preventScroll: true });
      });
      return { c, holder, pin, marker, label: pin.firstElementChild };
    });

    let flips = "";
    function tidy() {
      const width = stage.clientWidth;
      const start = room().padding.left; // the list covers everything left of this
      const flipped = new Set();
      const seen = pins.filter(({ holder, pin }) => {
        pin.inert = holder.style.opacity === "0"; // behind the globe
        return !pin.inert;
      }).map((p) => ({ ...p, at: map.project(p.marker.getLngLat()) }));
      // A label goes right of its pin, or left, wherever it is clear of the edges, the other pins and the other
      // labels. With no room on either side it stays hidden until its pin is pointed at.
      const taken = seen.map(({ c, at }) => ({ id: c.id, left: at.x - 22, right: at.x + 22, top: at.y - 22, bottom: at.y + 22 }));
      seen.forEach(({ c, pin, label, at }) => {
        const box = (left) => ({ id: c.id, left, right: left + label.offsetWidth, top: at.y - 26, bottom: at.y + 26 });
        const clear = (b) => b.left > start + 4 && b.right < width - 4 && !taken.some((t) => t.id !== c.id && t.left < b.right && t.right > b.left && t.top < b.bottom && t.bottom > b.top);
        const right = box(at.x + 22);
        const left = box(at.x - 22 - label.offsetWidth);
        const place = clear(right) ? right : clear(left) ? left : null;
        if (place === left || (!place && right.right > width - 4)) flipped.add(c.id);
        if (place) taken.push(place);
        pin.classList.toggle("is-right", flipped.has(c.id));
        pin.classList.toggle("is-bare", !place);
      });
      root.classList.toggle("is-close", map.getZoom() > 6.5); // the scene itself is in view, so its pin steps aside
      const now = [...flipped].join();
      if (now !== flips && map.getSource("targets")) { flips = now; reserve(flipped); }
    }
    const readout = ({ lng, lat }) => { q(".map-at").textContent = coordinates({ lat, lng: ((lng + 540) % 360) - 180 }); };
    map.on("render", tidy);
    map.on("mousemove", (event) => readout(event.lngLat));
    map.on("moveend", (event) => { if (!event.originalEvent && !stage.matches(":hover")) readout(map.getCenter()); });
    ["dragstart", "wheel", "touchstart", "dblclick"].forEach((type) => map.on(type, () => { touched = true; }));
    map.on("resize", () => { if (!touched) go(true); });
    map.on("style.load", () => {
      styled = true;
      map.setProjection({ type: getMapMode() === "flat" ? "mercator" : "globe" });
      addScenes();
      reserve(new Set());
      go(true); // the visitor may already have picked a target
      const show = () => {
        if (gone || root.dataset.ready) return;
        root.dataset.ready = "true";
        q(".map-status").textContent = "";
        arrive();
        // On a small map the credits fold behind their button.
        if (room().width < 700) q(".maplibregl-ctrl-attrib").classList.remove("maplibregl-compact-show");
        frame = requestAnimationFrame(rotate);
      };
      map.once("idle", show); // with its coastlines, unless the network is slow
      setTimeout(show, 5000);
    });
  }
  build().catch(() => {
    if (!gone) q(".map-status").textContent = "The map couldn't load. Pick a target from the list.";
  });

  // ---------- controls ----------

  root.addEventListener("click", (event) => {
    const { target } = event;
    const card = target.closest(".target[data-case]");
    const tab = target.closest("[data-scene]");
    const zoom = target.closest("[data-zoom]");
    if (tab) {
      showScene(card.dataset.case, tab.dataset.scene);
      card.querySelector(`[data-scene="${tab.dataset.scene}"]`).focus();
    } else if (target.closest("[data-pick]")) select(card.dataset.case);
    else if (target.closest("[data-out]")) { select(null); q("[data-pick]").focus({ preventScroll: true }); }
    else if (zoom && map) { touched = true; map.zoomTo(map.getZoom() + Number(zoom.dataset.zoom), { duration: reduced.matches ? 0 : 280 }); }
  });
  root.addEventListener("keydown", (event) => { if (event.key === "Escape" && selected) select(null); });

  function setMode() {
    root.dataset.mode = getMapMode();
    if (!styled) return;
    map.setProjection({ type: getMapMode() === "flat" ? "mercator" : "globe" });
    touched = false;
    if (!selected) go(true);
  }
  document.addEventListener("sarlock:map-mode", setMode);
  setMode();

  return () => {
    gone = true;
    cancelAnimationFrame(frame);
    document.removeEventListener("sarlock:map-mode", setMode);
    if (map) map.remove();
    sar.destroy();
  };
}

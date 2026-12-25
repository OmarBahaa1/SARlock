// The guided tour: plays the scenes in scenes.js in a full-screen dialog.
// It stays on one page, because browsers silence speech after a page change.
import * as voice from "../voice/voice.js";
import { globePaths } from "../app/globe.js";
import { createPresenter } from "../app/presenter.js";
import { escapeHtml, formatData } from "../app/format.js";
import { CASE_FOLDER, SCENES } from "./scenes.js";

let dialog = null;
let caption = null;
let presenter = null;
let syncControls = () => {};
let onClosed = null;
let index = 0;
let holdTimer = 0;
let playing = false;

/** The Earth as line art, facing the first case. Colours are in intro.css. */
function earth() {
  const { land, grid } = globePaths({ x: 500, y: 500, r: 400, lat: -12, lng: 30 });
  return `<svg class="v-earth" viewBox="0 0 1000 1000" aria-hidden="true"><circle class="globe-sea" cx="500" cy="500" r="400"/>
    <path class="globe-grid" d="${grid}"/><path class="globe-land" d="${land}"/><circle class="globe-rim" cx="500" cy="500" r="400"/></svg>`;
}

function build() {
  dialog = document.createElement("dialog");
  dialog.className = "tour";
  dialog.setAttribute("aria-label", "Guided tour");
  dialog.innerHTML = `
    <header class="tour-head">
      <ol class="tour-track" aria-hidden="true">${SCENES.map(() => "<li></li>").join("")}</ol>
      <button type="button" class="tool-btn" data-tour="close">Close</button>
    </header>
    <div class="tour-body">
      <figure class="tour-view">
        ${earth()}
        <img class="v-before" src="${CASE_FOLDER}before_HH.png" alt="Radar image, January 5, 2026">
        <img class="v-after" src="${CASE_FOLDER}after_HH.png" alt="Radar image, January 17, 2026">
        <img class="v-change" src="${CASE_FOLDER}change_HH.png" alt="Change map between the two dates">
        <figcaption></figcaption>
      </figure>
      <div class="tour-text">
        <p class="eyebrow"></p>
        <h2></h2>
        <ul class="tour-options"></ul>
        <div class="tour-end">
          <a class="btn-primary" href="#case/case-02" data-sound="none">Solve the next case</a>
          <a class="btn-secondary" href="#map" data-sound="none">Open the globe</a>
        </div>
      </div>
    </div>
    <footer class="tour-foot">
      <div class="tour-unit"></div>
      <p class="tour-caption"></p>
      <div class="tour-controls">
        <button type="button" class="tool-btn" data-tour="back" aria-label="Previous scene"><i class="fa-solid fa-backward-step" aria-hidden="true"></i></button>
        <div class="tour-voice"></div>
        <button type="button" class="tool-btn" data-tour="next" aria-label="Next scene"><i class="fa-solid fa-forward-step" aria-hidden="true"></i></button>
      </div>
    </footer>`;
  document.body.append(dialog);
  presenter = createPresenter(dialog.querySelector(".tour-unit"), "idle", { close: true });
  caption = voice.createCaption(dialog.querySelector(".tour-caption"), { single: true });
  syncControls = voice.mountControls(dialog.querySelector(".tour-voice"), {
    isPlaying: () => playing,
    toggle: () => (playing ? pause() : resume()),
  });
  dialog.querySelector('[data-tour="close"]').addEventListener("click", () => dialog.close());
  dialog.querySelector('[data-tour="back"]').addEventListener("click", () => show(index - 1));
  dialog.querySelector('[data-tour="next"]').addEventListener("click", () => show(index + 1));
  dialog.addEventListener("close", () => {
    clearTimeout(holdTimer);
    playing = false;
    voice.stop();
    if (onClosed) onClosed();
  });
  document.addEventListener("visibilitychange", () => document.hidden && playing && pause());
}

const LABELS = {
  earth: "",
  before: "NISAR HH, 2026-01-05",
  after: "NISAR HH, 2026-01-17",
  change: "HH change, 2026-01-05 to 2026-01-17. Red: brighter before. Cyan: brighter after.",
};

function show(next) {
  if (next < 0 || next >= SCENES.length) return;
  clearTimeout(holdTimer);
  index = next;
  const scene = SCENES[index];
  dialog.dataset.view = scene.view;
  dialog.classList.toggle("is-end", Boolean(scene.end));
  dialog.querySelector(".eyebrow").textContent = scene.stage;
  dialog.querySelector("h2").textContent = scene.title;
  dialog.querySelector("figcaption").innerHTML = formatData(LABELS[scene.view]);
  dialog.querySelector(".tour-options").innerHTML = (scene.options || []).map((option, i) =>
    `<li${i === scene.answer ? ' class="is-correct"' : ""}>${escapeHtml(option)}</li>`).join("");
  dialog.querySelectorAll(".tour-track li").forEach((el, i) => {
    el.classList.toggle("is-done", i < index);
    el.classList.toggle("is-now", i === index);
  });
  dialog.querySelector('[data-tour="back"]').disabled = index === 0;
  dialog.querySelector('[data-tour="next"]').disabled = index === SCENES.length - 1;
  presenter.set(scene.face);
  playing = true;
  voice.say(scene.say, { caption, timed: true, onEnd: hold });
  syncControls();
}

/** Quiet time after the narration, then the next scene. */
function hold() {
  if (index === SCENES.length - 1) playing = false;
  else holdTimer = setTimeout(() => show(index + 1), SCENES[index].hold);
  syncControls();
}

function pause() {
  playing = false;
  clearTimeout(holdTimer);
  voice.pause();
  syncControls();
}

function resume() {
  if (voice.getState() === "paused") {
    playing = true;
    voice.play();
  } else if (index === SCENES.length - 1) {
    show(0);
  } else {
    show(index + 1); // paused during the quiet time, so this scene is finished
  }
  syncControls();
}

export function openTour({ onClose = null } = {}) {
  if (!dialog) build();
  onClosed = onClose;
  dialog.showModal();
  dialog.focus();
  show(0);
}

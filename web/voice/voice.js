// Sar's voice: one narrator for every page.
//
// A line is played by the first source that works:
//   1. a recorded clip from clips.js
//   2. the browser's speech synthesis
//   3. a silent timer: reading pace for the tour, a quick reveal everywhere else
//
// The voice is off until the visitor turns it on. Browser voices vary a lot, so
// captions carry the story and recorded clips can replace the speech later.
//
// Captions follow whichever source is running, so callers never care which.
//
// Browsers block speech until the visitor has clicked or pressed a key on the
// page. A line that arrives earlier waits for that first gesture.

import { CLIPS } from "./clips.js";

const STORAGE_KEY = "sarlock.voice.v2";
const MS_PER_CHAR = 62; // typical speaking pace, used when there are no word events
const REVEAL_MS_PER_CHAR = 22; // captions without sound
const LINE_GAP_MS = 260;
const START_TIMEOUT_MS = 3000;

// Spellings that make speech engines say these names correctly. Captions are unaffected.
const PRONOUNCE = [
  [/\bNISAR\b/g, "Nysar"],
  [/Chókwè/g, "Shock-way"],
  [/Krasheninnikov/g, "Krasha-ninnikoff"],
  [/\bHH\b/g, "H H"],
  [/\bHV\b/g, "H V"],
];
const PREFERRED_VOICES = [/natural/i, /samantha|daniel|karen/i, /google us english/i, /aria|jenny|guy/i];

const synth = "speechSynthesis" in window ? window.speechSynthesis : null;
const listeners = new Set();

let voiceOn = readSetting();
let session = null; // { lines, i, char, caption, timed, onEnd }
let state = "idle"; // idle | playing | paused
let waiting = false; // the current line is waiting for the first gesture
let run = 0; // increases on every start or stop, so late events can be ignored
let stopSource = () => {};
let speechBroken = false; // no working speech engine: stop waiting for it on every line

function readSetting() {
  try {
    return localStorage.getItem(STORAGE_KEY) === "on";
  } catch (err) {
    return false;
  }
}

function siteSoundOn() {
  return !window.AudioManager || window.AudioManager.isEnabled();
}
function volume() {
  return window.AudioManager ? Math.min(1, window.AudioManager.getVolume() * 1.7) : 1;
}
function audible() {
  return voiceOn && siteSoundOn();
}
function hasGesture() {
  return !navigator.userActivation || navigator.userActivation.hasBeenActive;
}
function setState(next) {
  state = next;
  listeners.forEach((fn) => fn());
  document.dispatchEvent(new CustomEvent("sarlock:speech"));
}

function pickVoice() {
  const english = synth.getVoices().filter((v) => /^en([-_]|$)/i.test(v.lang));
  for (const pattern of PREFERRED_VOICES) {
    const match = english.find((v) => pattern.test(v.name) && /US|GB/i.test(v.lang));
    if (match) return match;
  }
  return english.find((v) => /US/i.test(v.lang)) || english[0] || null;
}
// Some browsers only load their voice list after the first request.
if (synth) synth.getVoices();

function halt() {
  run += 1;
  stopSource();
  stopSource = () => {};
}

// ---------- sources ----------

/** Move the caption at a steady pace. Returns a function that stops it. */
function pace(line, from, ms) {
  const started = performance.now();
  const timer = setInterval(() => {
    const part = Math.min(1, (performance.now() - started) / ms);
    advance(from + (line.length - from) * part);
  }, 60);
  return () => clearInterval(timer);
}

function advance(char) {
  session.char = char;
  session.caption.progress(session.i, char);
}

function playTimed(line, id) {
  const ms = (line.length - session.char) * (session.timed ? MS_PER_CHAR : REVEAL_MS_PER_CHAR);
  const stopPace = pace(line, session.char, ms);
  const timer = setTimeout(() => id === run && lineDone(), ms);
  stopSource = () => {
    stopPace();
    clearTimeout(timer);
  };
}

function playClip(line, id) {
  const audio = new Audio(CLIPS[line]);
  const from = session.char / line.length;
  audio.volume = volume();
  audio.addEventListener("loadedmetadata", () => {
    audio.currentTime = from * audio.duration;
  });
  audio.addEventListener("timeupdate", () => {
    if (id === run && audio.duration) advance((audio.currentTime / audio.duration) * line.length);
  });
  audio.addEventListener("ended", () => id === run && lineDone());
  audio.addEventListener("error", () => id === run && playSpeech(line, id));
  audio.play().catch(() => id === run && playTimed(line, id));
  stopSource = () => audio.pause();
}

function playSpeech(line, id) {
  if (!synth || speechBroken) {
    playTimed(line, id);
    return;
  }
  const from = Math.floor(session.char);
  const rest = line.slice(from);
  const spoken = PRONOUNCE.reduce((text, [pattern, sound]) => text.replace(pattern, sound), rest);
  const utterance = new SpeechSynthesisUtterance(spoken);
  const voice = pickVoice();
  if (voice) utterance.voice = voice;
  utterance.lang = voice ? voice.lang : "en-US";
  utterance.volume = volume();

  let stopPace = () => {};
  let limit = setTimeout(() => fail(), START_TIMEOUT_MS);
  const fail = (event) => {
    if (id !== run) return;
    speechBroken = !(event && event.error === "not-allowed");
    clearTimeout(limit);
    stopPace();
    synth.cancel();
    playTimed(line, id);
  };

  utterance.onstart = () => {
    if (id !== run) return;
    clearTimeout(limit);
    const ms = rest.length * MS_PER_CHAR;
    stopPace = pace(line, from, ms);
    // Some engines never report the end of a line.
    limit = setTimeout(() => id === run && lineDone(), ms * 2.5 + 3000);
  };
  utterance.onboundary = (event) => {
    if (id !== run || event.name === "sentence") return;
    stopPace(); // real word timing is better than the estimate
    const end = event.charIndex + (event.charLength || 1);
    advance(from + (end / spoken.length) * rest.length);
  };
  utterance.onend = () => id === run && lineDone();
  utterance.onerror = fail;

  // Chrome can drop a line that is spoken in the same tick as cancel().
  synth.cancel();
  const kick = setTimeout(() => synth.speak(utterance), 50);
  stopSource = () => {
    clearTimeout(kick);
    clearTimeout(limit);
    stopPace();
    synth.cancel();
  };
}

/** Stop, with the whole caption readable. Play starts it again. */
function rest() {
  halt();
  session.i = 0;
  session.char = 0;
  session.caption.done();
  setState("idle");
}

// ---------- sequence ----------

function playLine() {
  halt();
  const id = run;
  const line = session.lines[session.i];
  session.caption.line(session.i);
  setState("playing");
  waiting = audible() && !hasGesture();
  if (!audible() || waiting) playTimed(line, id);
  else if (CLIPS[line]) playClip(line, id);
  else playSpeech(line, id);
}

function lineDone() {
  halt();
  session.caption.progress(session.i, Infinity);
  session.i += 1;
  session.char = 0;
  if (session.i < session.lines.length) {
    const timer = setTimeout(playLine, audible() || session.timed ? LINE_GAP_MS : 90);
    stopSource = () => clearTimeout(timer);
    return;
  }
  const { onEnd } = session;
  rest();
  if (onEnd) onEnd();
}

// ---------- public ----------

/**
 * Speak one line or a list of lines, replacing whatever is playing.
 *   caption: from createCaption()
 *   timed:   without sound, keep to reading pace instead of a quick reveal
 *   auto:    false shows the caption and waits for Play
 *   onEnd:   called after the last line, not when interrupted
 */
export function say(lines, { caption, timed = false, auto = true, onEnd = null }) {
  halt();
  session = { lines: [].concat(lines).filter(Boolean), i: 0, char: 0, caption, timed, onEnd };
  caption.start(session.lines);
  if (!session.lines.length) return;
  if (auto) playLine();
  else rest();
}

export function stop() {
  halt();
  waiting = false;
  if (session) session.caption.done();
  session = null;
  setState("idle");
}

export function pause() {
  if (state !== "playing") return;
  halt();
  setState("paused");
}

export function play() {
  if (!session || state === "playing") return;
  speechBroken = false; // asked for by hand, so try the engine again
  // Pressing Play on a silent page means the visitor wants to hear it.
  if (state === "idle" && !audible()) setVoice(true);
  else playLine();
}

/** The line being spoken or typed, and how far it is. Null when nothing plays. Sar's mouth uses it. */
export function getSpeech() {
  if (state !== "playing" || !session || session.i >= session.lines.length) return null;
  return { line: session.lines[session.i], char: session.char };
}

export function getState() {
  return state;
}

export function setVoice(on) {
  voiceOn = on;
  speechBroken = false;
  try {
    localStorage.setItem(STORAGE_KEY, on ? "on" : "off");
  } catch (err) {
    // Blocked storage only means the choice isn't remembered.
  }
  if (on && window.AudioManager && !window.AudioManager.isEnabled()) window.AudioManager.unmute();
  refresh();
  if (on && state === "idle" && session) playLine();
}

/** Sound was switched on or off: carry on from the same word with the right source. */
function refresh() {
  if (state === "playing") playLine();
  else setState(state);
}

document.addEventListener("sarlock:audio", (event) => {
  if (event.detail.enabledChanged) refresh();
});

function onFirstGesture(event) {
  if (!waiting || !session) return;
  if (event.target instanceof Element && event.target.closest(".voice-controls")) return;
  const current = session;
  // Wait a moment: the click may be about to change the stage or leave the page.
  setTimeout(() => {
    if (waiting && session === current && state !== "paused") playLine();
  }, 400);
}
document.addEventListener("click", onFirstGesture);
document.addEventListener("keyup", onFirstGesture);
document.addEventListener("visibilitychange", () => document.hidden && pause());
window.addEventListener("pagehide", stop);

/**
 * Caption for an element. Words brighten as they are spoken.
 *   single: show one line at a time instead of all of them
 */
export function createCaption(el, { single = false } = {}) {
  let lines = [];
  let words = [];
  el.classList.add("caption");

  function render(from, to) {
    words = [];
    el.textContent = "";
    for (let i = from; i < to; i++) {
      for (const match of lines[i].matchAll(/\S+/g)) {
        const span = document.createElement("span");
        span.textContent = match[0];
        el.append(span, " ");
        words.push({ span, line: i, start: match.index });
      }
    }
  }
  return {
    start(next) {
      lines = next;
      render(0, single ? Math.min(1, lines.length) : lines.length);
    },
    line(i) {
      if (single) render(i, i + 1);
      el.classList.add("is-playing");
    },
    progress(i, char) {
      words.forEach((w) => {
        w.span.classList.toggle("is-said", w.line < i || (w.line === i && w.start < char));
      });
    },
    done() {
      el.classList.remove("is-playing");
    },
  };
}

/**
 * Play / Pause and Voice on / off buttons. The tour passes its own transport,
 * because it also has pauses between scenes, and so does the intro. Returns a function
 * that updates the buttons (tour, intro; call .remove() to let go of them) or removes
 * them (everywhere else).
 */
export function mountControls(host, transport = {}) {
  const isPlaying = transport.isPlaying || (() => state === "playing");
  const subject = transport.label || "Sar";
  const toggle = transport.toggle || (() => (isPlaying() ? pause() : play()));
  host.classList.add("voice-controls");
  host.setAttribute("role", "group");
  host.setAttribute("aria-label", "Sar's voice");
  host.innerHTML = `
    <button type="button" class="tool-btn" data-sound="none"><i aria-hidden="true"></i><span></span></button>
    <button type="button" class="tool-btn" data-sound="none"><i aria-hidden="true"></i><span></span></button>`;
  const [playBtn, voiceBtn] = host.querySelectorAll("button");

  function sync() {
    const playing = isPlaying();
    playBtn.lastElementChild.textContent = playing ? "Pause" : "Play";
    playBtn.firstElementChild.className = `fa-solid ${playing ? "fa-pause" : "fa-play"}`;
    playBtn.title = `${playing ? "Pause" : "Play"} ${subject}`;
    playBtn.setAttribute("aria-label", playBtn.title);
    const on = audible();
    // Without a voice there is nothing to pause, except in the tour.
    playBtn.hidden = !on && !transport.toggle;
    voiceBtn.lastElementChild.textContent = on ? "Voice on" : "Voice off";
    voiceBtn.setAttribute("aria-pressed", String(on));
    voiceBtn.firstElementChild.className = `fa-solid ${on ? "fa-microphone" : "fa-microphone-slash"}`;
    voiceBtn.setAttribute("aria-label", on ? "Mute Sar's voice" : "Turn on Sar's voice");
    voiceBtn.title = voiceBtn.getAttribute("aria-label");
    voiceBtn.classList.toggle("is-off", !on);
  }
  playBtn.addEventListener("click", toggle);
  voiceBtn.addEventListener("click", () => setVoice(!audible()));
  listeners.add(sync);
  sync();
  sync.remove = () => listeners.delete(sync);
  return transport.toggle ? sync : sync.remove;
}

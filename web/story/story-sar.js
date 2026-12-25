// Sar: the guide character, dialogue bubble, and character states.
//
// The character art comes from web/assets/narrator. The available files are
// greeting, thinking, explaining, amazed, and celebrating. The state names
// used in the brief map onto them like this:
//   idle, speaking -> greeting
//   thinking       -> thinking
//   explaining     -> explaining
//   excited        -> amazed
//   celebrating    -> celebrating
//
// Sar's text appears at once and Sar doesn't move. The pose is the only change.

const POSE_FOR_STATE = {
  idle: "greeting",
  speaking: "greeting",
  thinking: "thinking",
  explaining: "explaining",
  excited: "amazed",
  celebrating: "celebrating",
};

import { sfx } from "./story-audio.js";

export function createSar() {
  const root = document.getElementById("sar");
  const img = document.getElementById("sar-img");
  const text = document.getElementById("sar-text");
  const nextBtn = document.getElementById("sar-next");

  let pendingContinue = null;
  let state = "idle";
  let appeared = false;

  function setState(next) {
    const pose = POSE_FOR_STATE[next] || POSE_FOR_STATE.idle;
    state = next;
    root.dataset.state = next;
    img.src = `assets/narrator/${pose}_nobg.png`;
    img.alt = `Sar, ${pose}`;
  }

  /**
   * Say a line. Options:
   *   state:    character state for this line (default "speaking")
   *   onContinue: if given, shows a Continue button that runs this callback
   * Speaking never blocks the stage.
   */
  function say(message, options = {}) {
    if (!appeared) {
      appeared = true;
      sfx("sar-appear");
    }
    setState(options.state || "speaking");
    text.textContent = String(message || "");
    pendingContinue = typeof options.onContinue === "function" ? options.onContinue : null;
    nextBtn.hidden = !pendingContinue;
    root.hidden = false;
  }

  /** Set the character pose without changing the bubble text. */
  function react(newState) {
    setState(newState);
  }

  function hide() {
    pendingContinue = null;
    root.hidden = true;
  }

  nextBtn.addEventListener("click", () => {
    const cb = pendingContinue;
    pendingContinue = null;
    nextBtn.hidden = true;
    if (cb) cb();
  });

  setState("idle");

  return { say, react, setState, hide, get state() { return state; } };
}

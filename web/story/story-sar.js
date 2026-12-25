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
// Every line is a caption that Sar also speaks (see voice/voice.js).

const POSE_FOR_STATE = {
  idle: "greeting",
  speaking: "greeting",
  thinking: "thinking",
  explaining: "explaining",
  excited: "amazed",
  celebrating: "celebrating",
};

import { sfx } from "./story-audio.js";
import * as voice from "../voice/voice.js";

export function createSar() {
  const root = document.getElementById("sar");
  const img = document.getElementById("sar-img");
  const caption = voice.createCaption(document.getElementById("sar-text"));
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
   * Say a line, or a list of short lines. Options:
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
    pendingContinue = typeof options.onContinue === "function" ? options.onContinue : null;
    nextBtn.hidden = !pendingContinue;
    root.hidden = false;
    voice.say(message, { caption });
  }

  /** Set the character pose without changing the bubble text. */
  function react(newState) {
    setState(newState);
  }

  function hide() {
    voice.stop();
    pendingContinue = null;
    root.hidden = true;
  }

  nextBtn.addEventListener("click", () => {
    const cb = pendingContinue;
    pendingContinue = null;
    nextBtn.hidden = true;
    if (cb) cb();
  });

  voice.mountControls(document.getElementById("sar-voice"));
  setState("idle");

  return { say, react, setState, hide, get state() { return state; } };
}

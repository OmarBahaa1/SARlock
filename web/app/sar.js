// Sar's comm line: the unit, its caption and the voice switch. Used on every view.
import { createUnit } from "./unit.js";
import * as voice from "../voice/voice.js";

export function createSar(host) {
  host.classList.add("comm");
  host.innerHTML = `
    <div class="comm-unit"></div>
    <p class="comm-text"></p>
    <div class="comm-voice"></div>`;
  const unit = createUnit(host.querySelector(".comm-unit"));
  const caption = voice.createCaption(host.querySelector(".comm-text"));
  const unmount = voice.mountControls(host.querySelector(".comm-voice"));
  const onGame = ({ detail }) => detail.gained && unit.gain(detail.gained);
  document.addEventListener("sarlock:game", onGame);
  return {
    /** state and options: see unit.js */
    say(lines, state = "idle", options) {
      unit.set(state, options);
      voice.say(lines, { caption });
    },
    destroy() {
      document.removeEventListener("sarlock:game", onGame);
      unit.destroy();
      unmount();
      voice.stop();
    },
  };
}

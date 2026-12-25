// Sar's comm line: portrait, caption and voice switch. Used on every view.
import * as voice from "../voice/voice.js";

export function createSar(host, { pose = "greeting" } = {}) {
  host.classList.add("comm");
  host.innerHTML = `
    <img src="assets/narrator/${pose}_nobg.png" alt="Sar">
    <p class="comm-text"></p>
    <div class="comm-voice"></div>`;
  const img = host.querySelector("img");
  const caption = voice.createCaption(host.querySelector(".comm-text"));
  const unmount = voice.mountControls(host.querySelector(".comm-voice"));
  return {
    /** pose: greeting, thinking, explaining, amazed or celebrating */
    say(lines, nextPose = "explaining") {
      img.src = `assets/narrator/${nextPose}_nobg.png`;
      voice.say(lines, { caption });
    },
    destroy() {
      unmount();
      voice.stop();
    },
  };
}

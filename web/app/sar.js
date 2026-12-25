// Sar's comm line: the presenter, a caption and the voice switch. Used on every view.
import { createPresenter } from "./presenter.js";
import * as voice from "../voice/voice.js";

export function createSar(host) {
  host.classList.add("comm");
  host.innerHTML = `
    <div class="comm-unit"></div>
    <p class="comm-text"></p>
    <div class="comm-voice"></div>`;
  const presenter = createPresenter(host.querySelector(".comm-unit"), "idle", { close: true });
  const caption = voice.createCaption(host.querySelector(".comm-text"));
  const unmount = voice.mountControls(host.querySelector(".comm-voice"));
  const onGame = ({ detail }) => detail.gained && presenter.gain(detail.gained);
  document.addEventListener("sarlock:game", onGame);
  return {
    /** state and options: see presenter.js */
    say(lines, state = "idle", options) {
      presenter.set(state, options);
      voice.say(lines, { caption });
    },
    destroy() {
      document.removeEventListener("sarlock:game", onGame);
      presenter.destroy();
      unmount();
      voice.stop();
    },
  };
}

// SARlock app: one page, several views. The mission bar stays while views change.
//   #            first screen
//   #intro       the 15-second story
//   #lens        the radar scene with the lens     #tour   the same, with the guided tour open
//   #map         mission map
//   #case/<id>   a case
//   #bonus       the bonus case, "Radar can't tell"
import { loadIndex } from "./data.js";
import { setCases } from "./game.js";
import { createHud } from "./hud.js";
import { mountHome } from "./home.js";
import { mountIntro } from "./intro.js";
import { mountLens } from "./lens.js";
import { mountMap } from "./map.js";
import { mountCase } from "./case.js";
import { mountBonus } from "./bonus.js";
import { sfx } from "./sound.js";
import "./guide.js";

const view = document.getElementById("view");
let mapMode = "globe";
let unmount = () => {};
let turn = 0;

function setMapMode(mode) {
  mapMode = mode;
  if (location.hash !== "#map") location.hash = "#map";
  document.dispatchEvent(new CustomEvent("sarlock:map-mode"));
}

async function start() {
  let cases;
  let bonus;
  try {
    ({ cases, bonus } = await loadIndex());
  } catch (err) {
    view.innerHTML = `<section class="message"><h1>The cases couldn't load</h1><p>Check your connection, then reload the page.</p></section>`;
    return;
  }
  setCases(cases.length);
  const context = { cases, bonus, getMapMode: () => mapMode, setMapMode, reload: () => route({}) };
  const hud = createHud(document.querySelector(".hud"), context);
  if (window.AudioManager) window.AudioManager.mountControl(document.getElementById("sound-control"));

  async function route(event) {
    const [name, id] = location.hash.slice(1).split("/");
    const views = { intro: mountIntro, lens: mountLens, tour: mountLens, map: mountMap, case: mountCase, bonus: mountBonus };
    const mount = views[name] || mountHome;
    const mine = ++turn;
    document.querySelectorAll("dialog[open]").forEach((d) => d.close());
    if (event) sfx("transition");

    const swap = async () => {
      unmount();
      unmount = () => {};
      view.className = `view-${views[name] ? name : "home"}`;
      view.replaceChildren();
      document.title = "SARlock";
      const done = await mount(view, { ...context, id, tour: name === "tour" });
      if (mine === turn) unmount = done;
      else done();
    };
    // Cross-fade where the browser supports it.
    if (event && document.startViewTransition) {
      const change = document.startViewTransition(swap);
      // Turning the phone mid-fade cancels the fade. The new view still opens.
      change.ready.catch(() => {});
      change.finished.catch(() => {});
      await change.updateCallbackDone;
    }
    else await swap();
    hud.syncMap();
    window.scrollTo(0, 0);
    if (event && mine === turn) view.focus({ preventScroll: true });
  }
  window.addEventListener("hashchange", route);
  route();
}

start();

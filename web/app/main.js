// SARlock app: one page, three views. The mission bar stays while views change.
//   #            home        #tour   home with the guided tour open
//   #map         mission map
//   #case/<id>   a case
import { loadIndex } from "./data.js";
import { createHud } from "./hud.js";
import { mountHome } from "./home.js";
import { mountMap } from "./map.js";
import { mountCase } from "./case.js";
import { sfx } from "./sound.js";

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
  try {
    cases = await loadIndex();
  } catch (err) {
    view.innerHTML = `<section class="message"><h1>The cases couldn't load</h1><p>Check your connection, then reload the page.</p></section>`;
    return;
  }
  const context = { cases, getMapMode: () => mapMode, setMapMode };
  const hud = createHud(document.querySelector(".hud"), context);
  if (window.AudioManager) window.AudioManager.mountControl(document.getElementById("sound-control"));

  async function route(event) {
    const [name, id] = location.hash.slice(1).split("/");
    const mount = { map: mountMap, case: mountCase }[name] || mountHome;
    const mine = ++turn;
    document.querySelectorAll("dialog[open]").forEach((d) => d.close());
    if (event) sfx("transition");

    const swap = async () => {
      unmount();
      unmount = () => {};
      view.className = `view-${name || "home"}`;
      view.replaceChildren();
      document.title = "SARlock";
      const done = await mount(view, { ...context, id, tour: name === "tour" });
      if (mine === turn) unmount = done;
      else done();
    };
    // Cross-fade where the browser supports it.
    if (event && document.startViewTransition) await document.startViewTransition(swap).updateCallbackDone;
    else await swap();
    hud.syncMap();
    window.scrollTo(0, 0);
    if (event && mine === turn) view.focus({ preventScroll: true });
  }
  window.addEventListener("hashchange", route);
  route();
}

start();

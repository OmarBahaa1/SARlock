// First screen: the whole idea in one look. Cloud hides the ground from a camera, one radar
// sweep opens it, and a second brings the same ground 12 days later.
import { drawClouds } from "./intro.js";
import { scene } from "./lens.js";

export function mountHome(host) {
  host.innerHTML = `
    <section class="home">
      <div class="home-scene" role="img" aria-label="Cloud covers a river valley. A radar sweep shows the ground underneath, then the same ground 12 days later.">
        ${scene("before", "")}
        <div class="home-later">${scene("after", "")}</div>
        <canvas class="home-cloud"></canvas>
        <div class="home-shade"></div>
        <div class="home-sweep is-first"></div>
        <div class="home-sweep is-second"></div>
        <p class="home-tag is-radar">Radar <span class="num home-first">2026-01-05</span><span class="num home-second">2026-01-17</span></p>
        <p class="home-tag is-camera"><i class="fa-solid fa-cloud" aria-hidden="true"></i> Camera: no view</p>
      </div>
      <div class="home-copy">
        <p class="home-name"><img src="assets/images/mark.svg" alt=""> SARlock</p>
        <h1>Radar sees through the cloud. Can you spot the change?</h1>
        <p class="home-line">NISAR, the NASA and ISRO radar satellite, sees disasters through cloud, smoke and darkness. You work out what happened.</p>
        <div class="actions">
          <a class="btn btn-primary" href="#intro" data-sound="none">Start Mission <span aria-hidden="true">→</span></a>
          <a class="home-skip" href="#map" data-sound="none">Skip straight to map</a>
        </div>
      </div>
      <p class="home-credit">Real NISAR images of Chókwè, Mozambique. The cloud is drawn.</p>
    </section>`;
  drawClouds(host.querySelector(".home-cloud"), 7, { full: true });
  // The sweeps wait for the images, so they never open onto nothing.
  const root = host.querySelector(".home");
  const start = () => root.classList.add("is-ready");
  Promise.all([...root.querySelectorAll(".home-scene img")].map((img) => img.decode())).then(start, start);
  // Fetch the story's last image while the visitor reads.
  const warm = setTimeout(() => { document.createElement("div").innerHTML = scene("change", ""); }, 600);
  return () => clearTimeout(warm);
}

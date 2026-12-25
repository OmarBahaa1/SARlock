// First screen: the name, one line and one action, on the star field.
import { globePaths } from "./globe.js";
import { scene } from "./lens.js";

/** Earth, NISAR above it, and one pulse on its way down. */
function emblem() {
  const { land, grid } = globePaths({ x: 120, y: 142, r: 64, lat: -8, lng: 26 }, 30);
  return `
    <svg class="emblem" viewBox="0 0 240 224" aria-hidden="true">
      <circle class="emblem-orbit" cx="120" cy="142" r="108"/>
      <path class="emblem-grid" d="${grid}"/><path class="emblem-land" d="${land}"/>
      <circle class="emblem-line" cx="120" cy="142" r="64"/>
      <g class="emblem-orbiter">
        <path class="emblem-pulse" d="M102 70A31 31 0 0 0 138 70"/>
        <path class="emblem-sat" d="M113 27h14v13h-14ZM113 33.5h-6M127 33.5h6M81 28h26v11h-26ZM133 28h26v11h-26ZM94 28v11M146 28v11M120 40v5M108 45Q120 55 132 45Z"/>
      </g>
    </svg>`;
}

export function mountHome(host) {
  host.innerHTML = `
    <section class="home">
      ${emblem()}
      <h1>SARlock</h1>
      <p>See what clouds hide. Solve it with radar.</p>
      <a class="btn btn-primary" href="#intro" data-sound="none">Start Mission <span aria-hidden="true">→</span></a>
      <a class="home-skip" href="#map" data-sound="none">Skip straight to map</a>
    </section>`;
  // Fetch the radar scene while the visitor reads, so the intro never waits for it.
  const warm = setTimeout(() => {
    const box = document.createElement("div");
    box.innerHTML = ["before", "after", "change"].map((pass) => scene(pass, "")).join("");
  }, 600);
  return () => clearTimeout(warm);
}

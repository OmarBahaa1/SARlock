// Globe loading state. The case list works on its own if the globe can't load.
function globeFailed() {
  const status = document.getElementById("globe-status");
  if (status) status.textContent = "The globe couldn't load. Pick a case from the list.";
}

document.addEventListener("DOMContentLoaded", () => {
  const earth = document.getElementById("earth");
  if (!earth) return;
  const ready = () => {
    earth.parentElement.dataset.state = "ready";
    document.getElementById("globe-status").hidden = true;
  };
  earth.addEventListener("load", ready, { once: true });
  earth.addEventListener("error", globeFailed);
  // Same globe, two texture sizes: 2048 px (194 KB) for small screens, 4096 px (446 KB) otherwise.
  const small = window.matchMedia("(max-width: 860px)").matches;
  earth.setAttribute("src", `models/earth-${small ? 2048 : 4096}.glb`);
  startRotation(earth);
});

// Slow rotation. It stops while the visitor hovers, drags or tabs into the globe
// or the case list, and never starts if they prefer reduced motion.
function startRotation(earth) {
  const still = window.matchMedia("(prefers-reduced-motion: reduce)");
  const areas = [earth, document.getElementById("case-list")];
  const update = () => {
    const busy = areas.some((el) => el.matches(":hover, :focus-within, :focus-visible"));
    earth.toggleAttribute("auto-rotate", !busy && !still.matches);
  };
  areas.forEach((el) => {
    ["pointerenter", "pointerleave", "pointerup", "focusin", "focusout"].forEach((type) => {
      el.addEventListener(type, () => setTimeout(update));
    });
  });
  still.addEventListener("change", update);
  update();
}

// Turn the globe to a case, by the shortest way round.
function faceCase(id, active) {
  const earth = document.getElementById("earth");
  const marker = earth.querySelector(`.hotspot[data-case-id="${id}"]`);
  if (!marker) return;
  marker.classList.toggle("is-active", active);
  if (!active || !earth.loaded) return;
  const [x, y, z] = marker.dataset.position.split(" ").map(parseFloat);
  const now = earth.getCameraOrbit().theta;
  const target = Math.atan2(x, z) + earth.turntableRotation;
  const turn = Math.atan2(Math.sin(target - now), Math.cos(target - now));
  // Stay near the equator side of the marker so the globe keeps a natural tilt.
  const phi = Math.min(1.75, Math.max(0.85, Math.acos(y / Math.hypot(x, y, z))));
  earth.cameraOrbit = `${now + turn}rad ${phi}rad auto`;
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) earth.jumpCameraToGoal();
}


// Case list for the Earth Explorer.
// Shows title and location only. event_type and short_description are left out
// on purpose, because they would reveal the event before the story does.
async function loadCaseList() {
  const list = document.getElementById("case-list");
  if (!list) return;
  try {
    const response = await fetch("data/index.json", { cache: "no-cache" });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const index = await response.json();
    const cases = Array.isArray(index.cases) ? index.cases : [];
    list.innerHTML = "";
    cases.forEach((c) => {
      const li = document.createElement("li");
      li.dataset.caseId = c.id;
      const a = document.createElement("a");
      a.href = `story.html?case=${encodeURIComponent(c.id)}`;
      a.className = "case-link";
      a.dataset.sound = "enter";
      a.textContent = c.title || c.id;
      const place = document.createElement("span");
      place.className = "case-place";
      place.textContent = c.location_label || "";
      li.append(a, place);
      [["pointerenter", true], ["pointerleave", false], ["focusin", true], ["focusout", false]].forEach(([type, on]) => {
        li.addEventListener(type, () => faceCase(c.id, on));
      });
      list.appendChild(li);
    });
    applyCompletion();
  } catch (err) {
    console.warn("Could not load case list:", err);
  }
}

document.addEventListener("DOMContentLoaded", loadCaseList);

// Completion state for markers (static, in map.html) and list items (built above).
// Both are matched by data-case-id. Nothing else is touched.
function applyCompletion() {
  if (!window.CaseProgress) return;
  const items = [...document.querySelectorAll("#case-list li")];
  const count = document.getElementById("case-count");
  if (count && items.length) {
    const solved = items.filter((li) => window.CaseProgress.isCompleted(li.dataset.caseId)).length;
    count.textContent = `${solved}/${items.length} solved`;
  }

  document.querySelectorAll("[data-case-id]").forEach((el) => {
    const done = window.CaseProgress.isCompleted(el.dataset.caseId);
    el.classList.toggle("is-completed", done);

    if (el.classList.contains("hotspot")) {
      // Markers have no visible name in the DOM for screen readers, so set one on the link.
      const link = el.querySelector("a");
      const name = el.querySelector(".label");
      if (link && name) {
        link.setAttribute("aria-label", done ? `${name.textContent}, completed` : name.textContent);
      }
    }

    if (el.tagName === "LI") {
      const link = el.querySelector(".case-link");
      let check = link && link.querySelector(".case-check");
      if (done && link && !check) {
        check = document.createElement("span");
        check.className = "case-check";
        check.setAttribute("role", "img");
        check.setAttribute("aria-label", "Completed");
        check.textContent = "✓";
        link.appendChild(check);
      } else if (!done && check) {
        check.remove();
      }
    }
  });
}

document.addEventListener("DOMContentLoaded", applyCompletion);
document.addEventListener("sarlock:progress", applyCompletion);
// Pages restored from the back-forward cache keep their old DOM, so refresh them.
window.addEventListener("pageshow", applyCompletion);

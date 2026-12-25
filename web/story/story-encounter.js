// Stage 1: Encounter. Introduce the place and the question. No event name here.

import { escapeHtml, formatData } from "./story-format.js";
import { SAR_LINES, UI } from "./story-text.js";

export const encounterStage = {
  mount(host, ctx) {
    const e = ctx.experience;
    const place = e.place_label || ctx.entry.location_label || ctx.entry.title;

    host.innerHTML = `
      <div class="encounter">
        <p class="eyebrow num">${escapeHtml(e.date_label || "")}</p>
        <h1 class="encounter-place">${escapeHtml(place)}</h1>
        <h2 class="encounter-question">${formatData(e.hook_question || "")}</h2>
        ${e.context ? `<p class="encounter-context">${formatData(e.context)}</p>` : ""}
        <ul class="fact-list" aria-label="Key facts"></ul>
        <button type="button" class="story-btn story-btn-primary" data-action="explore" data-sound="none">
          ${UI.letsExplore}
        </button>
      </div>`;

    // Missing facts are simply skipped.
    const list = host.querySelector(".fact-list");
    (Array.isArray(e.facts) ? e.facts : []).forEach((fact) => {
      if (!fact || !fact.label) return;
      const li = document.createElement("li");
      li.className = "fact";
      li.innerHTML = `<span class="fact-label">${escapeHtml(fact.label)}</span>
                      <span class="fact-value">${formatData(fact.value || "")}</span>`;
      list.appendChild(li);
    });
    if (!list.children.length) list.remove();

    host.querySelector('[data-action="explore"]').addEventListener("click", () => {
      ctx.next();
    });

    // Sar greets the user. The line is written by the frontend, not copied from JSON.
    ctx.sar.say(SAR_LINES.welcome({ place: shortPlace(place) }), {
      state: "speaking",
      onContinue: null,
    });

    return {
      destroy() {
        ctx.sar.react("idle");
      },
    };
  },
};

/** Shorten "Chókwè Agricultural Corridor, Gaza Province, Mozambique" to its first part for speech. */
function shortPlace(place) {
  return String(place).split(",")[0].trim();
}

// Stage 1: Encounter. Introduce the place and the question. No event name here.

import { caseAsset, getChannels, getStage } from "./story-data.js";
import { escapeHtml, formatData } from "./story-format.js";
import { SAR_LINES, UI } from "./story-text.js";

export const encounterStage = {
  mount(host, ctx) {
    const e = ctx.experience;

    const brief = ctx.data.brief;
    const place = brief.place || e.place_label || ctx.entry.location_label || ctx.entry.title;
    const pair = (getStage(ctx.data, "discovery") || {}).slider_comparison || {};
    const { initial: channel } = getChannels(ctx.data);
    const image = (pass) => pass && pass.images && pass.images[channel];
    const src = (pass) => escapeHtml(caseAsset(ctx.data.__folder, image(pass)));

    host.innerHTML = `
      <div class="encounter">
        <div class="encounter-copy">
          <p class="eyebrow">${escapeHtml(place)}</p>
          <h1 class="encounter-question">${formatData((brief.encounter || {}).question || e.hook_question || "")}</h1>
          <button type="button" class="story-btn story-btn-primary" data-action="explore" data-sound="none">
            ${UI.letsExplore}
          </button>
          <details class="more">
            <summary>About this place and the data</summary>
            ${e.context ? `<p>${formatData(e.context)}</p>` : ""}
            <ul class="fact-list" aria-label="Key facts"></ul>
          </details>
        </div>
        ${image(pair.before) && image(pair.after) ? `
          <figure class="passes">
            <div class="passes-img">
              <img src="${src(pair.before)}" alt="Radar image from ${escapeHtml(pair.before.date)}">
              <img class="passes-after" src="${src(pair.after)}" alt="Radar image from ${escapeHtml(pair.after.date)}">
            </div>
            <figcaption>NISAR ${escapeHtml(channel)}, ${formatData(pair.before.date)} to ${formatData(pair.after.date)}. Brighter means a stronger echo.</figcaption>
          </figure>` : ""}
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

    ctx.sar.say((brief.voice || {}).encounter || SAR_LINES.welcome({ place: shortPlace(place) }), {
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

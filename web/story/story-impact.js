// Stage 5: Impact. Connect the observations to a real decision, then wrap up.
//
// The user can try several choices. Each one shows its own feedback from the data.
// The best choice is marked only after the user has picked something, so the
// other options don't feel like wasted clicks. The summary and the final
// navigation come last.

import { SAR_LINES, UI } from "./story-text.js";
import { formatData } from "./story-format.js";
import { sfx } from "./story-audio.js";
import { markCaseCompleted } from "./story-progress.js";

const MAP_URL = "map.html";

export const impactStage = {
  mount(host, ctx) {
    const e = ctx.experience;
    const action = e.take_action || {};
    const choices = Array.isArray(action.choices) ? action.choices : [];
    const summary = e.summary || {};
    const takeaways = Array.isArray(summary.key_takeaways) ? summary.key_takeaways : [];
    const explored = new Set();
    let achieved = false;

    host.innerHTML = `
      <div class="impact">
        <header class="stage-head">
          <p class="eyebrow">Impact</p>
        </header>

        ${action.scenario ? `
          <section class="scenario">
            <h2>Your decision</h2>
            <p class="scenario-text">${formatData(action.scenario)}</p>
          </section>` : ""}

        <div class="choices" role="group" aria-label="Possible next steps">
          ${choices.map((c, i) => `
            <button type="button" class="choice" data-index="${i}">
              <span class="choice-text">${formatData(c.text || "")}</span>
            </button>`).join("")}
        </div>

        <div class="choice-feedback" role="status" aria-live="polite" hidden></div>

        <section class="summary" aria-labelledby="summary-title">
          <h2 id="summary-title">In short</h2>
          ${summary.what_happened ? `<div class="summary-row"><h3>What happened</h3><p>${formatData(summary.what_happened)}</p></div>` : ""}
          ${summary.what_nisar_observed ? `<div class="summary-row"><h3>What NISAR observed</h3><p>${formatData(summary.what_nisar_observed)}</p></div>` : ""}
          ${takeaways.length ? `
            <div class="summary-row">
              <h3>Key takeaways</h3>
              <ul class="takeaways">${takeaways.map((t) => `<li>${formatData(t)}</li>`).join("")}</ul>
            </div>` : ""}
          ${summary.looking_forward ? `<div class="summary-row"><h3>Looking forward</h3><p>${formatData(summary.looking_forward)}</p></div>` : ""}
        </section>

        <div class="final-nav">
          <a class="story-btn story-btn-primary" href="${MAP_URL}" data-action="explore-another" data-sound="leave">${UI.exploreAnother}</a>
          <a class="story-btn story-btn-ghost" href="${MAP_URL}" data-action="return-explorer" data-sound="leave">${UI.backToExplorer}</a>
        </div>
      </div>`;

    const choiceBtns = [...host.querySelectorAll(".choice")];
    const feedbackEl = host.querySelector(".choice-feedback");

    choiceBtns.forEach((btn, i) => {
      btn.addEventListener("click", () => {
        const choice = choices[i];
        if (!choice) return;
        explored.add(i);
        // Finishing the case on its best choice is the achievement moment, played once.
        if (choice.best_choice) {
          if (!achieved) {
            achieved = true;
            sfx("achievement");
            // The best choice is where the case ends, so this is the completion point.
            markCaseCompleted(ctx.caseId);
          }
        } else {
          sfx("toggle");
        }
        choiceBtns.forEach((b, j) => {
          b.classList.toggle("is-selected", j === i);
          b.setAttribute("aria-pressed", String(j === i));
        });
        // The best choice is marked only once the user has tried at least one option.
        choiceBtns.forEach((b, j) => {
          const best = choices[j] && choices[j].best_choice === true;
          b.classList.toggle("is-best", best && explored.size > 0);
        });

        feedbackEl.hidden = false;
        feedbackEl.className = `choice-feedback ${choice.best_choice ? "is-best" : "is-other"}`;
        feedbackEl.textContent = choice.feedback || "";

        ctx.sar.say(
          choice.best_choice ? SAR_LINES.impactBest() : SAR_LINES.impactOther(),
          { state: choice.best_choice ? "celebrating" : "thinking" }
        );
      });
    });

    ctx.sar.say(SAR_LINES.impactIntro(), { state: "explaining" });

    return {
      destroy() {
        ctx.sar.react("idle");
      },
    };
  },
};

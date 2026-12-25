// Frontend-written copy for the Story Page.
//
// Rule: nothing in this file, and nothing generated from it, may name the
// event before the Explanation stage. Words such as flood, water, lava,
// volcano, eruption, ash, or tephra stay out of every template here.
// The only place the event label appears is the Explanation reveal, which
// comes from data (reveal.event_label).
//
// Case JSON "sar.dialogue" and "responses.*" text are NOT used as Sar's
// script. They are read only where the brief allows, and this file writes
// the words Sar actually says.

const DIRECTION = {
  nextButton: "Continue",
  letsExplore: "Compare the images",
  startChallenge: "Identify the cause",
  seeExplanation: "See what happened",
  toImpact: "Continue to impact",
};

/** Neutral Challenge feedback. Used instead of responses.correct / responses.wrong. */
export const CHALLENGE_FEEDBACK = {
  correct: "This answer fits the location, shape and direction of the brightness change.",
  wrong: "This answer doesn't match the pattern. Compare the two dates again, or use a hint.",
};

/** Sar dialogue, written by the frontend. Each function receives case context. */
export const SAR_LINES = {
  welcome: (ctx) =>
    `${ctx.place}. The ground changed between two radar passes. Read the question, then compare the images.`,
  discoveryIntro: () => "Two passes over the same ground. Find where the brightness changed.",
  discoveryDrag: () => "Note the shape and edges of each area that changed.",
  switchedToHV: () => "HV responds mostly to vegetation and small-scale roughness.",
  switchedToHH: () => "HH responds strongly to surface roughness.",
  hotspot: (label) => `${label}. Compare it in HH and HV.`,
  challengeIntro: () => "Which process fits the pattern, its shape and both polarizations?",
  challengeHint: () => "Check the hint against the change map.",
  challengeWrong: () => "The evidence doesn't support that. Check the shape of the changed area.",
  challengeRight: () => "That fits the evidence. Next: what the radar measured and what it can't show.",
  explanationIntro: () => "This is the event and the change NISAR measured.",
  explanationWhat: () => "Start with the measured change in brightness.",
  explanationHow: () => "Compare what radar physics predicts with what this pair shows.",
  explanationLimits: () => "These limits apply to every conclusion in this case.",
  impactIntro: () => "Choose the next step this evidence can support.",
  impactBest: () => "Supported. The map shows where to look, not what to conclude.",
  impactOther: () => "The evidence doesn't support that step. Read why, then try another.",
};

/** Button and label text used across stages. */
export const UI = {
  continue: DIRECTION.nextButton,
  letsExplore: DIRECTION.letsExplore,
  takeChallenge: DIRECTION.startChallenge,
  seeExplanation: DIRECTION.seeExplanation,
  toImpact: DIRECTION.toImpact,
  exploreAnother: "Explore another case",
  backToExplorer: "Return to Earth Explorer",
  hintLabel: "Show a hint",
  hintsDone: "No more hints",
  tryAgain: "Try again",
  stageNames: {
    encounter: "Encounter",
    discovery: "Discovery",
    challenge: "Challenge",
    explanation: "Explanation",
    impact: "Impact",
  },
  stageNamesShort: {
    encounter: "1",
    discovery: "2",
    challenge: "3",
    explanation: "4",
    impact: "5",
  },
  reveal: {
    observed: "What did I observe?",
    detected: "How did NISAR detect it?",
    caveats: "Limitations & caveats",
  },
  loadingFailed: "This case could not be loaded.",
};

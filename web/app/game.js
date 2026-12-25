// Game state: XP, rank, evidence and badges. Saved in this browser only.
// Each award counts once per case, so replaying can't add points. The first score stays.

const STORAGE_KEY = "sarlock.game.v1";

export const XP = { dates: 10, channels: 10, point: 10, mark: 100, deduce: [100, 60, 30, 10], hint: 10, decide: [50, 25, 10], retry: 15 };
export const CASE_MAX = 300; // 10 + 10 + 3 × 10 + 100 + 100 + 50

export const BONUS_XP = { test: 10, verdict: [80, 40, 10], next: [40, 20, 5] };
export const BONUS_MAX = 150; // 3 × 10 + 80 + 40
export const BONUS_ID = "bonus";

// Each rank starts at a share of all the XP there is, so the ladder grows with the number of cases.
const LADDER = [["Cadet", 0], ["Analyst", 0.12], ["Detective", 0.3], ["Senior Detective", 0.55], ["Lead Detective", 0.8]];
export let RANKS = [];
/** Call once the number of cases is known, before anything reads a rank. */
export function setCases(count) {
  const all = count * CASE_MAX + BONUS_MAX;
  RANKS = LADDER.map(([name, share]) => ({ name, from: Math.round((share * all) / 50) * 50 }));
}

export const BADGES = [
  { id: "dates", icon: "fa-clock-rotate-left", name: "Two-pass check", how: "Compare both dates", has: (c) => "dates" in c.xp },
  { id: "channels", icon: "fa-layer-group", name: "Dual channel", how: "View HH and HV", has: (c) => "channels" in c.xp },
  { id: "points", icon: "fa-magnifying-glass", name: "Field inspector", how: "Inspect every clue point", has: (c) => ["hs-1", "hs-2", "hs-3"].every((k) => k in c.xp) },
  { id: "mark", icon: "fa-crosshairs", name: "Sharp eye", how: "Mark the change at 80 XP or more", has: (c) => c.xp.mark >= 80 },
  { id: "deduce", icon: "fa-lightbulb", name: "First call", how: "Right first time, no hints", has: (c) => c.xp.deduce === XP.deduce[0] },
  { id: "decide", icon: "fa-scale-balanced", name: "Sound judgement", how: "Best decision first time", has: (c) => c.xp.decide === XP.decide[0] },
];

const BONUS_BADGES = [
  { id: "honest", icon: "fa-circle-question", name: "Honest call", how: "Say when radar can't tell, first time", has: (c) => c.xp.verdict === BONUS_XP.verdict[0] },
];
const badgeSet = (id) => (id === BONUS_ID ? BONUS_BADGES : BADGES);

let state = read();

function read() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
    if (saved && saved.cases) return saved;
  } catch (err) {
    // Blocked or damaged storage: start fresh.
  }
  return { cases: {} };
}

function save() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch (err) {
    // Progress still holds until the page is closed.
  }
}

function emit(detail = {}) {
  document.dispatchEvent(new CustomEvent("sarlock:game", { detail }));
}

/** Saved record of one case. Use update() to change it. */
export function record(id) {
  if (!state.cases[id]) state.cases[id] = { xp: {}, stage: 0, wrong: [], hints: 0, solved: false };
  return state.cases[id];
}

export function update(id, changes) {
  Object.assign(record(id), changes);
  save();
  emit();
}

/** First-run results win: a replay is practice, though it can still collect what was missed. */
const scored = (id) => ({ ...record(id).xp, ...(record(id).kept || {}).xp });
export const solved = (id) => record(id).solved || Boolean((record(id).kept || {}).solved);
/** The change map stays closed until then. */
export const marked = (id) => "mark" in scored(id);
/** How close the scored marker was in the first run, in percent. Null for a case marked before this was saved. */
export const accuracy = (id) => ("kept" in record(id) && "mark" in record(id).kept.xp ? record(id).kept.accuracy : record(id).accuracy) ?? null;
export const isReplay = (id) => Boolean((record(id).kept || {}).solved);

/** Start a case again from the top. XP, badges and the solved mark stay. */
export function replay(id) {
  const old = record(id);
  const deduced = "deduce" in old.xp;
  state.cases[id] = {
    xp: {}, stage: 0, solved: false,
    // Wrong answers and hints still count until the question has been scored.
    wrong: deduced ? [] : old.wrong,
    hints: deduced ? 0 : old.hints,
    missed: old.solved ? undefined : old.missed,
    kept: { xp: scored(id), solved: solved(id), accuracy: accuracy(id) },
  };
  save();
  emit();
}

export const caseXp = (id) => Object.values(scored(id)).reduce((sum, n) => sum + n, 0);
export const totalXp = () => Object.keys(state.cases).reduce((sum, id) => sum + caseXp(id), 0);
export const solvedCount = () => Object.entries(state.cases).filter(([id]) => id !== BONUS_ID && solved(id)).length;
export const maxXp = (id) => (id === BONUS_ID ? BONUS_MAX : CASE_MAX);
export const badges = (id) => badgeSet(id).map((b) => ({ ...b, earned: b.has({ xp: scored(id) }) }));

export function rank(xp = totalXp()) {
  const index = RANKS.findLastIndex((r) => xp >= r.from);
  return { ...RANKS[index], index, next: RANKS[index + 1] || null };
}

/** Give XP for `key` once. Returns the XP gained, or 0 if it was already scored. */
export function award(id, key, xp, label) {
  const c = record(id);
  if (key in c.xp) return 0;
  const oldRank = rank().index;
  const had = badges(id).filter((b) => b.earned).map((b) => b.id);
  c.xp[key] = xp;
  save();
  if (c.kept && key in c.kept.xp) { emit(); return 0; }
  emit({
    gained: xp,
    label,
    rankUp: rank().index > oldRank ? rank().name : null,
    badges: badges(id).filter((b) => b.earned && !had.includes(b.id)),
  });
  return xp;
}

export function reset() {
  state = { cases: {} };
  save();
  emit({ reset: true });
}

window.addEventListener("storage", (event) => {
  if (event.key !== STORAGE_KEY) return;
  state = read();
  emit();
});

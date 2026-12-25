// Sar on camera: a radar analyst in a headset, drawn in code so the face can move.
//   states: idle, talking, alert, pointing, celebrating, missed
// "talking" needs no call: the mouth follows voice.getSpeech() whenever a line is
// playing, on top of the current state. Browser voices don't share their sound, so the
// mouth shapes come from the letters being spoken or typed.
import { getSpeech } from "../voice/voice.js";

const reduced = matchMedia("(prefers-reduced-motion: reduce)");
const STEP = 78; // ms per mouth shape

// Mouth shapes: [half width, opening]
const SHAPES = [
  [/[mbp]/i, [8.4, 0]],
  [/[fv]/i, [8.6, 1.4]],
  [/[ouw]/i, [5.4, 5.2]],
  [/[a]/i, [8.8, 7.4]],
  [/[ei]/i, [10.2, 3.8]],
  [/[lrhy]/i, [8.2, 4.2]],
  [/[a-z0-9]/i, [8.8, 2.4]],
];
const REST = [9, 0];
const shapeOf = (letter) => (SHAPES.find(([letters]) => letters.test(letter)) || [null, REST])[1];
// How far the corners of the mouth lift, and how far the eyelids rest down (0 open, 1 shut), in each state.
const MOOD = { idle: [2.4, 0], alert: [0.8, 0], pointing: [2, 0], celebrating: [4, 0.24], missed: [-2, 0.12] };
// Sar looks at the visitor. A glance moves the eyes by a pixel at most, never to the edge of the eye.
const GLANCE = [0.9, 0.35];
const BLINK_GAP = 1600; // ms: never two blinks in a row
const between = (low, high) => low + Math.random() * (high - low);

function mouth([half, open], smile) {
  const [x, y] = [81, 107];
  const corner = y - smile * 0.6;
  const top = y - open * 0.34;
  const low = y + smile * 0.55 + open * 0.8;
  const inside = `M${x - half} ${corner}Q${x - half * 0.45} ${top - 0.6} ${x} ${top}Q${x + half * 0.45} ${top - 0.6} ${x + half} ${corner}Q${x} ${low * 2 - corner} ${x - half} ${corner}Z`;
  return { inside, low: `M${x - half * 0.55} ${low + 2.4}Q${x} ${low + 4.6} ${x + half * 0.55} ${low + 2.4}`, teeth: open > 2 ? 1 : 0, teethY: top - 0.4 };
}

const PORTRAIT = `
  <svg viewBox="0 0 160 172" role="img" aria-label="Sar, radar analyst">
    <defs><clipPath id="ID-mouth"><path class="p-inside"/></clipPath><clipPath id="ID-eyes"><path d="M61 81Q68 73 76 81.500Q68.5 87 61 81ZM87 81.500Q95 73 102 81Q94.5 87 87 81.500Z"/></clipPath></defs>
    <path class="p-wall" d="M0 0H160V172H0Z"/><path class="p-wall-2" d="M104 0H160V172H132Z"/>
    <g class="p-body">
      <path class="p-jacket" d="M10 172L16 153C20 143 40 138 60 131L81 148L102 131C122 138 141 143 145 153L151 172Z"/>
      <path class="p-jacket-dark" d="M10 172L16 153C20 143 40 138 60 131L70 172Z"/>
      <path class="p-neck" d="M66 104H96V134L81 148L66 134Z"/><path class="p-neck-dark" d="M66 106L96 106V117C90 125 76 128 66 121Z"/>
      <path class="p-shirt" d="M63 129L81 147L99 129L103 135L82 159L59 135Z"/>
      <path class="p-collar" d="M60 129L56 141L73 158L80 150ZM102 129L106 141L90 158L83 150Z"/>
      <path class="p-seam" d="M81.5 151V172M112 152H132"/><path class="p-patch" d="M113 156H131V166H113Z"/><path class="p-arc" d="M117 163A5 5 0 0 1 127 163"/>
    </g>
    <g class="p-head">
      <path class="p-hair" d="M50 80C42 48 57 23 85 23C109 23 118 43 113 80L106 88H56Z"/>
      <path class="p-ear" d="M110 77C116 74 117 82 115 87C113.5 91 111 93 108.5 92Z"/>
      <path class="p-skin" d="M54 68C54 46 66 38 82 38C99 38 110 47 110 68L109 88C107.5 100 102 110 95 117L88 122.500Q82 125 76 122.500L68 116C60 109 56 99 55 88Z"/>
      <path class="p-shade" d="M54 68C54 52 60 44 68 41C63 56 62.5 72 64 88C65.5 103 71 114 80 123.700Q78 123.5 76 122.500L68 116C60 109 56 99 55 88Z"/>
      <path class="p-light" d="M92 90L106 84C105.5 92 103 99 99 104C95 101 92.5 96 92 90Z"/>
      <path class="p-shade" d="M80 78L75 96.500L80.5 99.500L86 97.500L81.5 96Z"/><path class="p-crease" d="M75.5 97Q81 101 87 97"/>
      <g clip-path="url(#ID-eyes)">
        <path class="p-white" d="M58 70H105V90H58Z"/>
        <g class="p-iris"><circle cx="69" cy="80.2" r="3.7"/><circle cx="94.5" cy="80.2" r="3.7"/><path d="M70 78.200h1.600v1.600h-1.600ZM95.5 78.200h1.600v1.600h-1.600Z"/></g>
        <path class="p-lid" d="M58 64H105V76.500H58Z"/>
      </g>
      <path class="p-lash" d="M60 81.500Q68 73 77 81.500M86 81.500Q95 73 103 81.5"/>
      <path class="p-brow is-left" d="M58.5 73L62 69.500Q69 66.5 77 70.500L76.5 73Q68 70 58.5 73Z"/>
      <path class="p-brow is-right" d="M104.5 73L101 69.500Q94 66.5 86 70.500L86.5 73Q95 70 104.5 73Z"/>
      <path class="p-inside"/><g clip-path="url(#ID-mouth)"><path class="p-teeth"/></g><path class="p-inside p-lips"/><path class="p-low"/>
      <path class="p-hair" d="M51 78C47 50 58 27 85 25C108 24 117 42 112 76L108 80C109 66 106 57 100 51C90 58 74 57 65 50C59 56 57 66 56 80Z"/>
      <path class="p-hair-light" d="M62 45C68 33 80 29 94 31C84 34 74 39 69 48ZM76 49C84 40 95 36 105 42C98 42 90 46 85 52Z"/>
      <path class="p-band" d="M52 74C46 40 60 20 84 20C101 20 112 29 114.5 46"/>
      <path class="p-cup" d="M46 72H54L57 76V94L54 98H46L43 94V76Z"/><path class="p-cup-line" d="M47 78V92"/>
      <path class="p-boom" d="M50 97C52 108 57 113 66 114"/><path class="p-mic" d="M64 111.500H71V116.500H64Z"/>
    </g>
    <g class="p-hand">
      <path class="p-jacket" d="M-13 30H13L16 62H-16Z"/><path class="p-shirt" d="M-12 25H12V31H-12Z"/>
      <path class="p-skin" d="M-10 26V6L-7 1V-24Q-7 -28 -3.5 -28Q0 -28 0 -24V-2H6L11 2V15L8 26Z"/>
      <path class="p-crease" d="M0 -2V7M4.5 -1V8M-10 9L-2 12L5 11"/><path class="p-shade" d="M-10 26V6L-7 1L-5 14L0 26Z"/>
    </g>
  </svg>
  <span class="p-aim" aria-hidden="true"><i class="fa-solid fa-arrow-right"></i></span>
  <span class="p-xp num" aria-hidden="true"></span>`;

let count = 0;

/** close: a tighter crop, for small sizes */
export function createPresenter(host, first = "idle", { close = false } = {}) {
  host.classList.add("presenter");
  host.innerHTML = PORTRAIT.replaceAll("ID-", `p${(count += 1)}-`);
  if (close) host.firstElementChild.setAttribute("viewBox", "14 14 126 130");
  const q = (s) => host.querySelector(s);
  const parts = { inside: host.querySelectorAll(".p-inside"), low: q(".p-low"), teeth: q(".p-teeth"), lid: q(".p-lid"), lash: q(".p-lash") };
  let state = first;
  let now = [...REST, MOOD[first][0]]; // half width, opening, smile
  let goal = REST;
  let frame = 0;
  let lastStep = 0;
  let line = "";
  let at = 0;
  let timer = 0;
  let rest = 0; // timer between small eye movements
  let blinked = 0;
  let look = [0, 0]; // where the state points the eyes, -1 to 1

  function paint() {
    const m = mouth(now, now[2]);
    parts.inside.forEach((el) => el.setAttribute("d", m.inside));
    parts.low.setAttribute("d", m.low);
    parts.teeth.setAttribute("d", `M66 ${m.teethY - 3}H96V${m.teethY + 2.3}H66Z`);
    parts.teeth.style.opacity = m.teeth;
  }

  /** The lids close over the eyes. The eyes themselves never change shape. */
  const lids = (shut) => [{ transform: `translateY(${shut * 9}px)` }, { transform: `scaleY(${1 - shut * 1.35})` }];
  function blink() {
    const time = performance.now();
    if (reduced.matches || time - blinked < BLINK_GAP) return;
    blinked = time;
    const open = lids(MOOD[state][1]);
    const shut = lids(1);
    [parts.lid, parts.lash].forEach((el, i) => el.animate([open[i], { ...shut[i], offset: 0.4 }, { ...shut[i], offset: 0.5 }, open[i]], { duration: 190, easing: "ease-in-out" }));
  }
  function gaze(x, y) {
    host.style.setProperty("--look-x", `${(x * GLANCE[0]).toFixed(2)}px`);
    host.style.setProperty("--look-y", `${(y * GLANCE[1]).toFixed(2)}px`);
  }
  /** Every few seconds: a blink, and sometimes a very small shift of the eyes that comes back. */
  function live() {
    rest = setTimeout(() => {
      if (!reduced.matches && !document.hidden) {
        blink();
        const steady = Math.random() < 0.6;
        gaze(steady ? look[0] : look[0] * 0.7 + between(-0.3, 0.3), look[1]);
      }
      live();
    }, between(2800, 5200));
  }

  /** Runs only while there is something to say, then settles and stops. */
  function tick(time) {
    const speech = getSpeech();
    const talking = Boolean(speech);
    host.classList.toggle("is-talking", talking);
    if (talking && speech.line !== line) { line = speech.line; at = 0; }
    if (talking && time - lastStep > STEP) {
      lastStep = time;
      // Stay close behind the caption, one letter at a time where possible.
      const behind = speech.char - at;
      if (behind > 0) at += Math.max(1, Math.round(behind / 2));
      else at += 1; // the voice is inside a word: keep moving through its letters
      const letter = line[Math.min(line.length - 1, Math.floor(at))] || " ";
      const next = shapeOf(letter);
      goal = next === goal && next !== REST ? [next[0], next[1] * 0.6] : next;
    }
    if (!talking) { goal = REST; line = ""; }
    const target = [...goal, MOOD[state][0]];
    const left = target.reduce((sum, v, i) => sum + Math.abs(v - now[i]), 0);
    now = now.map((v, i) => v + (target[i] - v) * 0.42);
    paint();
    frame = talking || left > 0.05 ? requestAnimationFrame(tick) : 0;
  }
  function wake() {
    if (reduced.matches) { now = [...REST, MOOD[state][0]]; paint(); return; }
    if (!frame) frame = requestAnimationFrame(tick);
  }
  document.addEventListener("sarlock:speech", wake);

  /** aim: degrees for "pointing", 0 is right and 90 is down. Left out, Sar points at the board. */
  function set(next, { aim = null } = {}) {
    state = next;
    host.dataset.state = next;
    host.classList.toggle("has-aim", aim !== null);
    host.style.setProperty("--aim", `${aim ?? 180}deg`);
    // The arrow gives the direction. The eyes only glance that way.
    const angle = ((aim ?? 180) * Math.PI) / 180;
    look = next === "pointing" ? [Math.cos(angle), Math.sin(angle)] : [0, 0];
    gaze(...look);
    [parts.lid, parts.lash].forEach((el, i) => { el.style.transform = lids(MOOD[next][1])[i].transform; });
    blink();
    wake();
  }
  /** Show XP the game has just given. */
  function gain(amount) {
    clearTimeout(timer);
    q(".p-xp").textContent = `+${amount} XP`;
    host.classList.add("has-xp");
    timer = setTimeout(() => host.classList.remove("has-xp"), 1500);
  }
  set(first);
  paint();
  live();
  return {
    set, gain,
    destroy() {
      clearTimeout(timer);
      clearTimeout(rest);
      cancelAnimationFrame(frame);
      document.removeEventListener("sarlock:speech", wake);
    },
  };
}

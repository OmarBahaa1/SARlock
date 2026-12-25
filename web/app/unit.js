// Sar's body: a small orbital radar unit, drawn in code. Its visor shows how it feels.
//   states: idle, curious, scanning, pointing, celebrating, missed
/* The visor's LED faces, drawn inside x 22 to 74 and y 32 to 68. */
const FACES = {
  idle: '<path class="led" d="M35 43H41V57H35ZM55 43H61V57H55Z"/>',
  curious: '<path class="led" d="M33 40H42V58H33Z"/><path class="led" d="M55 47H62V53H55Z"/>',
  scanning: '<path class="led-line" d="M31 44V39H36M60 39H65V44M65 56V61H60M36 61H31V56"/><path class="led unit-scan" d="M46.5 41H49.5V59H46.5Z"/>',
  pointing: '<g class="unit-aim"><path class="led-line" d="M34 41L43 50L34 59M46 41L55 50L46 59"/><path class="led" d="M59 48H63V52H59Z"/></g>',
  celebrating: '<path class="led-line" d="M31 54L38 45L45 54M51 54L58 45L65 54"/>',
  missed: '<path class="led-line" d="M33 45L41 53M41 45L33 53M55 45L63 53M63 45L55 53"/>',
};

export function createUnit(host, state = "idle") {
  host.classList.add("unit");
  host.innerHTML = `
    <svg viewBox="0 0 96 96" role="img" aria-label="Sar">
      <g class="unit-body">
        <path class="unit-wing" d="M1 36H11V64H1ZM85 36H95V64H85ZM1 45.3H11M1 54.7H11M85 45.3H95M85 54.7H95"/>
        <path class="unit-strut" d="M11 50H16M80 50H85M48 22V11"/>
        <path class="unit-dish" d="M38 5Q48 15 58 5"/><path class="unit-tip" d="M46 3H50V7H46Z"/>
        <path class="unit-hull" d="M26 22H70L80 32V68L70 78H26L16 68V32Z"/>
        <path class="unit-edge" d="M26 22L30 28H66L70 22M16 68L23 64M80 68L73 64M38 78L41 85H55L58 78"/>
        <path class="unit-visor" d="M28 32H68L74 38V62L68 68H28L22 62V38Z"/>
        <g class="unit-face"></g>
        <text class="unit-xp num" x="48" y="55.5" text-anchor="middle"></text>
      </g>
    </svg>`;
  const face = host.querySelector(".unit-face");
  const xp = host.querySelector(".unit-xp");
  let timer = 0;

  /** aim: degrees for "pointing", 0 is right and 90 is down. Left out, it points at the board. */
  function set(next, { aim = null } = {}) {
    if (next === "missed") host.classList.remove("has-xp");
    host.dataset.state = next;
    if (aim === null) host.style.removeProperty("--aim");
    else host.style.setProperty("--aim", `${aim}deg`);
    face.innerHTML = `<g>${FACES[next]}</g>`; // new nodes restart the visor's flicker
  }
  /** Show XP the game has just given, then go back to the face. */
  function gain(amount) {
    clearTimeout(timer);
    xp.textContent = `+${amount}`;
    host.classList.add("has-xp");
    timer = setTimeout(() => host.classList.remove("has-xp"), 1500);
  }
  set(state);
  return { set, gain, destroy: () => clearTimeout(timer) };
}

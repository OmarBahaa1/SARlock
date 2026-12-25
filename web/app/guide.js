// The radar guide: how to read a radar image, in four looks. It opens over the map or a case.
// It is read before a case is solved, so every look lists several causes and no picture shows a marked change.
const LOOKS = [
  { image: "smooth", alt: "A black bay beside bright land.", title: "Dark means smooth",
    text: "Calm water acts like a mirror. The radar bounces away and little comes back.",
    causes: "a lake, a flood, wet sand or smooth ice" },
  { image: "rough", alt: "Bright, streaked ice beside darker, smoother ice.", title: "Bright means rough",
    text: "Broken ground throws the radar in all directions, so more of it comes back. Buildings do too.",
    causes: "rubble, fresh lava, cracked ice or a town" },
  { image: "forest", alt: "A bright forest with one large grey patch.", title: "A grey patch in a forest means fewer branches",
    text: "Leaves and branches make a forest bright, most of all in the HV view. Where they are gone, the forest looks greyer.",
    causes: "a fire scar, felling, storm damage or young trees" },
  { image: "change", alt: "Grey fields, with a few red and a few cyan.", title: "Colour shows what changed",
    text: "A change map compares two dates. <b class=\"is-red\">Red</b> got darker, <b class=\"is-cyan\">cyan</b> got brighter, and grey stayed about the same.",
    causes: "anything that made the ground smoother or rougher" },
];

let dialog = null;

function open() {
  if (!dialog) {
    dialog = document.createElement("dialog");
    dialog.className = "sheet guide";
    dialog.setAttribute("aria-labelledby", "guide-title");
    dialog.innerHTML = `
      <div class="sheet-head"><h2 id="guide-title">Radar guide</h2><button type="button" class="tool-btn" data-close>Close</button></div>
      <div class="sheet-body">
        <p>Radar doesn't take a photo. It sends a signal down and measures how much comes back.</p>
        <ul class="looks">${LOOKS.map((l) => `
          <li><img src="assets/guide/${l.image}.webp" alt="${l.alt}">
            <div><h3>${l.title}</h3><p>${l.text}</p><p class="look-causes">Could be ${l.causes}.</p></div></li>`).join("")}</ul>
        <p>One look can have several causes. Check the shape, the place, and both HH and HV before you decide.</p>
        <p class="note">All four pictures are real NISAR images.</p>
      </div>`;
    dialog.addEventListener("click", (event) => {
      if (event.target === dialog || event.target.closest("[data-close]")) dialog.close();
    });
    document.body.append(dialog);
  }
  dialog.showModal();
  dialog.scrollTop = 0;
}

document.addEventListener("click", (event) => {
  if (event.target.closest("[data-guide]")) open();
});

/** The button that opens it. The label can fold away where space is short; the name stays. */
export const guideButton = () => `<button type="button" class="tool-btn guide-btn" data-guide data-sound="click" aria-haspopup="dialog" aria-label="Radar guide"><i class="fa-solid fa-book-open" aria-hidden="true"></i><span>Radar guide</span></button>`;

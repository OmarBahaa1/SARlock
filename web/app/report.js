// The case report: one picture and a short text about a solved case, to post or pass on.
// Every number comes from the case data; the result is the visitor's own first score.
import * as game from "./game.js";
import { asset, coordinates, loadCase } from "./data.js";
import { escapeHtml } from "./format.js";
import { sfx } from "./sound.js";

const W = 1200;
const H = 1500; // 4:5, the tallest a feed shows whole
const M = 64;
const IMG = (W - 2 * M - 16) / 2;
const DAY = 86400000;
const QUALITY = { BETA: "BETA data, not fully calibrated", PROVISIONAL: "PROVISIONAL data, only partly validated" };

const area = (n) => n.toFixed(n >= 10 ? 1 : 2);
const minus = (text) => String(text).replace(/-(?=\d)/g, "\u2212");

/** Everything the report says, in one place, so the picture and the text can't disagree. */
function facts({ entry, data, brief, stage }) {
  const discovery = stage("discovery");
  const { before, after } = discovery.slider_comparison;
  const zone = discovery.change_zone;
  const channels = zone.channels || ["HH", "HV"];
  const [reading] = brief.explanation.readings;
  return {
    entry,
    event: stage("explanation").reveal.event_label,
    at: coordinates(entry),
    before, after,
    days: Math.round((new Date(after.date) - new Date(before.date)) / DAY),
    km: zone.scene_km,
    area: `${area(zone.area.km2)} km²`,
    range: `${area(zone.area.low_km2)} to ${area(zone.area.high_km2)} km²`,
    rule: `${channels.join(" and ")} ${channels.length > 1 ? "both " : ""}${zone.direction === "darker" ? "fell" : "rose"} by at least ${zone.area.threshold_db} dB`,
    limit: brief.explanation.area_limit,
    channel: brief.explanation.readings_label.split(" ")[0],
    reading: { label: reading.label, change: `${minus(reading.change)} dB`, from: `${minus(reading.before)} to ${minus(reading.after)} dB` },
    spot: discovery.hotspots.find((p) => p.id === reading.point),
    takeaway: brief.report.takeaway,
    quality: QUALITY[(data.caveat.match(/BETA|PROVISIONAL/) || [])[0]] || "",
    xp: `${game.caseXp(entry.id)} / ${game.CASE_MAX} XP`,
    accuracy: game.accuracy(entry.id),
    link: `${location.origin}${location.pathname}#case/${entry.id}`,
  };
}

const brieftext = (f) => `${f.event}: ${f.entry.title}
${f.at}

NISAR radar passes: ${f.before.date} and ${f.after.date} (${f.days} days apart)
Measured: ${f.area} where ${f.rule}. Other reasonable rules give ${f.range}. ${f.limit}
Main reading: ${f.channel} ${f.reading.change} (${f.reading.label})
Why radar caught it: ${f.takeaway}

My result: ${f.xp}${f.accuracy === null ? "" : `, ${f.accuracy}% marking accuracy`}

Data: NISAR L2 GCOV, NASA/ISRO, via ASF DAAC. ${f.quality ? `${f.quality}. ` : ""}Not endorsed by NASA or ISRO, and not for emergency decisions.
Try the case: ${f.link}`;

// ---------- the picture ----------

const load = (src) => new Promise((done, fail) => {
  const img = new Image();
  img.onload = () => done(img);
  img.onerror = () => fail(new Error(src));
  img.src = src;
});

async function draw(f, styles) {
  const color = (name) => styles.getPropertyValue(name).trim();
  const sans = (size, weight = 400) => `${weight} ${size}px ${color("--font")}`;
  const mono = (size) => `400 ${size}px ${color("--font-mono")}`;
  const [first, second, logo] = await Promise.all([
    load(asset(f.entry, f.before.images[f.channel])), load(asset(f.entry, f.after.images[f.channel])), load("assets/images/mark.svg"),
    // A canvas doesn't wait for web fonts. Without them it falls back to the system font.
    ...[sans(40), sans(40, 500), sans(40, 600), mono(40)].map((font) => document.fonts.load(font).catch(() => {})),
  ]);
  const canvas = Object.assign(document.createElement("canvas"), { width: W, height: H });
  const c = canvas.getContext("2d");
  c.textBaseline = "alphabetic";

  function text(value, x, y, font, fill = "--body", { align = "left", tight = 0 } = {}) {
    c.font = font;
    c.fillStyle = color(fill);
    c.textAlign = align;
    if ("letterSpacing" in c) c.letterSpacing = `${tight}px`;
    c.fillText(value, x, y);
    const { width } = c.measureText(value);
    return width;
  }
  /** Largest size, from `size` down, at which the text fits one line. */
  function fit(value, width, size, make) {
    let now = size;
    for (c.font = make(now); c.measureText(value).width > width && now > 20; c.font = make(now)) now -= 1;
    return make(now);
  }
  function wrap(value, x, y, width, line, font, fill) {
    c.font = font;
    if ("letterSpacing" in c) c.letterSpacing = "0px";
    const lines = [""];
    value.split(" ").forEach((word) => {
      const next = `${lines.at(-1)} ${word}`.trim();
      if (c.measureText(next).width > width) lines.push(word);
      else lines[lines.length - 1] = next;
    });
    lines.forEach((l, i) => text(l, x, y + i * line, font, fill));
    return y + lines.length * line;
  }
  const rule = (y) => { c.fillStyle = color("--line-strong"); c.fillRect(M, y, W - 2 * M, 1); };

  c.fillStyle = color("--bg");
  c.fillRect(0, 0, W, H);

  c.drawImage(logo, M, 48, 48, 48);
  text("SARlock", M + 62, 82, sans(30, 600), "--text");
  text("Case solved with NISAR radar", W - M, 82, sans(24), "--body", { align: "right" });

  c.fillStyle = color("--case");
  c.fillRect(M, 138, 8, 168);
  const inner = W - 2 * M - 32;
  text(f.event, M + 32, 200, fit(f.event, inner, 80, (s) => sans(s, 500)), "--text", { tight: -2 });
  text(f.entry.title, M + 32, 252, fit(f.entry.title, inner, 34, (s) => sans(s)), "--text");
  text(`${f.at}   ${f.days} days apart`, M + 32, 298, mono(24), "--body");

  // The two passes, exactly as the case shows them. The square marks the main reading.
  const top = 344;
  [[first, f.before.date, M], [second, f.after.date, M + IMG + 16]].forEach(([img, date, x]) => {
    c.drawImage(img, x, top, IMG, IMG);
    c.strokeStyle = color("--line-strong");
    c.strokeRect(x + 0.5, top + 0.5, IMG - 1, IMG - 1);
    c.font = mono(24);
    if ("letterSpacing" in c) c.letterSpacing = "0px";
    const tag = `${date} ${f.channel}`;
    c.fillStyle = color("--panel-solid");
    c.fillRect(x + 14, top + 14, c.measureText(tag).width + 24, 42);
    text(tag, x + 26, top + 43, mono(24), "--text");
    const [px, py] = [x + (IMG * f.spot.x) / 100, top + (IMG * f.spot.y) / 100];
    [[8, "--bg"], [4, "--case"]].forEach(([width, stroke]) => {
      c.lineWidth = width;
      c.strokeStyle = color(stroke);
      c.strokeRect(px - 24, py - 24, 48, 48);
    });
    c.lineWidth = 1;
  });
  const km = f.km >= 25 ? 5 : 3;
  const bar = (IMG * km) / f.km;
  c.fillStyle = color("--panel-solid");
  c.fillRect(M + 14, top + IMG - 58, bar + 20, 44);
  text(`${km} km`, M + 24 + bar / 2, top + IMG - 30, mono(22), "--text", { align: "center" });
  c.fillStyle = color("--text");
  c.fillRect(M + 24, top + IMG - 22, bar, 4);

  let y = top + IMG + 36;
  text(`Brighter means a stronger radar echo. The square is the main reading: ${f.reading.label.toLowerCase()}.`, M, y, sans(23), "--body");
  y += 30;
  rule(y);

  const columns = [
    [f.area, "of ground changed", `${f.range} by other rules`],
    [f.reading.change, `${f.channel} at the square`, f.reading.from],
    [f.xp, "my score", f.accuracy === null ? "" : `${f.accuracy}% marking accuracy`],
  ];
  const col = (W - 2 * M) / 3;
  columns.forEach(([value, label, small], i) => {
    const x = M + i * col;
    text(value, x, y + 72, fit(value, col - 30, 48, mono), "--text", { tight: -2 });
    text(label, x, y + 110, sans(25), "--text");
    text(small, x, y + 146, fit(small, col - 24, 21, (s) => sans(s)), "--body");
  });
  y += 176;
  rule(y);

  text("Why radar caught it", M, y + 50, sans(24), "--body");
  y = wrap(f.takeaway, M, y + 98, W - 2 * M, 46, sans(35, 500), "--text");
  wrap(`Changed ground is where ${f.rule}. ${f.limit}`, M, y + 6, W - 2 * M, 31, sans(22), "--body");

  text("NISAR L2 GCOV data: NASA/ISRO, via ASF DAAC. " + (f.quality ? `${f.quality}.` : ""), M, H - 74, sans(20), "--muted");
  text("Independent project. Not endorsed by NASA or ISRO, and not for emergency decisions.", M, H - 44, sans(20), "--muted");

  return new Promise((done, fail) => canvas.toBlob((blob) => (blob ? done(blob) : fail(new Error("no image"))), "image/png"));
}

// ---------- the dialog ----------

export async function openReport(entry) {
  const dialog = document.createElement("dialog");
  dialog.className = "sheet report is-solved"; // a report is only offered for a solved case, so its colour can show
  dialog.dataset.case = entry.id;
  dialog.setAttribute("aria-labelledby", "report-title");
  dialog.innerHTML = `
    <div class="sheet-head"><h2 id="report-title">Case report</h2><button type="button" class="tool-btn" data-close>Close</button></div>
    <div class="sheet-body">
      <div class="report-card"><p role="status">Making the picture…</p></div>
      <div class="report-side">
        <div class="actions">
          <button type="button" class="btn btn-primary" data-save data-sound="none" disabled>Download picture</button>
          <button type="button" class="btn" data-copy data-sound="none" disabled>Copy text</button>
          <button type="button" class="btn" data-share data-sound="none" hidden>Share…</button>
        </div>
        <p class="report-said" role="status"></p>
        <label for="report-text">Text to post with it</label>
        <textarea id="report-text" readonly rows="12"></textarea>
      </div>
    </div>`;
  document.body.append(dialog);
  dialog.showModal();
  const q = (s) => dialog.querySelector(s);
  const say = (message) => { q(".report-said").textContent = message; };
  let url = "";
  dialog.addEventListener("close", () => { URL.revokeObjectURL(url); dialog.remove(); });
  dialog.addEventListener("click", (event) => { if (event.target === dialog || event.target.closest("[data-close]")) dialog.close(); });

  let words = "";
  try {
    const f = facts(await loadCase(entry));
    words = brieftext(f);
    q("textarea").value = words;
    q("[data-copy]").disabled = false;
    const blob = await draw(f, getComputedStyle(dialog));
    if (!dialog.open) return;
    url = URL.createObjectURL(blob);
    const name = `sarlock-${entry.id}-${f.event.toLowerCase().replace(/[^a-z]+/g, "-")}.png`;
    const file = new File([blob], name, { type: "image/png" });
    q(".report-card").innerHTML = `<img src="${url}" width="${W}" height="${H}" alt="${escapeHtml(`Case report. ${f.event}, ${f.entry.title}. ${f.area} of ground changed. ${f.takeaway}`)}">`;
    q("[data-save]").disabled = false;
    q("[data-save]").onclick = () => {
      Object.assign(document.createElement("a"), { href: url, download: name }).click();
      sfx("success");
      say("Picture saved to your downloads.");
    };
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      q("[data-share]").hidden = false;
      q("[data-share]").onclick = () => navigator.share({ files: [file], text: words }).catch(() => {}); // closing the share panel isn't an error
    }
  } catch (err) {
    if (dialog.open) q(".report-card").innerHTML = `<p role="status">The picture couldn't be made. ${words ? "You can still copy the text." : "Check your connection, then try again."}</p>`;
  }
  q("[data-copy]").onclick = async () => {
    try {
      await navigator.clipboard.writeText(words);
      sfx("success");
      say("Text copied.");
    } catch (err) {
      q("textarea").select();
      say("Copying is blocked here. The text is selected, so you can copy it yourself.");
    }
  };
}

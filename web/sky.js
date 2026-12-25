// Deep-space backdrop: two star layers drawn once, then moved only by the
// compositor (a CSS transform), so it costs almost nothing while it runs.
// The far layer stays still and the near one drifts, which gives depth.

const TILE = 1024;

function starTile(count, minSize, maxSize, maxAlpha) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = TILE;
  const g = canvas.getContext("2d");
  for (let i = 0; i < count; i++) {
    // Most stars are faint and small, a few stand out.
    const weight = Math.random() ** 3;
    const size = minSize + (maxSize - minSize) * weight;
    g.globalAlpha = 0.15 + (maxAlpha - 0.15) * weight;
    g.fillStyle = Math.random() < 0.15 ? "#ffe6c4" : "#e8eef6";
    g.beginPath();
    // Kept off the edges so no star is cut where tiles meet.
    g.arc(4 + Math.random() * (TILE - 8), 4 + Math.random() * (TILE - 8), size, 0, Math.PI * 2);
    g.fill();
  }
  return new Promise((resolve) => canvas.toBlob((blob) => resolve(URL.createObjectURL(blob))));
}

const sky = document.createElement("div");
sky.className = "sky";
sky.setAttribute("aria-hidden", "true");
sky.innerHTML = "<div></div><div></div>";
document.body.prepend(sky);

const [far, near] = sky.children;
starTile(420, 0.4, 0.9, 0.55).then((url) => { far.style.backgroundImage = `url(${url})`; });
starTile(70, 0.6, 1.5, 0.9).then((url) => { near.style.backgroundImage = `url(${url})`; });

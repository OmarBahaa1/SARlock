// Case data. Everything on screen comes from web/data/, nothing is case-specific here.
const ROOT = "data/";
const cache = new Map();

async function json(path) {
  const response = await fetch(ROOT + path, { cache: "no-cache" });
  if (!response.ok) throw new Error(`${path} (HTTP ${response.status})`);
  return response.json();
}

export const asset = (entry, file) => `${ROOT}${entry.folder}/${file}`;

/** Load one case: { entry, case, brief, stage(name) }. */
export function loadCase(entry) {
  if (!cache.has(entry.id)) {
    const request = Promise.all([json(entry.json_file), json(`${entry.folder}/brief.json`)])
      .then(([data, brief]) => ({
        entry,
        data,
        brief,
        stage: (name) => data.experiences.find((e) => e.stage === name),
      }));
    request.catch(() => cache.delete(entry.id)); // allow another try
    cache.set(entry.id, request);
  }
  return cache.get(entry.id);
}

/** { cases, bonus } */
export const loadIndex = () => json("index.json");
export const loadBonus = (bonus) => json(bonus.json_file);

export const longitude = (lng) => `${Math.abs(lng).toFixed(2)}° ${lng < 0 ? "W" : "E"}`;
/** "24.53° S, 32.98° E" */
export function coordinates({ lat, lng }) {
  return `${Math.abs(lat).toFixed(2)}° ${lat < 0 ? "S" : "N"}, ${longitude(lng)}`;
}

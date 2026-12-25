// The Earth under the cases: OpenStreetMap vector tiles and real terrain, drawn in our own colours.
// Mountain and volcano names are left out on purpose: they would give a case away.
const FONT = "JetBrains Mono";
const token = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

/** Meridians and parallels every `step` degrees, each with its name. */
function graticule(step, skip = 0) {
  const lines = [];
  const add = (name, coordinates) => lines.push({ type: "Feature", properties: { name }, geometry: { type: "LineString", coordinates } });
  const side = (v, plus, minus) => `${Math.abs(v)}°${v % 180 ? ` ${v < 0 ? minus : plus}` : ""}`;
  for (let lng = -180; lng < 180; lng += step) {
    if (!skip || lng % skip) add(side(lng, "E", "W"), Array.from({ length: 33 }, (_, i) => [lng, -80 + i * 5]));
  }
  for (let lat = -80; lat <= 80; lat += step) {
    if (!skip || lat % skip) add(side(lat, "N", "S"), Array.from({ length: 73 }, (_, i) => [-180 + i * 5, lat]));
  }
  return { type: "geojson", data: { type: "FeatureCollection", features: lines } };
}

export function basemap() {
  const [land, sea, wood, ice, town, road, border, body, muted, line, bg, high] = ["--map-land", "--map-sea", "--map-wood", "--map-ice", "--map-town", "--map-road", "--map-border", "--body", "--muted", "--line", "--bg", "--map-relief"].map(token);
  const osm = (id, type, layer, rest) => ({ id, type, source: "osm", "source-layer": layer, ...rest });
  const name = ["coalesce", ["get", "name_en"], ["get", "name:latin"], ["get", "name"]];
  const label = (id, layer, filter, size, { color = body, layout = {}, paint = {}, ...rest } = {}) => osm(id, "symbol", layer, {
    filter,
    layout: { "text-field": name, "text-font": [FONT], "text-size": size, "text-max-width": 9, "text-padding": 8, "symbol-sort-key": ["coalesce", ["get", "rank"], 20], ...layout },
    paint: { "text-color": color, "text-halo-color": bg, "text-halo-width": 1.4, ...paint },
    ...rest,
  });
  // Close up, town names sit on a plate, so they stay readable over a radar image.
  const plate = { "icon-image": "plate", "icon-text-fit": "both", "icon-text-fit-padding": [3, 6, 3, 6] };
  const zoomed = (...stops) => ["interpolate", ["linear"], ["zoom"], ...stops];
  const grid = (id, source, rest) => [
    { id, type: "line", source, paint: { "line-color": line, "line-width": 1 }, ...rest },
    { id: `${id}-names`, type: "symbol", source, layout: { "symbol-placement": "line", "symbol-spacing": 420, "text-field": ["get", "name"], "text-font": [FONT], "text-size": 11, "text-padding": 12 }, paint: { "text-color": muted, "text-halo-color": bg, "text-halo-width": 1.4 }, ...rest },
  ];
  const [wide, wideNames] = grid("grid-30", "grid30", {});
  const [mid, midNames] = grid("grid-10", "grid10", { minzoom: 3 });
  return {
    version: 8,
    projection: { type: "globe" },
    "font-faces": { [FONT]: "https://cdn.jsdelivr.net/npm/@fontsource/jetbrains-mono@5.2.8/files/jetbrains-mono-latin-400-normal.woff2" },
    sources: {
      osm: { type: "vector", url: "https://tiles.openfreemap.org/planet" },
      terrain: { type: "raster-dem", tiles: ["https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png"], encoding: "terrarium", tileSize: 512, /* a quarter of the downloads: relief is only a backdrop */ maxzoom: 12, attribution: '<a href="https://github.com/tilezen/joerd/blob/master/docs/attribution.md" target="_blank" rel="noopener">Terrain Tiles</a>' },
      grid30: graticule(30),
      grid10: graticule(10, 30),
    },
    layers: [
      { id: "land", type: "background", paint: { "background-color": land } },
      osm("wood", "fill", "landcover", { filter: ["in", ["get", "class"], ["literal", ["wood", "grass", "wetland"]]], paint: { "fill-color": wood, "fill-opacity": 0.6 } }),
      osm("ice", "fill", "landcover", { filter: ["==", ["get", "class"], "ice"], paint: { "fill-color": ice } }),
      osm("town-area", "fill", "landuse", { filter: ["==", ["get", "class"], "residential"], paint: { "fill-color": town } }),
      { id: "relief", type: "hillshade", source: "terrain", paint: { "hillshade-shadow-color": bg, "hillshade-highlight-color": high, "hillshade-accent-color": sea, "hillshade-exaggeration": zoomed(0, 0.75, 6, 0.5, 11, 0.35) } },
      osm("water", "fill", "water", { paint: { "fill-color": sea } }),
      osm("river", "line", "waterway", { minzoom: 6, paint: { "line-color": sea, "line-width": zoomed(6, 0.8, 12, 3) } }),
      osm("road", "line", "transportation", { minzoom: 5, filter: ["in", ["get", "class"], ["literal", ["motorway", "trunk", "primary", "secondary"]]], paint: { "line-color": road, "line-width": zoomed(5, 0.4, 12, 2) } }),
      wide, mid,
      osm("region-border", "line", "boundary", { minzoom: 4, filter: ["all", ["==", ["get", "admin_level"], 4], ["!=", ["get", "maritime"], 1]], paint: { "line-color": border, "line-width": 0.6, "line-dasharray": [3, 3] } }),
      osm("border", "line", "boundary", { filter: ["all", ["==", ["get", "admin_level"], 2], ["!=", ["get", "maritime"], 1], ["!=", ["get", "disputed"], 1]], paint: { "line-color": border, "line-width": zoomed(0, 0.6, 6, 1.4) } }),
      osm("border-disputed", "line", "boundary", { filter: ["all", ["==", ["get", "admin_level"], 2], ["!=", ["get", "maritime"], 1], ["==", ["get", "disputed"], 1]], paint: { "line-color": border, "line-width": 0.8, "line-dasharray": [2, 3] } }),
      wideNames, midNames,
      label("sea-name", "water_name", ["in", ["get", "class"], ["literal", ["ocean", "sea"]]], 11, { color: muted, maxzoom: 9 }),
      label("town-name", "place", ["in", ["get", "class"], ["literal", ["town", "village"]]], 12, { minzoom: 7, layout: plate }),
      label("region-name", "place", ["==", ["get", "class"], "state"], 11, { color: muted, minzoom: 4.5, maxzoom: 8 }),
      label("city-name", "place", ["all", ["==", ["get", "class"], "city"], ["<=", ["coalesce", ["get", "rank"], 20], ["step", ["zoom"], 2, 4, 5, 5.5, 20]]], 12, { minzoom: 3 }),
      label("country-name", "place", ["==", ["get", "class"], "country"], zoomed(0, 11, 5, 14), { maxzoom: 7, layout: { "text-letter-spacing": 0.04 } }),
    ],
  };
}

/** The plate behind town names: one flat colour, stretched to fit. */
export function plateImage() {
  const canvas = new OffscreenCanvas(4, 4);
  const g = canvas.getContext("2d");
  g.fillStyle = token("--scrim");
  g.fillRect(0, 0, 4, 4);
  return g.getImageData(0, 0, 4, 4);
}
export { FONT, token };

// The Earth as line art, from the same land outlines as the flat map.
//   globe: { x, y, r, lat, lng }, the centre and radius of the drawing and the place it faces
import { LAND } from "./land.js";

/** Longitude and latitude to [x, y, visible]. Far-side points sit on the rim. */
export function project(globe, lng, lat) {
  const rad = Math.PI / 180;
  const [a, b, c] = [(lng - globe.lng) * rad, lat * rad, globe.lat * rad];
  let x = Math.cos(b) * Math.sin(a);
  let y = Math.cos(c) * Math.sin(b) - Math.sin(c) * Math.cos(b) * Math.cos(a);
  const visible = Math.sin(c) * Math.sin(b) + Math.cos(c) * Math.cos(b) * Math.cos(a) > 0;
  if (!visible) {
    const size = Math.hypot(x, y) || 1;
    x /= size;
    y /= size;
  }
  return [globe.x + x * globe.r, globe.y - y * globe.r, visible];
}

const line = (points) => points.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`).join("");
const steps = (from, to, by) => Array.from({ length: (to - from) / by + 1 }, (_, i) => from + i * by);

/** SVG path data: { land, grid }. */
export function globePaths(globe, spacing = 20) {
  const at = (lng, lat) => project(globe, lng, lat);
  const land = LAND.split("M").filter(Boolean).map((shape) => {
    const points = shape.replace("Z", "").split("L").map((p) => {
      const [x, y] = p.split(",").map(Number);
      return at(x - 180, 90 - y);
    });
    return points.some((p) => p[2]) ? `${line(points)}Z` : "";
  }).join("");
  // Start on the far side, so the visible part of each line is one piece.
  const near = (points) => line(points.filter((p) => p[2]));
  const grid = steps(-60, 60, spacing).map((lat) => near(steps(globe.lng - 180, globe.lng + 180, 4).map((lng) => at(lng, lat))))
    .concat(steps(-180, 180 - spacing, spacing).map((lng) => near(steps(-90, 90, 3).map((lat) => at(lng, lat))))).join("");
  return { land, grid };
}

// Text helpers for the story stages.

/** Escape text from the case data before it goes into a template. */
export function escapeHtml(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

const SIZE = String.raw`\d+(?:\.\d+)?(?: ?(?:km|m))? ?× ?\d+(?:\.\d+)?(?: ?(?:km|px|m)\b)?`;
const VALUE = String.raw`[-+]?\d+(?:\.\d+)? ?(?:dB|km²|km|px|cm|m)\b`;
const SIGNED = String.raw`[-+]\d+\.\d+`;
const ISO_DATE = String.raw`\d{4}-\d{2}-\d{2}`;
const MEASUREMENT = new RegExp(`(?<![\\w.-])(?:${ISO_DATE}|${SIZE}|${VALUE}|${SIGNED})`, "g");

/**
 * Escape text and set its measurements (dB, km, m, px) and ISO dates in tabular
 * numerals, with a real minus sign. Use for visible text, not for attributes.
 */
export function formatData(value) {
  return escapeHtml(value).replace(MEASUREMENT, (match) =>
    `<span class="num">${match.replace(/^-/, "\u2212")}</span>`);
}

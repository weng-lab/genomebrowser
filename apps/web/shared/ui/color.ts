/**
 * The colors a color row offers, in its order, with the names it announces: a gray, then
 * seven hues dark enough for white text and to show on the tracks.
 */
export const swatchColors = [
  { name: "Gray", color: "#55585e" },
  { name: "Blue", color: "#1f6fe5" },
  { name: "Red", color: "#c8362b" },
  { name: "Orange", color: "#a8561c" },
  { name: "Green", color: "#2e7d32" },
  { name: "Crimson", color: "#b3264f" },
  { name: "Purple", color: "#7b3fc4" },
  { name: "Teal", color: "#21737a" },
];

/** Whether a string is a six-digit `#RRGGBB` hex color safe to pass to MUI color helpers. */
export const isHexColor = (value: string) => /^#[0-9a-f]{6}$/i.test(value);

/** A typed hex color, with or without #, in three or six digits, as lowercase #rrggbb. */
export function readHex(text: string) {
  const match = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(text.trim());
  if (!match) return undefined;
  // Three digits double each one: #abc is #aabbcc.
  const digits = match[1].length === 3 ? match[1].replace(/./g, "$&$&") : match[1];
  return `#${digits.toLowerCase()}`;
}

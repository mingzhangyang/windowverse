// The words a writer hid in their letter, drawn on this device in the site's
// own font, for the wall or the table of one room (docs/KEEPSAKES.md).
import { BUNDLED_FAMILY, loadBundledGlyphs } from "../../../glyph/bundledFont";
import { segmentGraphemes } from "../../../glyph/glyph";
import { distances } from "./distance";
import { SHEET } from "./sheet";

/** How a city writes: on the wall, in neon, on paper, on a light box, on slate. */
export const MEDIA = ["paint", "neon", "paper", "lightbox", "slate"] as const;
export type Medium = (typeof MEDIA)[number];
/** The colour of plain letters; an emoji keeps its own. */
const INK: Record<Medium, string> = { paint: "#c9261f", neon: "#ff5aa8", paper: "#221e1e", lightbox: "#c2201c", slate: "#f0eee2" };

/** Their place under the inscriptions of the sheet, in texels, and how much of
 *  a window's width all of it takes. */
export const WORDS = { width: SHEET.width, height: 136, span: .87 } as const;
const MARGIN = SHEET.spread + 1, LEADING = 1.14, LARGEST = 92;

/** What may not be torn apart: Latin words and numbers. Everything else is a
 *  piece of its own; a space belongs to nobody. */
function pieces(text: string): { text: string; gap: boolean }[] {
  const out: { text: string; gap: boolean }[] = [];
  let gap = false;
  for (const g of segmentGraphemes(text)) {
    if (/^\s+$/u.test(g)) { gap = true; continue; }
    const last = out[out.length - 1];
    // No line begins with a comma or a closing bracket.
    if (last && !gap && /^[\p{Pe}\p{Pf}，。、！？；：…·~～]/u.test(g)) last.text += g;
    else if (last && !gap && /^[\p{Script=Latin}\p{N}.,'’!?:&/+-]+$/u.test(g) && /[\p{Script=Latin}\p{N}.,'’&/+-]$/u.test(last.text)) last.text += g;
    else out.push({ text: g, gap });
    gap = false;
  }
  return out;
}

/** The lines that let the letters be largest, and their size in texels.
 *  `measure`: a line's width at size 1. */
export function layout(text: string, measure: (line: string) => number): { lines: string[]; size: number } {
  const all = pieces(text), W = WORDS.width - 2 * MARGIN, H = WORDS.height - 2 * MARGIN;
  let best = { lines: [text.trim()], size: 0 }, score = 0;
  const line = (from: number, to: number) => all.slice(from, to).map((p, i) => (i && p.gap ? " " : "") + p.text).join("");
  const attempt = (cuts: number[]) => {
    const ends = [0, ...cuts, all.length], lines = ends.slice(1).map((to, i) => line(ends[i]!, to));
    const size = Math.min(LARGEST, W / Math.max(...lines.map(measure)), H / (lines.length * LEADING));
    // Rather a little smaller than broken where the writer left no space.
    const worth = size * cuts.reduce((k, at) => k * (all[at]!.gap ? .97 : .82), 1);
    if (worth > score) { score = worth; best = { lines, size }; }
  };
  attempt([]);
  for (let i = 1; i < all.length; i++) { attempt([i]); for (let j = i + 1; j < all.length; j++) attempt([i, j]); }
  return best;
}

/** `texels`: RGBA, the colour to write in and the distance to the outline.
 *  `half`: half the space they take, in window widths. */
export interface Words { texels: Uint8Array; half: readonly [number, number] }
const drawn = new Map<string, Words>();
const name = (text: string, medium: Medium) => `${medium}|${text}`;
export const wordsOf = (text: string | undefined, medium: Medium): Words | null => text ? drawn.get(name(text, medium)) ?? null : null;

/** Draw them before the show is built. Without a DOM, or if anything fails,
 *  the room stays as it is without them. */
export async function prepareWords(text: string | undefined, medium: Medium): Promise<void> {
  if (!text?.trim() || typeof document === "undefined" || drawn.has(name(text, medium))) return;
  await loadBundledGlyphs(text);
  const { width: w, height: h } = WORDS, fine = 2, W = w * fine, H = h * fine;
  const canvas = Object.assign(document.createElement("canvas"), { width: W, height: H });
  const g = canvas.getContext("2d", { willReadFrequently: true });
  if (!g) return;
  const font = (size: number) => `700 ${size}px "${BUNDLED_FAMILY}",sans-serif`;
  g.font = font(100);
  const { lines, size } = layout(text, (line) => g.measureText(line).width / 100);
  g.font = font(size * fine);
  g.fillStyle = INK[medium];
  g.textAlign = "center";
  g.textBaseline = "alphabetic";
  lines.forEach((line, i) => g.fillText(line, W / 2, H / 2 + size * fine * ((i - (lines.length - 1) / 2) * LEADING + .37)));
  const { data } = g.getImageData(0, 0, W, H);
  const on = new Uint8Array(W * H), off = new Uint8Array(W * H);
  for (let i = 0; i < on.length; i++) off[i] = 1 - (on[i] = Number(data[4 * i + 3]! > 127));
  const out = distances(on, W, H), into = distances(off, W, H), texels = new Uint8Array(w * h * 4);
  const plain = [1, 3, 5].map((at) => parseInt(INK[medium].slice(at, at + 2), 16));
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let d = 0, sum = 0;
    const colour = [0, 0, 0];
    for (let k = 0; k < fine * fine; k++) {
      const i = (y * fine + (k >> 1)) * W + x * fine + (k & 1), a = data[4 * i + 3]!;
      d += (Math.sqrt(into[i]!) - Math.sqrt(out[i]!)) / fine ** 3;
      sum += a;
      for (let c = 0; c < 3; c++) colour[c]! += data[4 * i + c]! * a;
    }
    const at = 4 * (y * w + x);
    for (let c = 0; c < 3; c++) texels[at + c] = sum ? colour[c]! / sum : plain[c]!;
    texels[at + 3] = 255 * Math.max(0, Math.min(1, .5 + d / (2 * SHEET.spread)));
  }
  if (drawn.size > 7) drawn.delete(drawn.keys().next().value!);
  const unit = WORDS.span / w, wide = Math.max(...lines.map((line) => g.measureText(line).width)) / fine;
  drawn.set(name(text, medium), { texels, half: [wide / 2 * unit, size * (lines.length * LEADING - .1) / 2 * unit] });
}

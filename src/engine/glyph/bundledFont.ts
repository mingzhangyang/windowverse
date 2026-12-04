// Bundled glyph font (share links without glyph snapshots).
//
// Glyphs used to be drawn with whatever system font the device has (PingFang,
// Microsoft YaHei, Noto…), so a share link had to carry the sender's
// rasterized glyphs for the recipient to see the same thing. The site now
// ships one font — Noto Sans SC Bold, SIL OFL 1.1, served from /fonts/ in
// unicode-range slices so a show only downloads the slices its text needs —
// and draws with it first. Sender and recipient rasterize the same outlines,
// so a covered character needs no snapshot in the link. Characters outside
// the font (emoji, rare CJK) still fall back to system fonts and still get
// a snapshot.

import { BUNDLED_FONT_DIR, BUNDLED_FONT_FILE, BUNDLED_FONT_SLICES } from "./bundledFontData";

export const BUNDLED_FAMILY = "SkyLetter Sans";
/** CSS font shorthand the canvas glyph source uses for the bundled face. */
export const BUNDLED_FONT_SPEC = `700 32px "${BUNDLED_FAMILY}"`;

type Range = [number, number];
interface Slice { file: string; ranges: Range[] }

let slices: Slice[] | null = null;
let union: Range[] | null = null;

function parsed(): Slice[] {
  if (slices) return slices;
  slices = BUNDLED_FONT_SLICES.split(";").map((entry) => {
    const [id, body] = entry.split(":") as [string, string];
    let prev = 0;
    const ranges = body.split(",").map((tok): Range => {
      const [gap, len] = tok.split("-");
      const a = prev + parseInt(gap!, 36);
      const b = a + (len ? parseInt(len, 36) : 0);
      prev = b;
      return [a, b];
    });
    return { file: BUNDLED_FONT_FILE(id), ranges };
  });
  return slices;
}

function coverage(): Range[] {
  if (union) return union;
  union = parsed().flatMap((s) => s.ranges).sort((x, y) => x[0] - y[0]);
  return union;
}

/** True when the bundled font has a glyph for this grapheme (one code point). */
export function bundledCovers(grapheme: string): boolean {
  const cps = Array.from(grapheme);
  if (cps.length !== 1) return false;
  const cp = cps[0]!.codePointAt(0)!;
  const r = coverage();
  let lo = 0, hi = r.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const [a, b] = r[mid]!;
    if (cp < a) hi = mid - 1;
    else if (cp > b) lo = mid + 1;
    else return true;
  }
  return false;
}

const unicodeRange = (ranges: Range[]) =>
  ranges.map(([a, b]) => (a === b ? `U+${a.toString(16)}` : `U+${a.toString(16)}-${b.toString(16)}`)).join(",");

let registered = false;
/** Add the bundled faces to document.fonts (once). False without a DOM. */
export function registerBundledFont(): boolean {
  const doc = (globalThis as { document?: Document }).document;
  if (!doc?.fonts?.add || typeof FontFace === "undefined") return false;
  if (registered) return true;
  for (const s of parsed()) {
    const url = new URL(`fonts/${BUNDLED_FONT_DIR}/${s.file}`, doc.baseURI).href;
    doc.fonts.add(new FontFace(BUNDLED_FAMILY, `url("${url}") format("woff2")`, {
      weight: "700", style: "normal", display: "block", unicodeRange: unicodeRange(s.ranges),
    }));
  }
  registered = true;
  return true;
}

/** Download the slices `text` needs. Resolves either way; never throws. */
export async function loadBundledGlyphs(text: string, timeoutMs = 4000): Promise<boolean> {
  if (!registerBundledFont()) return false;
  const chars = [...new Set(Array.from(text))].filter((c) => bundledCovers(c)).join("");
  if (!chars) return true;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      document.fonts.load(BUNDLED_FONT_SPEC, chars),
      new Promise<never>((_, rej) => { timer = setTimeout(() => rej(new Error("timeout")), timeoutMs); }),
    ]);
    return document.fonts.check(BUNDLED_FONT_SPEC, chars);
  } catch {
    return false;
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

/**
 * True when this grapheme is drawn with the loaded bundled font right now —
 * i.e. every device will rasterize the same outlines, so a share link can
 * leave its snapshot out.
 */
export function bundledGlyphReady(grapheme: string): boolean {
  if (!registered || !bundledCovers(grapheme)) return false;
  try {
    return document.fonts.check(BUNDLED_FONT_SPEC, grapheme);
  } catch {
    return false;
  }
}

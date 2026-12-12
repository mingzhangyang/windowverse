// U10: the letter's serif title, the same on every platform.
//
// The recipient header, the send sheet and the poster name the letter in a
// serif. That used to be `Georgia, "Songti SC", serif`, which resolves to
// Times on Linux/Android and SimSun on Windows. The site now ships Noto
// Serif SC 500 (SIL OFL 1.1) in the same unicode-range slices as the stage
// font (see src/engine/glyph/bundledFont.ts): the faces are registered up
// front, and the browser fetches only the slices holding characters the
// title actually uses — a subset, loaded on demand. Emoji are left out of
// the registered ranges so they can fall back to the platform's emoji font.

import { parseSliceTable, rangesContain, unicodeRange, unionRanges, type Range, type Slice } from "../engine/glyph/bundledFont";
import { LETTER_FONT_DIR, LETTER_FONT_FILE, LETTER_FONT_SLICES } from "./letterFontData";

export const LETTER_FAMILY = "SkyLetter Serif";
/** Font stack for the letter title, in CSS and on canvas. The local serifs
 *  only show while the slices load, or if they cannot. */
export const LETTER_SERIF_STACK = `"${LETTER_FAMILY}",Georgia,"Noto Serif SC","Songti SC","STSong",serif`;
const PROBE = `500 16px "${LETTER_FAMILY}"`;

let slices: Slice[] | null = null;
let union: Range[] | null = null;
// The table records package coverage, not the final font-face policy.
// A unicode-range cannot distinguish a bare symbol from that symbol + VS16.
// Leave non-ASCII emoji-capable bases (including BMP text/emoji variants)
// to system fallback; keep plain ASCII digits, # and * for ordinary titles.
// Variation selectors, joiners and the keycap mark are not standalone glyphs.
const EMOJI_BASE = /\p{Emoji}/u;
function letterRanges(ranges: Range[]): Range[] {
  const out: Range[] = [];
  for (const [a, b] of ranges) {
    let start = a;
    for (let cp = a; cp <= b; cp++) {
      if (cp === 0xfe0e || cp === 0xfe0f || cp === 0x200d || cp === 0x20e3 ||
          (cp > 0x7f && EMOJI_BASE.test(String.fromCodePoint(cp)))) {
        if (start < cp) out.push([start, cp - 1]);
        start = cp + 1;
      }
    }
    if (start <= b) out.push([start, b]);
  }
  return out;
}
const parsed = (): Slice[] => (slices ??= parseSliceTable(LETTER_FONT_SLICES, LETTER_FONT_FILE)
  .map((s) => ({ ...s, ranges: letterRanges(s.ranges) }))
  .filter((s) => s.ranges.length > 0));
const coverage = (): Range[] => (union ??= unionRanges(parsed()));

/** The distinct characters of `text` the serif covers, in first-use order. */
export function letterFontChars(text: string): string {
  const seen = new Set<string>();
  let out = "";
  // Do not preload the ASCII base of a keycap emoji sequence.
  for (const ch of text.replace(/[#*0-9]\uFE0F?\u20E3/g, "")) {
    if (seen.has(ch)) continue;
    seen.add(ch);
    if (rangesContain(coverage(), ch.codePointAt(0)!)) out += ch;
  }
  return out;
}

/** The slice files a title needs: everything a browser will download for
 *  it. Where slices overlap (basic Latin sits in two), the browser tries
 *  the face registered last first, so that one is the slice it fetches. */
export function letterFontFiles(text: string): string[] {
  const all = parsed();
  const used = new Set<number>();
  for (const ch of letterFontChars(text)) {
    const cp = ch.codePointAt(0)!;
    for (let i = all.length - 1; i >= 0; i--) {
      if (rangesContain(all[i]!.ranges, cp)) { used.add(i); break; }
    }
  }
  return [...used].sort((a, b) => a - b).map((i) => all[i]!.file);
}

let registered = false;
/** Add the serif faces to document.fonts once. Nothing downloads until a
 *  title uses a character from a slice. False without a DOM. */
export function registerLetterFont(): boolean {
  const doc = (globalThis as { document?: Document }).document;
  if (!doc?.fonts?.add || typeof FontFace === "undefined") return false;
  if (registered) return true;
  // The shell precaches the player, but serif slices are fetched on demand.
  // On an offline launch, keep the system stack instead of requesting them.
  if (globalThis.navigator?.onLine === false) return false;
  for (const s of parsed()) {
    const url = new URL(`fonts/${LETTER_FONT_DIR}/${s.file}`, doc.baseURI).href;
    doc.fonts.add(new FontFace(LETTER_FAMILY, `url("${url}") format("woff2")`, {
      weight: "500", style: "normal", display: "swap", unicodeRange: unicodeRange(s.ranges),
    }));
  }
  registered = true;
  return true;
}

/** Fetch the slices `text` needs. True when every covered character is
 *  ready; resolves (false) on timeout or error, never throws. */
export async function loadLetterFont(text: string, timeoutMs = 3000): Promise<boolean> {
  if (!registerLetterFont()) return false;
  const chars = letterFontChars(text);
  if (!chars) return true;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      document.fonts.load(PROBE, chars),
      new Promise<never>((_, rej) => { timer = setTimeout(() => rej(new Error("timeout")), timeoutMs); }),
    ]);
    return document.fonts.check(PROBE, chars);
  } catch {
    return false;
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

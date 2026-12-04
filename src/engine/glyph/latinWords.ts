// English (Latin-script) word tokens (U7). A Latin word is a run of Latin
// letters and ASCII digits, with inner apostrophes and hyphens (don't,
// well-being); trailing ! ? . , stay with the word but are not counted.
// Everything else — CJK, emoji, symbols, whitespace — stays one token per
// grapheme. Pure and deterministic: graphemes come from segmentGraphemes.
import { segmentGraphemes } from "./glyph";

/** Words with at most this many letters light up whole on the facade;
 *  longer words bloom as fireworks in the sky. */
export const MAX_FACADE_WORD_LETTERS = 8;

export type LatinUnits = "letter" | "word";
export const LATIN_UNITS: readonly LatinUnits[] = ["letter", "word"];

export interface TextToken {
  text: string;
  /** "latin": a Latin word (+ trailing punctuation); "space": whitespace;
   *  "glyph": any other single grapheme */
  kind: "latin" | "space" | "glyph";
  /** letters + digits counted for the facade-word limit (latin tokens only) */
  letters: number;
}

const WORD_CHAR = /^(?:[0-9]|(?=\p{Script=Latin})\p{L})/u;
const JOINER = /^['’-]$/u;
const TRAILING = /^[!?.,]$/u;

export const isWordGrapheme = (g: string): boolean => WORD_CHAR.test(g);

/** Split text into Latin word tokens and single-grapheme tokens. */
export function tokenizeLatin(text: string): TextToken[] {
  const gs = segmentGraphemes(text);
  const out: TextToken[] = [];
  let i = 0;
  while (i < gs.length) {
    const g = gs[i]!;
    if (!isWordGrapheme(g)) {
      out.push({ text: g, kind: /^\s+$/u.test(g) ? "space" : "glyph", letters: 0 });
      i++;
      continue;
    }
    let word = "";
    let letters = 0;
    while (i < gs.length) {
      const c = gs[i]!;
      if (isWordGrapheme(c)) { word += c; letters++; i++; continue; }
      // An apostrophe or hyphen joins only when a letter follows it.
      if (JOINER.test(c) && i + 1 < gs.length && isWordGrapheme(gs[i + 1]!)) { word += c; i++; continue; }
      break;
    }
    while (i < gs.length && TRAILING.test(gs[i]!)) { word += gs[i]!; i++; }
    out.push({ text: word, kind: "latin", letters });
  }
  return out;
}

/** The longest Latin word (in letters) of a text; 0 when there is none. */
export function longestLatinWord(text: string): number {
  let max = 0;
  for (const t of tokenizeLatin(text)) if (t.kind === "latin" && t.letters > max) max = t.letters;
  return max;
}

/** Longest facade word (≤ MAX_FACADE_WORD_LETTERS letters) in a text. */
export function longestFacadeWord(text: string): number {
  let max = 0;
  for (const t of tokenizeLatin(text)) {
    if (t.kind === "latin" && t.letters <= MAX_FACADE_WORD_LETTERS && t.letters > max) max = t.letters;
  }
  return max;
}

/** Facade renderings of a Latin word, tried in order when it does not fit:
 *  the word as written, then its trailing ! ? . , run shortened to the first
 *  mark, then without the run. Punctuation is not counted as letters, so it
 *  should not by itself push a short word off the facade into the sky. */
export function facadeWordCandidates(word: string): string[] {
  const m = /^(.*?)([!?.,]+)$/su.exec(word);
  if (!m || !m[1]) return [word];
  const out = [word];
  if (m[2]!.length > 1) out.push(m[1] + m[2]![0]);
  out.push(m[1]);
  return out;
}

/** Horizontal scroll with word units: one glyph of the strip. */
export interface ScrollGlyph {
  g: string;
  /** Latin word grapheme: drawn proportionally (empty side columns trimmed) */
  trim: boolean;
  /** empty columns before this glyph */
  gapBefore: number;
}

/** Nominal width of a proportional Latin letter, as a fraction of the
 *  matrix size (median measured letter: ~8 of 16 columns). Only the scroll
 *  timing uses it, so the timeline needs no rasterization. */
export const SCROLL_LATIN_NOMINAL = 0.5;
/** Width of a word space in a proportional scroll, as a fraction of the
 *  matrix size (6 columns at 16). */
export const SCROLL_SPACE = 0.375;

/**
 * Layout of a horizontal scroll strip when Latin words are units
 * (`latinUnits: "word"`): Latin word graphemes are proportional with one
 * column between letters of a word; whitespace becomes a word space of
 * SCROLL_SPACE × size; everything else keeps its square glyph and the
 * configured letter spacing. `nominalCols` is a raster-independent strip
 * length used for the scroll duration (engine and timeline agree on it).
 */
export function latinScrollPlan(text: string, size: number, letterSpacing: number): { glyphs: ScrollGlyph[]; nominalCols: number } {
  const glyphs: ScrollGlyph[] = [];
  const space = Math.max(2, Math.round(size * SCROLL_SPACE));
  const nominal = Math.max(1, Math.round(size * SCROLL_LATIN_NOMINAL));
  let nominalCols = 0;
  let pendingSpace = false;
  let prevLatin = false;
  for (const token of tokenizeLatin(text)) {
    if (token.kind === "space") { pendingSpace = glyphs.length > 0; continue; }
    const gs = token.kind === "latin" ? segmentGraphemes(token.text) : [token.text];
    gs.forEach((g, i) => {
      const gap = glyphs.length === 0 ? 0
        : pendingSpace ? space
        : token.kind === "latin" && i > 0 ? 1
        : token.kind === "latin" || prevLatin ? Math.max(1, letterSpacing)
        : letterSpacing;
      const trim = token.kind === "latin";
      glyphs.push({ g, trim, gapBefore: gap });
      nominalCols += gap + (trim ? nominal : size);
      pendingSpace = false;
    });
    prevLatin = token.kind === "latin";
  }
  return { glyphs, nominalCols };
}

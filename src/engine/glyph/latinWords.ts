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
  /** letters + digits counted for the 6-letter rule (latin tokens only) */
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

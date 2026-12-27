// One-window strokes, for ./kit and ../waterfront. A bold outline sampled onto
// sixteen cells smears each stroke over two or three windows; this face is
// drawn on a 12-cell grid, so every stroke is exactly one window wide.
// Fusion Pixel 12px (SIL OFL 1.1) covers about 19 000 Han characters, kana,
// hangul, Latin, Greek, Cyrillic, digits, punctuation and symbols.
import type { ShowConfig } from "../../../config/showConfig";
import { parseSliceTable, rangesContain, unicodeRange, unionRanges, type Range } from "../../../glyph/bundledFont";
import { PATTERNS, segmentGraphemes, type BrightnessMatrix, type GlyphSnapshot } from "../../../glyph/glyph";
import { PIXEL_FONT_DIR, PIXEL_FONT_FILE, PIXEL_FONT_SLICES } from "./pixelFontData";

const FAMILY = "SkyLetter Pixel", EM = 12, HAN = 11, BASELINE = 10, SCALE = 4;
/** The window grid these glyphs are made for. */
export const PIXEL_MATRIX = 16;

let ranges: Range[] | null = null;
function register(): Range[] {
  if (ranges) return ranges;
  const slices = parseSliceTable(PIXEL_FONT_SLICES, PIXEL_FONT_FILE);
  for (const s of slices) {
    const url = new URL(`fonts/${PIXEL_FONT_DIR}/${s.file}`, document.baseURI).href;
    document.fonts.add(new FontFace(FAMILY, `url("${url}") format("woff2")`, { unicodeRange: unicodeRange(s.ranges) }));
  }
  return ranges = unionRanges(slices);
}

/** The character to draw for a grapheme, or null when the face lacks it. */
function character(g: string, covered: Range[]): string | null {
  const ch = (PATTERNS[g] ?? g).replace(/\uFE0F/g, "");
  return [...ch].length === 1 && rangesContain(covered, ch.codePointAt(0)!) ? ch : null;
}

/** Twice the size at the same stroke width: every pixel moves to an even
 *  cell and neighbours are joined through the odd cells between them. */
export function redraw(m: BrightnessMatrix): BrightnessMatrix {
  const at = (x: number, y: number) => m[y]?.[x] ?? 0;
  return Array.from({ length: m.length * 2 - 1 }, (_, y) => Array.from({ length: m[0]!.length * 2 - 1 }, (_, x) => {
    const i = x >> 1, j = y >> 1;
    if (x % 2 === 0) return y % 2 === 0 ? at(i, j) : at(i, j) * at(i, j + 1);
    if (y % 2 === 0) return at(i, j) * at(i + 1, j);
    // Diagonals join only where no straight neighbour already does.
    const a = at(i, j) * at(i + 1, j + 1), b = at(i + 1, j) * at(i, j + 1);
    return a && !b ? a * (1 - at(i + 1, j)) * (1 - at(i, j + 1)) : b && !a ? b * (1 - at(i, j)) * (1 - at(i + 1, j + 1)) : 0;
  }));
}

/** A drawing made for another grid, averaged onto `size` cells. */
export function resample(s: GlyphSnapshot, size: number): BrightnessMatrix {
  const span = (k: number, n: number) => [k * n / size, (k + 1) * n / size] as const;
  return Array.from({ length: size }, (_, y) => Array.from({ length: size }, (_, x) => {
    const [x0, x1] = span(x, s.width), [y0, y1] = span(y, s.height);
    let sum = 0;
    for (let j = Math.floor(y0); j < Math.min(s.height, Math.ceil(y1)); j++) for (let i = Math.floor(x0); i < Math.min(s.width, Math.ceil(x1)); i++) {
      sum += s.data[j * s.width + i]! * (Math.min(x1, i + 1) - Math.max(x0, i)) * (Math.min(y1, j + 1) - Math.max(y0, j));
    }
    return sum / ((x1 - x0) * (y1 - y0));
  }));
}

function snapshot(char: string, m: BrightnessMatrix, glyphVersion: string): GlyphSnapshot {
  return { char, size: PIXEL_MATRIX, fontId: FAMILY, glyphVersion, width: m[0]!.length, height: m.length, data: m.flat() };
}

/** Without its blank margins, a drawing as tall or wide as a Han character. */
export function fitted(s: GlyphSnapshot): BrightnessMatrix {
  let x0 = s.width, x1 = -1, y0 = s.height, y1 = -1;
  s.data.forEach((v, i) => {
    if (v < .25) return;
    const x = i % s.width, y = Math.floor(i / s.width);
    x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
  });
  if (x1 < 0) return resample(s, HAN);
  // Square, so that the shape keeps its proportions.
  const size = Math.max(x1 - x0, y1 - y0) + 1, left = x0 - Math.floor((size - (x1 - x0 + 1)) / 2), top = y0 - Math.floor((size - (y1 - y0 + 1)) / 2);
  const data = Array.from({ length: size * size }, (_, i) => {
    const x = left + i % size, y = top + Math.floor(i / size);
    return x >= 0 && x < s.width && y >= 0 && y < s.height ? s.data[y * s.width + x]! : 0;
  });
  return resample({ ...s, width: size, height: size, data }, HAN);
}

/** Every glyph the letter needs, or null when the face cannot be used.
 *  `drawn`: what the stage drew itself. With it, all glyphs share the size of
 *  a Han character, for towers of eighteen floors. Without it, letters may be
 *  double-size (19 windows tall) and the link's own drawings fill the grid. */
export async function pixelGlyphs(cfg: ShowConfig, drawn?: (g: string) => GlyphSnapshot | undefined, timeoutMs = 8000): Promise<Map<string, GlyphSnapshot> | null> {
  if (typeof document === "undefined" || typeof FontFace === "undefined" || !document.fonts?.add) return null;
  const covered = register();
  const graphemes = [...new Set(cfg.scenes.flatMap((s) => segmentGraphemes(s.text)))];
  const own = graphemes.flatMap((g) => { const ch = /^\s+$/u.test(g) ? null : character(g, covered); return ch ? [[g, ch] as const] : []; });
  // A letter this face cannot start (all emoji, say) keeps its own drawing.
  if (!own.length) return null;
  const font = `${EM * SCALE}px "${FAMILY}"`, text = own.map(([, ch]) => ch).join("");
  let timer: ReturnType<typeof setTimeout> | undefined;
  const loaded = await Promise.race([
    document.fonts.load(font, text).then(() => document.fonts.check(font, text), () => false),
    new Promise<false>((r) => { timer = setTimeout(() => r(false), timeoutMs); }),
  ]);
  clearTimeout(timer);
  if (!loaded) return null;

  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = EM * SCALE;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return null;
  ctx.font = font;
  ctx.fillStyle = "#fff";
  /** Read each cell at its centre, clear of any smoothing at its edges. */
  const read = (ch: string): BrightnessMatrix => {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillText(ch, 0, BASELINE * SCALE);
    const px = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    return Array.from({ length: EM }, (_, y) => Array.from({ length: EM }, (_, x) =>
      px[((y * SCALE + SCALE / 2) * canvas.width + x * SCALE + SCALE / 2) * 4 + 3]! > 127 ? 1 : 0));
  };
  const cells = own.map(([g, ch]) => ({ g, m: read(ch), half: ctx.measureText(ch).width < EM * SCALE * .75 }));
  // Half-width letters are only eight cells tall. Give them the towers'
  // height, except in a moving line shared with full-width characters.
  const large = !drawn && (cfg.playback.mode !== "scroll" || cells.every((c) => c.half));
  // Accents over capitals float a row clear of them. Close that gap, and
  // give every letter the extra row so that baselines still agree.
  let first = 2;
  for (const { m, half } of cells) if (half && (m[0]!.some(Boolean) || m[1]!.some(Boolean))) {
    m[1] = m[1]!.map((v, x) => Math.max(v, m[0]![x]!));
    first = 1;
  }
  const glyphs = new Map<string, GlyphSnapshot>();
  for (const { g, m, half } of cells) {
    const cut = m.slice(half && large ? first : 1);
    const width = half ? EM / 2 : m.some((row) => row[EM - 1]) ? EM : EM - 1;
    const kept = cut.map((row) => row.slice(0, half ? width - 1 : width));
    // One tower each, as Han characters have. A moving line stays close.
    if (drawn && half && cfg.playback.mode !== "scroll") for (const row of kept) row.unshift(0, 0, 0), row.push(0, 0, 0);
    glyphs.set(g, snapshot(g, half && large ? redraw(kept) : kept, cfg.glyphVersion));
  }
  if (drawn) {
    for (const g of graphemes) {
      const s = glyphs.has(g) || /^\s+$/u.test(g) ? undefined : drawn(g);
      if (s) glyphs.set(g, snapshot(g, fitted(s), cfg.glyphVersion));
    }
    return glyphs;
  }
  // What the face lacks travels in the link as the sender's own drawing.
  for (const s of cfg.glyphSnapshots ?? []) {
    if (graphemes.includes(s.char) && !glyphs.has(s.char)) glyphs.set(s.char, snapshot(s.char, resample(s, PIXEL_MATRIX), cfg.glyphVersion));
  }
  return glyphs;
}

// U16a: one static whole-glyph capacity rule for the mapper, timeline and
// compact city planning. The street is never an extra display column.
export function wholeGlyphCapacity(cols: number, glyphCols: number, spacing: number): number {
  if (glyphCols <= 0 || spacing < 0) return 0;
  return Math.max(0, Math.floor((cols + spacing) / (glyphCols + spacing)));
}

export function wholeGlyphsFit(cols: readonly number[], glyphCols: number, spacing: number, count: number): boolean {
  if (count <= 0 || glyphCols <= 0 || spacing < 0) return false;
  // Retain the established logical-width budget AND require every glyph to
  // fit inside a real facade; the sum of columns alone is insufficient.
  const needed = count * glyphCols + spacing * (count - 1);
  return cols.reduce((sum, c) => sum + c, 0) >= needed &&
    cols.reduce((sum, c) => sum + wholeGlyphCapacity(c, glyphCols, spacing), 0) >= count;
}

export function staticGlyphsFit(
  facades: readonly { windowRows: number; windowCols: number }[],
  glyphCols: number, glyphRows: number, spacing: number, count: number,
): boolean {
  if (glyphRows <= 0) return false;
  return wholeGlyphsFit(facades.filter(b => b.windowRows >= glyphRows).map(b => b.windowCols), glyphCols, spacing, count);
}

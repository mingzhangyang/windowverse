// Window geometry (world px). Pitch 10x14 — a 16x16 glyph needs a facade
// at least ~170px wide / ~230px tall, which the layout builders guarantee
// for display buildings.
export const WIN_W = 7;
export const WIN_H = 10;
export const GAP_X = 3;
export const GAP_Y = 4;
export const MARGIN_X = 4;
export const MARGIN_Y = 5;
export const PITCH_X = WIN_W + GAP_X;
export const PITCH_Y = WIN_H + GAP_Y;


/** Mapping owns the minimum display bounds; decorative buildings do not
 * have to fit glyphs. The legacy pitch and margins are intentionally fixed. */
export function fitDisplayBounds(width: number, height: number, minCols: number, minRows: number) {
  return {
    width: Math.max(width, MARGIN_X * 2 + minCols * PITCH_X - GAP_X),
    height: Math.max(height, MARGIN_Y * 2 + minRows * PITCH_Y - GAP_Y),
  };
}

/** Display facades snap to whole row pitches so cross-building rows align.
 * Decoration retains its original height; neither changes the window pitch. */
export function planWindowGrid(width: number, height: number, isDisplay: boolean) {
  const cols = Math.max(4, Math.floor((width - MARGIN_X * 2 + GAP_X) / PITCH_X));
  const rows = Math.max(6, Math.floor((height - MARGIN_Y * 2 + GAP_Y) / PITCH_Y));
  return { cols, rows, height: isDisplay ? MARGIN_Y * 2 + rows * PITCH_Y - GAP_Y : height };
}

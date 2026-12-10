// Window geometry (world px). At the classic 16×16 glyph matrix the pitch
// is 10×14 — a 16×16 glyph needs a facade at least ~170px wide / ~230px
// tall, which the layout builders guarantee for display buildings.
//
// U18d · finer letters: a larger glyph matrix gets proportionally smaller
// windows (`windowScale`), so the same towers carry the finer glyph at the
// same on-screen size: 24 → 2/3, 32 → 1/2, 48 → 1/3 of the classic pane.
// Facade margins stay in world units. 16 and below are unchanged, so every
// existing 16-matrix show renders exactly as before.
export const WIN_W = 7;
export const WIN_H = 10;
export const GAP_X = 3;
export const GAP_Y = 4;
export const MARGIN_X = 4;
export const MARGIN_Y = 5;
export const PITCH_X = WIN_W + GAP_X;
export const PITCH_Y = WIN_H + GAP_Y;

export interface WindowMetrics {
  /** pane size relative to the classic 16-matrix pane (1, 2/3, 1/2, …) */
  scale: number;
  winW: number; winH: number;
  gapX: number; gapY: number;
  pitchX: number; pitchY: number;
}

/** Window size for a glyph matrix: the classic pane up to 16, then
 *  shrinking so the glyph keeps the size a 16-matrix glyph has. */
export function windowScale(matrixSize: number): number {
  return 16 / Math.max(16, matrixSize);
}

export function windowMetrics(scale = 1): WindowMetrics {
  const winW = WIN_W * scale, winH = WIN_H * scale, gapX = GAP_X * scale, gapY = GAP_Y * scale;
  return { scale, winW, winH, gapX, gapY, pitchX: winW + gapX, pitchY: winH + gapY };
}

export const CLASSIC_WINDOWS: WindowMetrics = Object.freeze(windowMetrics(1));

/** Mapping owns the minimum display bounds; decorative buildings do not
 * have to fit glyphs. Margins are fixed; the pitch follows the metrics. */
export function fitDisplayBounds(width: number, height: number, minCols: number, minRows: number, m: WindowMetrics = CLASSIC_WINDOWS) {
  return {
    width: Math.max(width, MARGIN_X * 2 + minCols * m.pitchX - m.gapX),
    height: Math.max(height, MARGIN_Y * 2 + minRows * m.pitchY - m.gapY),
  };
}

/** Display facades snap to whole row pitches so cross-building rows align.
 * Decoration retains its original height; neither changes the window pitch. */
export function planWindowGrid(width: number, height: number, isDisplay: boolean, m: WindowMetrics = CLASSIC_WINDOWS) {
  // Tiny epsilon: fractional pitches (2/3) must not lose a column or row to
  // floating-point error at an exact fit.
  const cols = Math.max(4, Math.floor((width - MARGIN_X * 2 + m.gapX) / m.pitchX + 1e-9));
  const rows = Math.max(6, Math.floor((height - MARGIN_Y * 2 + m.gapY) / m.pitchY + 1e-9));
  return { cols, rows, height: isDisplay ? MARGIN_Y * 2 + rows * m.pitchY - m.gapY : height };
}

/** Height of a display facade holding `rows` window rows. */
export function displayHeightForRows(rows: number, m: WindowMetrics = CLASSIC_WINDOWS): number {
  return MARGIN_Y * 2 + rows * m.pitchY - m.gapY;
}

/** U18d: a facade rhythm drawn every `cells` classic panes (piers, bands,
 *  courses) keeps its world spacing on finer panes of width `winW`. */
export function bayCells(cells: number, winW: number): number {
  return Math.max(1, Math.round(cells * WIN_W / Math.max(1e-6, winW)));
}

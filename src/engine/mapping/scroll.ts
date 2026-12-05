// Scroll playback (spec §6.5): the scene's glyphs form one virtual strip;
// a window the size of the display facade moves over it (equivalently the
// strip moves under the facade). Placements are a pure function of the
// strip offset, so a frame at time t is deterministic and the shift between
// two times is exact in facade logical coordinates.
//
// Horizontal scroll maps logical columns across ALL display buildings in
// order (the mapper's gap-preserving logical space: building gaps are not
// columns, so text flows building to building without stretching).
// Vertical scroll runs on the single widest display building, glyphs
// stacked top-to-bottom, horizontally centered.
import { alignedRowStarts } from "./rows";
import { displayFacades, type FacadeCity, type DisplayFacade } from "../city/displayFacade";
import type { BrightnessMatrix } from "../glyph/glyph";
import type { MapResult } from "./mapper";

export type ScrollDirection = "rtl" | "ltr" | "btt" | "ttb";
export const SCROLL_DIRECTIONS: ScrollDirection[] = ["rtl", "ltr", "btt", "ttb"];
export const isHorizontal = (d: ScrollDirection): boolean => d === "rtl" || d === "ltr";

export interface GlyphStrip {
  /** brightness matrix of the whole strip (rows x cols) */
  data: number[][];
  cols: number;
  rows: number;
  horizontal: boolean;
}

function joinHorizontal(matrices: BrightnessMatrix[], letterSpacing: number): GlyphStrip {
  const rows = Math.max(0, ...matrices.map((m) => m.length));
  const cols = matrices.reduce((s, m) => s + (m[0]?.length ?? 0), 0) + letterSpacing * Math.max(0, matrices.length - 1);
  const data: number[][] = Array.from({ length: rows }, () => new Array<number>(cols).fill(0));
  let x = 0;
  for (const m of matrices) {
    const w = m[0]?.length ?? 0;
    for (let y = 0; y < m.length; y++)
      for (let xx = 0; xx < w; xx++) data[y]![x + xx] = m[y]![xx]!;
    x += w + letterSpacing;
  }
  return { data, cols, rows, horizontal: true };
}

function joinVertical(matrices: BrightnessMatrix[], lineSpacing: number): GlyphStrip {
  const cols = Math.max(0, ...matrices.map((m) => m[0]?.length ?? 0));
  const rows = matrices.reduce((s, m) => s + m.length, 0) + lineSpacing * Math.max(0, matrices.length - 1);
  const data: number[][] = Array.from({ length: rows }, () => new Array<number>(cols).fill(0));
  let y = 0;
  for (const m of matrices) {
    const w = m[0]?.length ?? 0;
    const xOff = Math.floor((cols - w) / 2);
    for (let yy = 0; yy < m.length; yy++)
      for (let xx = 0; xx < w; xx++) data[y + yy]![xOff + xx] = m[yy]![xx]!;
    y += m.length + lineSpacing;
  }
  return { data, cols, rows, horizontal: false };
}

/** Horizontal strip with an explicit gap before each glyph (proportional
 *  Latin scroll); glyphs share the top row, so baselines stay aligned. */
export function buildGappedStrip(matrices: BrightnessMatrix[], gaps: number[]): GlyphStrip {
  const rows = Math.max(0, ...matrices.map((m) => m.length));
  const cols = matrices.reduce((s, m, i) => s + (m[0]?.length ?? 0) + (gaps[i] ?? 0), 0);
  const data: number[][] = Array.from({ length: rows }, () => new Array<number>(cols).fill(0));
  let x = 0;
  matrices.forEach((m, i) => {
    x += gaps[i] ?? 0;
    const w = m[0]?.length ?? 0;
    for (let y = 0; y < m.length; y++)
      for (let xx = 0; xx < w; xx++) data[y]![x + xx] = m[y]![xx]!;
    x += w;
  });
  return { data, cols, rows, horizontal: true };
}

export function buildStrip(matrices: BrightnessMatrix[], spacing: number, direction: ScrollDirection): GlyphStrip {
  return isHorizontal(direction) ? joinHorizontal(matrices, spacing) : joinVertical(matrices, spacing);
}

/** Display buildings in facade order + their logical column offsets. */
export function facadeColumns<T extends DisplayFacade>(city: { readonly buildings: readonly T[] }): { buildings: T[]; offsets: number[]; totalCols: number; minRows: number } {
  const buildings = displayFacades(city);
  const offsets: number[] = [];
  let acc = 0;
  for (const b of buildings) { offsets.push(acc); acc += b.windowCols; }
  return {
    buildings,
    offsets,
    totalCols: acc,
    minRows: buildings.length ? Math.min(...buildings.map((b) => b.windowRows)) : 0,
  };
}

export function widestDisplayBuilding<T extends DisplayFacade>(city: { readonly buildings: readonly T[] }): T | undefined {
  const display = displayFacades(city);
  return display.reduce<T | undefined>(
    (best, b) => (!best || b.windowCols > best.windowCols ? b : best),
    undefined,
  );
}

/**
 * Strip offset (position of the strip's leading edge in facade logical
 * coords) at segment progress p. rtl/btt: the strip enters from the far
 * edge and exits at the near edge; ltr/ttb are the exact reverse.
 */
export function scrollOffsetAt(progress: number, direction: ScrollDirection, stripLen: number, facadeLen: number): number {
  const travel = stripLen + facadeLen;
  switch (direction) {
    case "rtl": return facadeLen - progress * travel; // strip left edge: facadeLen -> -stripLen
    case "ltr": return -stripLen + progress * travel;
    case "btt": return facadeLen - progress * travel; // strip top edge: facadeRows -> -stripRows
    case "ttb": return -stripLen + progress * travel;
  }
}

/**
 * Placements for a strip whose leading edge sits at `offset` facade logical
 * units. `offset` may be fractional; cells land on integer facade cells via
 * floor, so equal offsets always give equal placements.
 */
export function scrollPlacements(city: FacadeCity, strip: GlyphStrip, offset: number, direction: ScrollDirection): MapResult {
  const placements: MapResult["placements"] = [];
  if (isHorizontal(direction)) {
    const { buildings, offsets, totalCols } = facadeColumns(city);
    if (!buildings.length) return { placements, fallback: "scroll", reason: "no display buildings", usedCols: strip.cols, usedRows: strip.rows };
    // Same world height on every building, not the same row index (rows.ts).
    const rowStart = alignedRowStarts(buildings, strip.rows);
    const locate = (logical: number): { b: DisplayFacade; col: number } | null => {
      if (logical < 0 || logical >= totalCols) return null;
      for (let i = 0; i < buildings.length; i++) {
        const start = offsets[i]!;
        if (logical < start + buildings[i]!.windowCols) return { b: buildings[i]!, col: logical - start };
      }
      return null;
    };
    for (let y = 0; y < strip.rows; y++) {
      for (let x = 0; x < strip.cols; x++) {
        const v = strip.data[y]![x]!;
        if (v <= 0.05) continue;
        const loc = locate(Math.floor(offset) + x);
        if (!loc) continue;
        const row = rowStart.get(loc.b.id)! + y;
        if (row < 0 || row >= loc.b.windowRows) continue;
        placements.push({ buildingId: loc.b.id, row, col: loc.col, brightness: v });
      }
    }
    return { placements, fallback: "none", reason: `scroll offset ${Math.floor(offset)}`, usedCols: strip.cols, usedRows: strip.rows };
  }
  // vertical: one widest building, strip columns centered
  const b = widestDisplayBuilding(city);
  if (!b) return { placements, fallback: "scroll", reason: "no display buildings", usedCols: strip.cols, usedRows: strip.rows };
  const colOff = Math.floor((b.windowCols - strip.cols) / 2);
  for (let y = 0; y < strip.rows; y++) {
    const row = Math.floor(offset) + y;
    if (row < 0 || row >= b.windowRows) continue;
    for (let x = 0; x < strip.cols; x++) {
      const v = strip.data[y]![x]!;
      if (v <= 0.05) continue;
      const col = colOff + x;
      if (col < 0 || col >= b.windowCols) continue;
      placements.push({ buildingId: b.id, row, col, brightness: v });
    }
  }
  return { placements, fallback: "none", reason: `scroll offset ${Math.floor(offset)}`, usedCols: strip.cols, usedRows: strip.rows };
}

import type { BuildingSpec, DecorativeBuildingSpec } from "./layoutPlan";
import { planWindowGrid, displayHeightForRows, CLASSIC_WINDOWS, type WindowMetrics } from "./windowGrid";
import { wholeGlyphsFit } from "../mapping/staticCapacity";

/** Stages narrower than this are composed as compact shots (9:16, 4:5, 1:1);
 * the same boundary as the renderer's compact lens (composition.ts). */
export const COMPACT_ASPECT = 1.24;

/** Antenna/spire allowance: display towers never grow past this so the
 * world height (and with it the glyph scale) cannot change. */
const MAX_RHYTHM_HEIGHT = 540 - 48;

type Rnd = () => number;

/**
 * U14g · Content-aware display run.
 *
 * A compact stage used to keep every planned display tower even when the
 * show lights one glyph at a time, so the portrait city was a wall of
 * identical towers with no skyline left beside it. Given the glyph count of
 * every static facade unit, keep the fewest CENTRED neighbouring display
 * towers that hold each unit as whole glyphs (the mapper's packWhole rule:
 * no glyph crosses a street) and demote the others to lower decorative
 * plots. A unit that does not fit even the full display set already falls
 * back to per-char playback, so it only needs one glyph. If no shorter run
 * can hold the largest unit, nothing changes.
 *
 * Demoted plots use their own seeded stream, never the city stream.
 */
export function focusDisplayRun(
  specs: BuildingSpec[], demand: readonly number[], glyphCols: number, spacing: number, rnd: Rnd,
  m: WindowMetrics = CLASSIC_WINDOWS,
): BuildingSpec[] {
  const display = specs.map((s, i) => (s.isDisplay ? i : -1)).filter(i => i >= 0);
  const n = display.length;
  if (n <= 1 || !demand.length) return specs;
  const cols = display.map(i => planWindowGrid(specs[i]!.width, specs[i]!.height, true, m).cols);
  const need = Math.max(1, ...demand.map(c => wholeGlyphsFit(cols, glyphCols, spacing, c) ? c : 1));
  const mid = Math.floor(n / 2);
  let run: [number, number] | null = null;
  for (let k = 1; k < n && !run; k++) {
    // Candidate starts ordered by distance of the run centre from the
    // mapper's own centre index, so the hero stays where text was.
    const starts = Array.from({ length: n - k + 1 }, (_, s) => s)
      .sort((a, b) => Math.abs(a + (k - 1) / 2 - mid) - Math.abs(b + (k - 1) / 2 - mid) || a - b);
    for (const s of starts) {
      if (wholeGlyphsFit(cols.slice(s, s + k), glyphCols, spacing, need)) { run = [s, s + k]; break; }
    }
  }
  if (!run) return specs;
  const kept = display.slice(run[0], run[1]);
  const anchor = Math.min(...kept.map(i => specs[i]!.height));
  return specs.map((s, i) => {
    if (!s.isDisplay || kept.includes(i)) return s;
    const demoted: DecorativeBuildingSpec = {
      type: s.type,
      width: 46 + Math.floor(rnd() * 44),
      height: Math.round(anchor * (0.42 + rnd() * 0.30)),
      isDisplay: false,
      stratum: "mid",
    };
    return demoted;
  });
}

/**
 * U14g · Display silhouette rhythm.
 *
 * Several display towers planned at the same floor height read as one
 * flat wall. Give them a seeded peaked profile: the shortest stays exactly
 * at the original minimum (cross-building text rows anchor to it, rows.ts),
 * one inner tower rises 18-24%, the rest step down with distance, and
 * neighbours differ by at least two row pitches. Restrained on purpose:
 * firework words plan in the open sky above these roofs (and a show with
 * sky words skips the rhythm entirely, CityGenerator). Columns never change, so
 * mapping capacity is identical; heights are capped below the world height.
 */
export function displayRhythm(specs: BuildingSpec[], rnd: Rnd, m: WindowMetrics = CLASSIC_WINDOWS): BuildingSpec[] {
  const display = specs.map((s, i) => (s.isDisplay ? i : -1)).filter(i => i >= 0);
  const n = display.length;
  if (n < 2) return specs;
  // Work in whole window rows: display heights snap to row pitches anyway
  // (planWindowGrid), so a step decided in rows survives the snap.
  const rowsOf = (h: number) => planWindowGrid(1, h, true, m).rows;
  const heightOf = (rows: number) => displayHeightForRows(rows, m);
  // The two-row neighbour step is a classic-pane height; finer windows
  // keep the same step in world units.
  const step = Math.round(2 / m.scale);
  const baseRows = Math.min(...display.map(i => rowsOf(specs[i]!.height)));
  const maxRows = rowsOf(MAX_RHYTHM_HEIGHT);
  const peak = n >= 3 ? 1 + Math.floor(rnd() * (n - 2)) : Math.floor(rnd() * 2);
  const far = Math.max(...display.map((_, j) => Math.abs(j - peak)));
  const anchor = display.findIndex((_, j) => Math.abs(j - peak) === far);
  const rows = display.map((_, j) => {
    if (j === anchor) return baseRows;
    const d = Math.abs(j - peak);
    const f = d === 0 ? 1.18 + 0.06 * rnd() : 1 + Math.max(0.03, 0.12 - 0.05 * d) + 0.03 * rnd();
    return Math.min(maxRows, Math.round(baseRows * f));
  });
  // Neighbouring towers differ by at least two rows: separate masses, not
  // one ragged wall. Walk outward from the peak so a fix never undoes one.
  const order = display.map((_, j) => j).sort((a, b) => Math.abs(a - peak) - Math.abs(b - peak));
  for (const j of order) {
    if (j === peak) continue;
    const inner = j < peak ? j + 1 : j - 1;
    if (rows[inner]! - rows[j]! < step) rows[j] = Math.max(baseRows, rows[inner]! - step);
  }
  // The anchor must stay the unique minimum row count for text alignment;
  // if stepping down reached it early, lift the peak side instead.
  for (const j of order.slice().reverse()) {
    const inner = j < peak ? j + 1 : j - 1;
    if (j !== peak && rows[inner]! - rows[j]! < step) rows[inner] = Math.min(maxRows, rows[j]! + step);
  }
  const out = [...specs];
  display.forEach((i, j) => { out[i] = { ...specs[i]!, height: heightOf(Math.max(baseRows, rows[j]!)) }; });
  return out;
}

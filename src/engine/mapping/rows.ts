import type { DisplayFacade } from "../city/displayFacade";

/**
 * First facade row, per building, for text that spans several display
 * buildings. Window rows are counted from each building's own top, and
 * display buildings differ in height, so the same row index sits at a
 * different height on each one — a word crossing buildings came out with
 * its letters shifted up and down. Instead, anchor the text in the
 * vertical middle of the shortest building and give every other building
 * the row that lies at the same world height: one row pitch per pitch of
 * height difference. Display heights are snapped to whole row pitches
 * (CityGenerator), so the rows line up exactly.
 */
export function alignedRowStarts(buildings: readonly DisplayFacade[], glyphRows: number): Map<string, number> {
  const starts = new Map<string, number>();
  if (!buildings.length) return starts;
  let ref = buildings[0]!;
  for (const b of buildings) if (b.height < ref.height) ref = b;
  const base = Math.floor((ref.windowRows - glyphRows) / 2);
  for (const b of buildings) {
    const pitch = b.windowHeight + b.windowGapY;
    starts.set(b.id, base + Math.round((b.height - ref.height) / pitch));
  }
  return starts;
}

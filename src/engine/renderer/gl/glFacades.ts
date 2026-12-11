import { mulberry32, type Building } from "../../city/city";
import type { ThemeId } from "../../config/showConfig";

// Shared with BUILDING_FS and WINDOW_FS. Only the ordinary towers have
// architectural treatments. The message owns every pane of its towers.
export const Facade = { plain: 0, display: 1, stone: 2, glass: 3, balcony: 4 } as const;
export type FacadeKind = typeof Facade[keyof typeof Facade];

/** Choose neighbours in street order, independent of depth sorting, raster
 * size and the ambient lighting sequence. Use a separate seed so the city lights never move. */
export function planFacades(buildings: readonly Building[], theme: ThemeId, seed: number) {
  const result = new Map<string, FacadeKind>();
  const random = mulberry32(seed + "|facades");
  const { plain, display, stone, glass, balcony } = Facade;
  const palette = theme === "winter-letter" ? [stone, balcony]
    : theme === "harbor-lights" ? [stone, glass]
    : theme === "neon-future" ? [glass, balcony]
    : [stone, glass, balcony];
  let previous: FacadeKind = plain;
  for (const b of [...buildings].sort((a, b) => a.x - b.x)) {
    let kind: FacadeKind;
    if (b.isDisplay) kind = display;
    else if (theme === "minimal-noir" || b.harborRoof?.kind === "lighthouse" || b.windowCols < 4) kind = plain;
    else {
      const choices = palette.filter(k => k !== previous);
      kind = choices[Math.floor(random() * choices.length)]!;
    }
    result.set(b.id, kind);
    previous = kind;
  }
  return result;
}

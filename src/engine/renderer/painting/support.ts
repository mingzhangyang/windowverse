// How the two painted themes get their painter.
// In the main bundle, so it stays tiny: the painter is the lazy ./kit chunk.
import { CANVAS_ONLY_THEMES } from "../gl/glSupport";
import type * as Kit from "./kit";

/** Null if the theme is no painting. Null too if the painter cannot load:
 *  the letter is then lit on a plain city, in the theme's colours. */
export const loadPaintingKit = async (theme: string): Promise<typeof Kit | null> =>
  CANVAS_ONLY_THEMES.has(theme) ? import("./kit").catch(() => null) : null;

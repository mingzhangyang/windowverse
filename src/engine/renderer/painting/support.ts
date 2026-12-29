// Whether the two painted themes are shown as paintings, and how that loads.
// In the main bundle, so it stays tiny: the painter is the lazy ./kit chunk.
import { CANVAS_ONLY_THEMES } from "../gl/glSupport";
import type * as Kit from "./kit";

/** The painted themes are paintings; `?painting=0` shows the look they had. */
export const PAINTING_BY_DEFAULT: boolean = true;

let asked: boolean | null = null;
/** For tools and tests: show the paintings whatever the address says (null: ask it). */
export function setPainting(value: boolean | null): void { asked = value; }

export function wantsPainting(theme: string): boolean {
  if (!CANVAS_ONLY_THEMES.has(theme)) return false;
  const p = asked === null ? new URLSearchParams((globalThis as { location?: Location }).location?.search ?? "").get("painting") : null;
  return asked ?? (p === null ? PAINTING_BY_DEFAULT : p !== "0");
}

/** Null if it cannot load; the show then keeps the look it has. */
export const loadPaintingKit = (): Promise<typeof Kit | null> => import("./kit").catch(() => null);

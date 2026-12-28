// U26f · Whether the world-space renderer may draw a show, and how it loads.
//
// This module is in the main bundle and stays tiny: the renderer itself is
// the lazily loaded ./stage chunk, fetched only when the page wants it and
// the show qualifies. Everything else keeps the production path.
import { BLUEPRINT_THEMES, GOLD_LAYOUT, HARBOR_LAYOUT, MOON_LAYOUT, NEON_LAYOUT, NOIR_LAYOUT, WATERFRONT_LAYOUT, WINTER_LAYOUT, isBlueprintLayout } from "../../city/city";
import type { ShowConfig } from "../../config/showConfig";
import { glEnvironment, GlSlowFrameGuard, rendererPreference } from "../gl/glSupport";
import type * as Stage from "./stage";

/** What the engine knows about the show it has loaded. */
export interface WorldCandidate {
  /** an interactive presentation player (not a raw content tool) */
  presentation: boolean;
  /** the U28b clock: opening, letter and closing on one timeline */
  fullClock: boolean;
}

/** The blueprint layouts the player may hand to the world city. A layout is
 *  listed here once its world form has been reviewed: 鎏金水岸 on 2026-12-20,
 *  the other five on 2026-12-21 (quality accepted, to be refined later),
 *  and the waterfront, now the city of new letters, on 2026-12-28.
 *  Handing a show to the world city still needs `wantsWorld`. */
export const WORLD_LAYOUTS: ReadonlySet<string> = new Set([
  GOLD_LAYOUT, WATERFRONT_LAYOUT, WINTER_LAYOUT, HARBOR_LAYOUT, NEON_LAYOUT, NOIR_LAYOUT, MOON_LAYOUT,
]);

/** Pure: can the world city draw this show? Only a listed blueprint city,
 *  and only on the U28b clock. */
export function worldEligible(cfg: ShowConfig, c: WorldCandidate): boolean {
  const layout = cfg.city.layout;
  return c.presentation && c.fullClock && WORLD_LAYOUTS.has(layout)
    && isBlueprintLayout(layout) && cfg.theme === BLUEPRINT_THEMES[layout]
    && cfg.city.textFit === "1" && cfg.camera.track === "2";
}

let disabled: string | null = null;
let stage: typeof Stage | null = null;
let loading: Promise<typeof Stage | null> | null = null;

/** The switch, on since 2026-12-24: every page draws qualifying shows in
 *  world space, and `?renderer=webgl` or `?renderer=2d` keeps it out. Set it
 *  to false to go back to the production renderer everywhere; then only
 *  `?renderer=world` and `?renderer=world-auto` draw in world space. */
export const WORLD_BY_DEFAULT: boolean = true;

/** Does this page draw qualifying shows in world space? */
export function wantsWorld(): boolean {
  const p = rendererPreference();
  return (p === "world" || p === "world-auto" || (WORLD_BY_DEFAULT && p === "auto")) && !disabled && glEnvironment();
}

let explicit: boolean | null = null;
/** Was the world renderer asked for by name (`?renderer=world`)? Then it
 *  stays at full resolution whatever frames cost, like `?renderer=webgl`.
 *  Otherwise it adapts, and slow frames hand the show back.
 *  `setWorldExplicit(null)` restores the page's own answer. */
export function worldExplicit(): boolean { return explicit ?? rendererPreference() === "world"; }
export function setWorldExplicit(value: boolean | null): void { explicit = value; }

/** Feed one world frame's whole cost (CPU, submission and the copy onto the
 *  stage, or the GPU's time when larger) to `guard`. True once the show
 *  should leave the world renderer: the frames stayed slow and the renderer
 *  was not asked for by name. `spent`: no smaller drawing buffer is left to
 *  try (./pacer), so a slow frame counts. */
export function worldFramesTooSlow(guard: GlSlowFrameGuard, frameMs: number, spent = true): boolean {
  const slow = guard.note(frameMs, spent ? 2 : 0);
  return slow && !worldExplicit();
}

/** Turn the world renderer off for the rest of this page. */
export function disableWorld(reason: string): void {
  if (disabled) return;
  disabled = reason;
  (globalThis as any).console?.info?.(`[skyletter] world renderer off, using the production renderer: ${reason}`);
}
export function worldDisabledReason(): string | null { return disabled; }
/** For tests: forget the page-level state. */
export function resetWorldSupport(): void { disabled = null; explicit = null; }

/** Load the renderer chunk once (null if it cannot load). */
export function loadWorldStage(): Promise<typeof Stage | null> {
  if (stage) return Promise.resolve(stage);
  loading ??= import("./stage").then(
    (m) => (stage = m),
    (e: unknown) => {
      disableWorld(`renderer chunk failed to load (${e instanceof Error ? e.message : String(e)})`);
      return null;
    },
  );
  return loading;
}

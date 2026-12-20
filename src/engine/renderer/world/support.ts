// U26f · Whether the world-space renderer may draw a show, and how it loads.
//
// This module is in the main bundle and stays tiny: the renderer itself is
// the lazily loaded ./stage chunk, fetched only when `?renderer=world` asks
// for it and the show qualifies. Everything else keeps the production path.
import { GOLD_LAYOUT } from "../../city/city";
import type { ShowConfig } from "../../config/showConfig";
import { glEnvironment, rendererPreference } from "../gl/glSupport";
import type * as Stage from "./stage";

/** What the engine knows about the show it has loaded. */
export interface WorldCandidate {
  /** an interactive presentation player (not a raw content tool) */
  presentation: boolean;
  /** the U28b clock: opening, letter and closing on one timeline */
  fullClock: boolean;
}

/** Pure: can the world city draw this show? Only the midnight-gold blueprint
 *  exists in world space, and only on the U28b camera track. */
export function worldEligible(cfg: ShowConfig, c: WorldCandidate): boolean {
  return c.presentation && c.fullClock && cfg.theme === "midnight-gold" && cfg.city.layout === GOLD_LAYOUT
    && cfg.city.textFit === "1" && cfg.camera.track === "2" && cfg.camera.mode === "auto";
}

let disabled: string | null = null;
let stage: typeof Stage | null = null;
let loading: Promise<typeof Stage | null> | null = null;

/** Opt-in for now: `?renderer=world`. */
export function wantsWorld(): boolean {
  return rendererPreference() === "world" && !disabled && glEnvironment();
}

/** Turn the world renderer off for the rest of this page. */
export function disableWorld(reason: string): void {
  if (disabled) return;
  disabled = reason;
  (globalThis as any).console?.info?.(`[skyletter] world renderer off, using the production renderer: ${reason}`);
}
export function worldDisabledReason(): string | null { return disabled; }
/** For tests: forget the page-level state. */
export function resetWorldSupport(): void { disabled = null; }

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

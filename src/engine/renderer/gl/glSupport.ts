// U19c: which renderer draws the city.
//
// The light-first WebGL2 renderer (./glBackend, its own lazily loaded
// chunk) is CanvasRenderer's preferred backend; Canvas 2D is the fallback
// and stays the reference for tests and headless tools. This module is in
// the main bundle and holds only the decision and the loader, so the first
// paint does not wait for (or pay for) the GPU code.
//
// Canvas 2D draws when:
// - the user or a tool asked for it (`setRendererPreference("canvas2d")`,
//   `?renderer=2d`);
// - the host has no WebGL2 (Node tests, headless scripts that inject a
//   canvas factory, old browsers);
// - the theme is one of the two paintings (../painting), which are 2D;
// - the GPU path failed for this page: no float render targets, only a
//   software rasterizer, a shader that would not compile, a lost context,
//   or frames that stayed too slow at the lowest quality.
import { getCanvasFactory } from "../canvasFactory";
import type * as Backend from "./glBackend";

/** "auto" draws blueprint cities with the U26f world-space renderer, which
 *  adapts its resolution and hands slow shows back, and everything else with
 *  the WebGL2 and Canvas 2D paths below. "world-auto" asks for the same even
 *  if the default is switched off (WORLD_BY_DEFAULT in ../world/support);
 *  "world" keeps that renderer whatever its frames cost. All of them fall
 *  back to the paths below when it cannot draw. "webgl" and "canvas2d" never
 *  use it. */
export type RendererPreference = "auto" | "webgl" | "canvas2d" | "world" | "world-auto";
export type RendererBackend = "webgl2" | "canvas2d";

/** The two themes that are paintings: laid by a brush in 2D (../painting). */
export const CANVAS_ONLY_THEMES: ReadonlySet<string> = new Set(["painted-night", "starry-night"]);

/** Read `?renderer=2d|webgl|world|world-auto|auto` (also `canvas2d`, `gl`, `webgl2`). */
export function parseRendererPreference(value: string | null | undefined): RendererPreference | null {
  switch ((value ?? "").trim().toLowerCase()) {
    case "2d": case "canvas": case "canvas2d": return "canvas2d";
    case "gl": case "webgl": case "webgl2": return "webgl";
    case "world": return "world";
    case "world-auto": return "world-auto";
    case "auto": return "auto";
    default: return null;
  }
}

export interface BackendChoiceInput {
  preference: RendererPreference;
  /** why the GPU path was turned off for this page, if it was */
  disabled: string | null;
  themeId: string;
  /** the host can create WebGL2 canvases (a browser, not a Node tool) */
  environment: boolean;
}

/** Pure: should this frame be drawn by the WebGL2 backend? */
export function chooseBackend(i: BackendChoiceInput): RendererBackend {
  if (i.preference === "canvas2d" || !i.environment || i.disabled) return "canvas2d";
  if (CANVAS_ONLY_THEMES.has(i.themeId)) return "canvas2d";
  return "webgl2";
}

/** A GPU frame slower than this at quality 2 counts towards leaving the GPU path. */
export const GL_SLOW_FRAME_MS = 34;
/** Net slow frames (each fast one pays back two) before Canvas 2D takes over. */
export const GL_SLOW_FRAMES = 240;

/** Pure: has the GPU path stayed too slow at the lowest quality? Fed the
 *  whole cost of each WebGL2 frame (CPU, submission and copy, or the GPU
 *  time when that is larger), so a frame is slow whichever side is. */
export class GlSlowFrameGuard {
  private streak = 0;
  /** True once the show should leave the GPU path. */
  note(frameMs: number, quality: 0 | 1 | 2): boolean {
    if (quality === 2 && frameMs > GL_SLOW_FRAME_MS) this.streak++;
    else this.streak = Math.max(0, this.streak - 2);
    return this.streak > GL_SLOW_FRAMES;
  }
  reset(): void { this.streak = 0; }
  get slowFrames(): number { return this.streak; }
}

let preference: RendererPreference = "auto";
let disabled: string | null = null;
let backend: typeof Backend | null = null;
let loading: Promise<typeof Backend | null> | null = null;

export function setRendererPreference(p: RendererPreference): void { preference = p; }
export function rendererPreference(): RendererPreference { return preference; }

/** Turn the GPU path off for the rest of this page. */
export function disableGl(reason: string): void {
  if (disabled) return;
  disabled = reason;
  (globalThis as any).console?.info?.(`[skyletter] WebGL2 renderer off, using Canvas 2D: ${reason}`);
}
export function glDisabledReason(): string | null { return disabled; }

/** For tests: forget the page-level state. */
export function resetGlSupport(): void {
  preference = "auto";
  disabled = null;
}

/** A browser that can make WebGL2 canvases (and not a headless host that
 *  injected its own 2D canvas factory). */
export function glEnvironment(): boolean {
  const g = globalThis as any;
  if (getCanvasFactory()) return false;
  if (typeof g.WebGL2RenderingContext === "undefined") return false;
  return Boolean(g.document?.createElement) || typeof g.OffscreenCanvas !== "undefined";
}

export function wantsGl(themeId: string): boolean {
  return chooseBackend({ preference, disabled, themeId, environment: glEnvironment() }) === "webgl2";
}

/** Load the backend chunk once (null if it cannot load). */
export function loadGlBackend(): Promise<typeof Backend | null> {
  if (backend) return Promise.resolve(backend);
  loading ??= import("./glBackend").then(
    (m) => (backend = m),
    (e: unknown) => {
      disableGl(`renderer chunk failed to load (${e instanceof Error ? e.message : String(e)})`);
      return null;
    },
  );
  return loading;
}

/** The backend if it has already loaded (never waits). */
export function glBackendModule(): typeof Backend | null { return backend; }

/** Load the backend and bring up its GPU context (shaders compiled), so a
 *  show's first frame is drawn by the renderer it will keep. Resolves false
 *  when Canvas 2D will draw this theme. */
export async function prepareGl(themeId: string): Promise<boolean> {
  if (!wantsGl(themeId)) return false;
  const m = await loadGlBackend();
  if (!m || !wantsGl(themeId)) return false;
  return m.prepareContext(preference === "webgl");
}

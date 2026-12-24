// The page's one world-space GL renderer. Every show, edit and export draws
// through the same context, so shaders compile once and a new letter only
// uploads its own city. It is freed a little after its last user has gone.
import { softwareRasterizer } from "../gl/softwareGpu";
import { createGpuClock, type GpuClock } from "./gpuClock";
import { beginRenderer, type WorldRenderer } from "./renderer";
import { disableWorld, worldDisabledReason, worldExplicit } from "./support";

/** Kept this long without a user: a composer edit reloads the show. */
export const IDLE_MS = 10000;

interface Gpu {
  canvas: HTMLCanvasElement;
  renderer: WorldRenderer | null;
  clock: GpuClock | null;
  lost: boolean;
  /** the context came back empty: build on the next draw */
  rebuild: boolean;
  /** whose city is uploaded */
  scene: object | null;
}
let gpu: Gpu | null = null;
let starting: Promise<boolean> | null = null;
let idle: ReturnType<typeof setTimeout> | undefined;
let builds = 0;
const users = new Map<object, () => void>();

/** How many times the GL renderer has been built on this page. */
export function gpuBuilds(): number { return builds; }

function newCanvas(): Gpu {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 1;
  const made: Gpu = { canvas, renderer: null, clock: null, lost: false, rebuild: false, scene: null };
  canvas.addEventListener("webglcontextlost", (e) => {
    if (gpu !== made) return;
    e.preventDefault();
    drop(made);
    made.lost = true;
  });
  canvas.addEventListener("webglcontextrestored", () => {
    if (gpu !== made) return;
    made.lost = false;
    made.rebuild = true;
    for (const redraw of [...users.values()]) redraw();
  });
  return made;
}
function drop(g: Gpu): void {
  g.clock?.destroy();
  g.renderer?.destroy();
  g.clock = g.renderer = g.scene = null;
}
function adopt(g: Gpu, renderer: WorldRenderer): void {
  g.renderer = renderer;
  g.clock = createGpuClock(renderer.gl);
  g.rebuild = false;
  builds++;
}
function expire(): void {
  clearTimeout(idle);
  idle = setTimeout(dispose, IDLE_MS);
}
function dispose(): void {
  clearTimeout(idle);
  const g = gpu;
  gpu = starting = null;
  if (!g) return;
  const gl = g.renderer?.gl;
  drop(g);
  // Give the memory back now, not at the next garbage collection.
  if (gl && !g.lost) gl.getExtension("WEBGL_lose_context")?.loseContext();
}

/** The GPU path itself is broken, so no show on this page will do better. */
export function gpuFailed(reason: string): void {
  disableWorld(reason);
  dispose();
}
const message = (e: unknown) => e instanceof Error ? e.message : String(e);

/** Bring the renderer up without blocking on the shader compiler. */
export function startGpu(): Promise<boolean> {
  if (!users.size) expire();
  return starting ??= (async () => {
    const g = gpu = newCanvas();
    try {
      const next = beginRenderer(g.canvas, {}, true, (gl) => {
        const software = worldExplicit() ? null : softwareRasterizer(gl);
        if (software) throw Error(`only a software rasterizer (${software})`);
      });
      while (gpu === g && !g.lost && !next.compiled) await new Promise((r) => setTimeout(r, 8));
      if (gpu !== g) { next.destroy(); return false; }
      // Lost while compiling: `currentGpu` builds it once it is restored.
      if (g.lost) { next.destroy(); return true; }
      adopt(g, next.finish());
      return true;
    } catch (e) {
      if (gpu === g) gpuFailed(`the context could not start (${message(e)})`);
      return false;
    }
  })();
}

/** The renderer if it can draw now. After a lost context has come back it is
 *  rebuilt here, in one go: the show is waiting on a stand-in frame. */
export function currentGpu(): (Gpu & { renderer: WorldRenderer }) | null {
  const g = gpu;
  if (!g || g.lost) return null;
  if (!g.renderer) {
    if (!g.rebuild) return null;
    try { adopt(g, beginRenderer(g.canvas, {}, true).finish()); } catch (e) {
      gpuFailed(`the context could not restart (${message(e)})`);
      return null;
    }
  }
  return g as Gpu & { renderer: WorldRenderer };
}

/** `redraw`: a frame this user had to do without can be drawn now. */
export function retainGpu(user: object, redraw: () => void): void {
  clearTimeout(idle);
  users.set(user, redraw);
}
export function releaseGpu(user: object): void {
  if (!users.delete(user) || users.size) return;
  if (worldDisabledReason()) dispose();
  else expire();
}

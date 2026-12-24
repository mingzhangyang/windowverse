// What the GPU spends on a world frame: the timer query's answer where the
// browser has one, otherwise how long the last frame has kept the GPU busy.
// Results arrive a few frames late; the caller only wants the trend.
import { pollTimerQueries } from "../gl/timerQueries";

/** A frame drawn longer ago than this (paused, hidden tab) says nothing. */
const STALE_MS = 250;
const BUSY_MAX_MS = 100;

export interface GpuClock {
  begin(): void;
  end(): void;
  /** milliseconds for a recent frame, 0 while unknown */
  readonly ms: number;
  destroy(): void;
}

export function createGpuClock(gl: WebGL2RenderingContext, now: () => number = () => performance.now()): GpuClock {
  const timer = gl.getExtension("EXT_disjoint_timer_query_webgl2") as { TIME_ELAPSED_EXT: number; GPU_DISJOINT_EXT: number } | null;
  const queries: WebGLQuery[] = [];
  let timed: number | null = null, busy = 0, timing = false;
  let fence: WebGLSync | null = null, fenced = 0;
  return {
    get ms() { return timed ?? busy; },
    begin() {
      if (fence) {
        const waited = now() - fenced;
        busy = gl.clientWaitSync(fence, 0, 0) === gl.TIMEOUT_EXPIRED && waited <= STALE_MS ? Math.min(waited, BUSY_MAX_MS) : 0;
        gl.deleteSync(fence);
        fence = null;
      }
      if (!timer) return;
      timed = pollTimerQueries(gl, timer, queries, timed).ms;
      const q = queries.length > 3 ? null : gl.createQuery();
      if (!q) return;
      gl.beginQuery(timer.TIME_ELAPSED_EXT, q);
      queries.push(q);
      timing = true;
    },
    end() {
      if (timing) gl.endQuery(timer!.TIME_ELAPSED_EXT);
      timing = false;
      fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      fenced = now();
      gl.flush();
    },
    destroy() {
      if (fence) gl.deleteSync(fence);
      fence = null;
      for (const q of queries.splice(0)) gl.deleteQuery(q);
    },
  };
}

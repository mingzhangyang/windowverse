import { afterEach, expect, it, vi } from "vitest";
import { Player } from "../../src/app/player";

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

/** One second of a playing show on a screen of `hz`, its clock rounded to `grain` ms. */
function second(hz: number, grain: number) {
  let next: FrameRequestCallback | null = null;
  vi.stubGlobal("window", { devicePixelRatio: 1, addEventListener() {}, removeEventListener() {} });
  vi.stubGlobal("document", { hidden: false, addEventListener() {}, removeEventListener() {} });
  vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => { next = cb; return 1; });
  vi.stubGlobal("cancelAnimationFrame", () => { next = null; });
  const player = new Player({ width: 640, height: 360, getContext: () => null, dataset: {} } as unknown as HTMLCanvasElement);
  const { engine } = player, at: number[] = [];
  let now = 0, clocks = 0;
  engine.city = {} as typeof engine.city;
  vi.spyOn(engine, "play").mockImplementation(() => {});
  vi.spyOn(engine, "isPlaying", "get").mockReturnValue(true);
  vi.spyOn(engine, "looping", "get").mockReturnValue(true);
  vi.spyOn(engine, "elapsedMs", "get").mockImplementation(() => now);
  vi.spyOn(engine, "renderAt").mockImplementation(() => { at.push(now); });
  player.statusEveryFrames = Infinity;
  player.onClock = (reset) => { if (!reset) clocks++; };
  player.play();
  for (let i = 0; i < hz; i++) {
    now = Math.round(1000 * i / hz / grain) * grain;
    const cb = next as FrameRequestCallback | null; next = null;
    cb!(now);
  }
  const gaps = at.slice(1).map((t, i) => t - at[i]!);
  return { frames: at.length, clocks, uneven: Math.max(...gaps) - Math.min(...gaps) };
}

it.each([[30, 30], [60, 60], [90, 90], [100, 100], [120, 60], [144, 72], [165, 83], [240, 80]])("a %i Hz screen gets %i evenly spaced frames a second", (hz, frames) => {
  for (const grain of [.1, 1]) { // Safari and Firefox round the clock to 1 ms
    const r = second(hz, grain);
    expect(r.frames).toBe(frames);
    expect(r.uneven).toBeLessThanOrEqual(2 * grain);
    expect(r.clocks).toBe(hz); // the sound follows every refresh
  }
});

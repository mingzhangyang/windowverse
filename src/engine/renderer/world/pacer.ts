// How sharply the world is drawn: fewer pixels before fewer effects, and
// only as far as this GPU needs. The scene is always the same; a lower step
// draws it smaller and the stage scales it up.

/** Drawing-buffer scale per step, relative to the stage's own pixels. */
export const SCALES: readonly number[] = [1, 0.8, 0.64, 0.5];
/** The shorter side never drops below this many pixels: panes stay panes. */
export const MIN_SIDE = 540;
/** A GPU frame above this (sustained) steps down; the step that is predicted
 *  to land under TARGET_MS is taken at once. */
export const SLOW_MS = 24, TARGET_MS = 18;
/** A finer step must be predicted to stay under this to be tried again. */
export const ROOM_MS = 13;
const SLOW_FRAMES = 20, ROOM_FRAMES = 240;
/** Timer results lag a few frames, and a new size starts with a cold one. */
const SETTLE_FRAMES = 8;
/** Stepping down again within this many frames of stepping up means the
 *  prediction was wrong: that finer step is not tried again. */
const REGRET_FRAMES = 900;

/** The scales that differ for a stage whose shorter side is `side` pixels. */
export function scalesFor(side: number): number[] {
  const least = Math.min(1, MIN_SIDE / Math.max(1, side));
  return [...new Set(SCALES.map((s) => Math.max(s, least)))];
}

/** Pure: which step to draw at, given what the GPU spent on past frames. */
export class Pacer {
  private ema = 0;
  private skip = SETTLE_FRAMES;
  private slow = 0;
  private room = 0;
  private finest = 0;
  private sinceUp = Infinity;
  private at = 0;
  private scales: readonly number[] = [1];

  /** Start `step` steps below full size (a constrained device's hint). */
  constructor(private wanted = 0) {}

  /** The scale for a stage of w × h pixels. */
  scale(w: number, h: number): number {
    this.scales = scalesFor(Math.min(w, h));
    this.at = Math.min(this.wanted, this.scales.length - 1);
    return this.scales[this.at]!;
  }
  get step(): number { return this.at; }
  /** No smaller size is left for this stage. */
  get lowest(): boolean { return this.at >= this.scales.length - 1; }

  private move(step: number): void {
    this.wanted = this.at = step;
    this.skip = SETTLE_FRAMES;
    this.ema = this.slow = this.room = 0;
  }
  /** Feed one frame's GPU time; true when the step changed. */
  note(gpuMs: number): boolean {
    this.sinceUp++;
    if (this.skip > 0) { this.skip--; return false; }
    this.ema = this.ema ? this.ema * 0.9 + gpuMs * 0.1 : gpuMs;
    const now = this.scales[this.at]!;
    const cost = (step: number) => this.ema * (this.scales[step]! / now) ** 2;
    this.slow = this.ema > SLOW_MS ? this.slow + 1 : 0;
    this.room = this.at > this.finest && cost(this.at - 1) < ROOM_MS ? this.room + 1 : 0;
    if (this.slow >= SLOW_FRAMES && !this.lowest) {
      if (this.sinceUp < REGRET_FRAMES) this.finest = this.at + 1;
      let step = this.at + 1;
      while (step < this.scales.length - 1 && cost(step) > TARGET_MS) step++;
      this.move(step);
      return true;
    }
    if (this.room >= ROOM_FRAMES) {
      this.move(this.at - 1);
      this.sinceUp = 0;
      return true;
    }
    return false;
  }
}

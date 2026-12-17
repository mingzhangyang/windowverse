import type { CityLightEngineImpl } from "../engine/engine";
import type { ShowPerformance } from "../letter/director";
import type { Track } from "./score";
import type { Passage } from "./synthesis";
export { noteFrequency, THEME_TONES } from "./score";

/** The part of the engine the sound reads. */
export interface SoundClock {
  readonly isPlaying: boolean;
  readonly elapsedMs: number;
  readonly durationMs: number;
  readonly cycleIndex?: number;
  readonly schedule: { loop: boolean } | null;
  transportAt(t: number): { phase: string; segment: { index: number }; unit?: { kind: string } | undefined; presentationPhase?: string } | null;
}

/** Which unit is lit right now, as a key that changes on every new unit,
 *  loop pass included; null when nothing is lit. */
export function litKey(clock: SoundClock): string | null {
  const t = clock.elapsedMs;
  const at = clock.transportAt(t);
  if (!at || !at.unit || (at.phase !== "enter" && at.phase !== "hold")) return null;
  const pass = clock.cycleIndex ?? (clock.schedule?.loop && clock.durationMs > 0 ? Math.floor(t / clock.durationMs) : 0);
  return `${pass}:${at.segment.index}`;
}

/**
 * Decide whether a frame should ring a note. A note rings when a unit
 * starts being lit while the show plays. Turning sound on, pausing and
 * paused scrubbing only re-sync the key, so they never ring.
 */
export function cueFor(lastKey: string | null, key: string | null, playing: boolean): boolean {
  return playing && key !== null && key !== lastKey;
}

export type Engine = Pick<CityLightEngineImpl, "config" | "schedule" | "units" | "momentAt" | "elapsedMs" |
  "playbackSpeed" | "looping" | "isPlaying" | "transportAt" | "reducedMotion" | "openingMs">;

export class Mix {
  captureLeadMs = 0;
  readonly limiter: DynamicsCompressorNode;
  readonly tracks: Record<Track, GainNode>;

  constructor(readonly ctx: AudioContext, levels: Record<Track, number>, monitor: boolean) {
    const bus = ctx.createGain();
    const track = (level: number) => {
      const gain = ctx.createGain();
      gain.gain.value = level;
      gain.connect(bus);
      return gain;
    };
    this.tracks = { ambient: track(levels.ambient), city: track(levels.city),
      lights: track(levels.lights), music: track(levels.music) };
    this.limiter = ctx.createDynamicsCompressor();
    this.limiter.threshold.value = -6;
    this.limiter.knee.value = 0;
    this.limiter.ratio.value = 20;
    this.limiter.attack.value = 0.003;
    this.limiter.release.value = 0.12;
    bus.connect(this.limiter);
    if (monitor) this.limiter.connect(ctx.destination);
  }
}

export class LetterSound {
  private mix?: Mix;
  private passage?: Passage;
  private synth?: typeof import("./synthesis");
  private tap?: MediaStreamAudioDestinationNode;
  private show?: ShowPerformance;
  private levels = { ambient: 1, city: 1, lights: 1, music: 1 };
  private on = false;

  constructor(private clock: () => Engine | null, private onChange?: (on: boolean) => void) {}

  static get supported(): boolean {
    return typeof audioConstructor() === "function";
  }

  setShow(show?: ShowPerformance) {
    if (this.show === show) return;
    this.show = show;
    this.sync(true);
  }

  setGain(track: Track, value: number) {
    if (!Number.isFinite(value)) return;
    this.levels[track] = Math.min(1, Math.max(0, value));
    const mix = this.mix;
    if (mix) mix.tracks[track].gain.setTargetAtTime(this.levels[track], mix.ctx.currentTime, 0.012);
  }

  // Player calls this on frames and immediately on transport changes.
  sync = (reset = false, fromMs?: number): void => {
    const mix = this.mix;
    if (!mix || !this.synth) return;
    try {
      const engine = this.clock();
      if (reset || !engine?.isPlaying || mix.ctx.state !== "running") {
        this.passage?.stop();
        this.passage = undefined;
      }
      if (!engine?.isPlaying || !engine.schedule?.totalMs || !engine.config || mix.ctx.state !== "running") return;
      this.passage ??= new this.synth.Passage(mix, engine, fromMs ?? engine.elapsedMs, this.show);
      this.passage.update(engine, this.show);
    } catch {
      this.disable();
    }
  };

  toggle() {
    if (this.on) this.disable();
    else this.enable();
  }

  private open(monitor: boolean) {
    if (this.mix) return this.mix;
    const Ctor = audioConstructor()!;
    const ctx = new Ctor();
    try {
      this.mix = new Mix(ctx, this.levels, monitor);
      ctx.onstatechange = () => this.sync();
      document.addEventListener("visibilitychange", this.visibility);
      return this.mix;
    } catch (error) {
      void ctx.close().catch(() => {});
      throw error;
    }
  }

  private visibility = () => {
    const ctx = this.mix?.ctx;
    if (!ctx) return;
    if (document.hidden) void ctx.suspend().catch(() => {});
    else void ctx.resume().catch(() => { if (ctx === this.mix?.ctx) this.disable(); });
  };

  // Resume within the click, before waiting for the optional synthesis code.
  private async activate(mix: Mix) {
    const [, synth] = await Promise.all([mix.ctx.resume(), import("./synthesis")]);
    if (this.mix === mix) {
      this.synth = synth;
      this.sync();
    }
  }

  async enable() {
    if (this.on || this.tap) return;
    try {
      const mix = this.open(true);
      this.on = true;
      this.onChange?.(true);
      try { await this.activate(mix); }
      catch { if (this.mix === mix) this.disable(); }
    } catch { this.disable(); }
  }

  /** Capture the limited bus. A silent preview stays silent on speakers. */
  async capture(mime: string): Promise<MediaStreamTrack | undefined> {
    let tap: MediaStreamAudioDestinationNode | undefined;
    try {
      const mix = this.open(this.on);
      tap = this.tap = mix.ctx.createMediaStreamDestination();
      mix.limiter.connect(tap);
      const ready = await Promise.race([
        this.activate(mix).then(() => true),
        new Promise<false>(resolve => setTimeout(() => resolve(false), 1500)),
      ]);
      if (tap !== this.tap) return;
      const track = tap.stream.getAudioTracks()[0];
      if (ready && mix.ctx.state === "running" && track?.readyState === "live") {
        // Chromium WebM attacks lagged video by 33–42 ms (scripts/u25-sync.mjs).
        // Advance by a conservative 20 ms only while capturing Opus.
        mix.captureLeadMs = mime.includes("opus") ? 20 : 0;
        return track;
      }
    } catch { /* caller falls back to canvas only */ }
    // A rejected resume may arrive after cancellation and a new capture.
    if (tap === this.tap) this.releaseCapture();
  }

  releaseCapture() {
    if (this.mix) this.mix.captureLeadMs = 0;
    if (this.tap) {
      try { this.mix?.limiter.disconnect(this.tap); } catch { /* connection failed */ }
      for (const track of this.tap.stream.getTracks()) track.stop();
      this.tap = undefined;
    }
    if (!this.on && this.mix) this.disable();
  }

  disable() {
    const mix = this.mix;
    this.on = false;
    this.onChange?.(false);
    if (!mix) return;
    document.removeEventListener("visibilitychange", this.visibility);
    mix.ctx.onstatechange = null;
    this.passage?.stop();
    this.passage = undefined;
    for (const track of this.tap?.stream.getTracks() ?? []) track.stop();
    this.mix = undefined;
    this.tap = undefined;
    setTimeout(() => void mix.ctx.close().catch(() => {}), 25);
  }

  destroy() { this.disable(); }
}

function audioConstructor() {
  const w = globalThis as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext };
  return w.AudioContext ?? w.webkitAudioContext;
}

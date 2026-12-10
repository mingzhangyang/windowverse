// U10: optional sound — a quiet night-city bed and one soft note per lit unit.
//
// Muted by default, on every page load; only a click on a Sound button
// starts it (the AudioContext is created inside that gesture, as browsers
// require). Everything is synthesized with Web Audio, so there are no files
// to download. Sound follows the stage clock rather than owning one: a
// small rAF loop, alive only while sound is on, reads the engine's position,
// so pause, seek, replay, speed and loops need no extra wiring. The bed
// fades out while the show is paused or the tab is hidden. Sound is a
// presentation layer: it never reaches the codec, posters, frame export or
// recordings (which stay silent).

import type { ThemeId } from "../engine/config/showConfig";
import { getTheme } from "../engine/themes/themes";

/** The part of the engine the sound reads. */
export interface SoundClock {
  readonly isPlaying: boolean;
  readonly elapsedMs: number;
  readonly durationMs: number;
  readonly cycleIndex?: number;
  readonly schedule: { loop: boolean } | null;
  transportAt(t: number): { phase: string; segment: { index: number }; unit?: { kind: string } | undefined; presentationPhase?: string } | null;
}

/** Root pitch (Hz) of each theme's pentatonic scale and the bed's character. */
export const THEME_TONES: Record<ThemeId, { root: number; minor: boolean; bed: number; noise: number }> = {
  "midnight-gold": { root: 293.66, minor: false, bed: 0.05, noise: 0.012 }, // D
  "neon-future": { root: 220.0, minor: true, bed: 0.05, noise: 0.018 }, // A minor
  "moonlit-city": { root: 329.63, minor: false, bed: 0.045, noise: 0.01 }, // E
  "winter-letter": { root: 392.0, minor: false, bed: 0.04, noise: 0.014 }, // G
  "harbor-lights": { root: 261.63, minor: false, bed: 0.05, noise: 0.02 }, // C, more water
  "minimal-noir": { root: 246.94, minor: true, bed: 0.035, noise: 0.008 }, // B minor
  "painted-night": { root: 349.23, minor: false, bed: 0.045, noise: 0.016 }, // F, soft rain bed
  "starry-night": { root: 311.13, minor: false, bed: 0.05, noise: 0.012 }, // E-flat, a wider night
};

const MAJOR = [0, 2, 4, 7, 9];
const MINOR = [0, 3, 5, 7, 10];
/** A gentle, repeating contour over the scale (degree indices, 0..9). */
const CONTOUR = [0, 2, 4, 3, 5, 4, 7, 6, 2, 4, 3, 1];

/** Frequency (Hz) of the note for unit `index` in `themeId`. Deterministic. */
export function noteFrequency(index: number, themeId: string | undefined, firework = false): number {
  const tone = THEME_TONES[getTheme(themeId).id];
  const scale = tone.minor ? MINOR : MAJOR;
  const step = CONTOUR[((index % CONTOUR.length) + CONTOUR.length) % CONTOUR.length]!;
  const semis = scale[step % 5]! + 12 * Math.floor(step / 5) - (firework ? 12 : 0);
  return tone.root * Math.pow(2, semis / 12);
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

type Ctx = AudioContext;

export class LetterSound {
  private ctx: Ctx | null = null;
  private master: GainNode | null = null;
  private bed: GainNode | null = null;
  private bedNodes: AudioScheduledSourceNode[] = [];
  private echo: DelayNode | null = null;
  private raf: number | null = null;
  private lastKey: string | null = null;
  private themeId: ThemeId = "midnight-gold";
  private bedTheme: ThemeId | null = null;
  private on = false;
  private bedPlaying: boolean | null = null;
  private boundVisibility = (): void => this.visibility();

  constructor(private clock: () => SoundClock | null, private onChange?: (on: boolean) => void) {}

  /** Web Audio exists in this browser. */
  static get supported(): boolean {
    const w = globalThis as { AudioContext?: unknown; webkitAudioContext?: unknown };
    return typeof (w.AudioContext ?? w.webkitAudioContext) === "function";
  }

  get enabled(): boolean {
    return this.on;
  }

  setTheme(themeId: string | undefined): void {
    this.themeId = getTheme(themeId).id;
    if (this.on && this.bedTheme !== this.themeId) this.startBed();
  }

  /** Call from a click handler: creating/resuming audio needs the gesture. */
  toggle(): boolean {
    if (this.on) this.disable();
    else this.enable();
    return this.on;
  }

  enable(): void {
    if (this.on || !LetterSound.supported) return;
    if (!this.ctx) {
      const w = globalThis as unknown as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext };
      const Ctor = (w.AudioContext ?? w.webkitAudioContext)!;
      this.ctx = new Ctor();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0;
      this.master.connect(this.ctx.destination);
      // A soft echo gives the notes a night-air tail.
      this.echo = this.ctx.createDelay(1);
      this.echo.delayTime.value = 0.32;
      const feedback = this.ctx.createGain();
      feedback.gain.value = 0.28;
      const wet = this.ctx.createGain();
      wet.gain.value = 0.35;
      this.echo.connect(feedback).connect(this.echo);
      this.echo.connect(wet).connect(this.master);
    }
    void this.ctx.resume().catch(() => {});
    this.on = true;
    const now = this.ctx.currentTime;
    this.master!.gain.cancelScheduledValues(now);
    this.master!.gain.setTargetAtTime(0.9, now, 0.25);
    this.startBed();
    const c = this.clock();
    this.lastKey = c ? litKey(c) : null;
    document.addEventListener("visibilitychange", this.boundVisibility);
    this.loop();
    this.onChange?.(true);
  }

  disable(): void {
    if (!this.on) return;
    this.on = false;
    if (this.raf !== null) cancelAnimationFrame(this.raf);
    this.raf = null;
    document.removeEventListener("visibilitychange", this.boundVisibility);
    const ctx = this.ctx;
    if (ctx && this.master) {
      this.master.gain.cancelScheduledValues(ctx.currentTime);
      this.master.gain.setTargetAtTime(0, ctx.currentTime, 0.12);
      const nodes = this.bedNodes;
      this.bedNodes = [];
      this.bedTheme = null;
      setTimeout(() => {
        for (const n of nodes) { try { n.stop(); } catch { /* already stopped */ } }
        if (!this.on) void ctx.suspend().catch(() => {});
      }, 700);
    }
    this.onChange?.(false);
  }

  destroy(): void {
    this.disable();
    const ctx = this.ctx;
    this.ctx = null;
    if (ctx) setTimeout(() => void ctx.close().catch(() => {}), 800);
  }

  private visibility(): void {
    if (!this.ctx) return;
    if (document.hidden) void this.ctx.suspend().catch(() => {});
    else if (this.on) void this.ctx.resume().catch(() => {});
  }

  private loop = (): void => {
    this.raf = null;
    if (!this.on) return;
    const c = this.clock();
    if (c && this.ctx && this.bed) {
      const playing = c.isPlaying;
      // Let the city fall quiet before the first lit note; no audio is required.
      const phase = c.transportAt(c.elapsedMs)?.presentationPhase;
      const bedPlaying = playing && phase !== "hush" && phase !== "silence" && phase !== "done";
      if (bedPlaying !== this.bedPlaying) {
        this.bedPlaying = bedPlaying;
        this.bed.gain.cancelScheduledValues(this.ctx.currentTime);
        this.bed.gain.setTargetAtTime(bedPlaying ? THEME_TONES[this.themeId].bed : 0, this.ctx.currentTime, bedPlaying ? 0.8 : 0.12);
      }
      const key = litKey(c);
      if (cueFor(this.lastKey, key, playing)) {
        const at = c.transportAt(c.elapsedMs);
        this.note(at!.segment.index, at!.unit?.kind === "firework");
      }
      this.lastKey = key;
    }
    this.raf = requestAnimationFrame(this.loop);
  };

  private startBed(): void {
    const ctx = this.ctx;
    if (!ctx || !this.master) return;
    const old = this.bedNodes;
    const oldBed = this.bed;
    if (oldBed) {
      oldBed.gain.setTargetAtTime(0, ctx.currentTime, 0.4);
      setTimeout(() => { for (const n of old) { try { n.stop(); } catch { /* stopped */ } } oldBed.disconnect(); }, 2000);
    }
    const tone = THEME_TONES[this.themeId];
    const bed = ctx.createGain();
    bed.gain.value = 0;
    const lowpass = ctx.createBiquadFilter();
    lowpass.type = "lowpass";
    lowpass.frequency.value = 520;
    lowpass.Q.value = 0.4;
    bed.connect(lowpass).connect(this.master);
    const nodes: AudioScheduledSourceNode[] = [];
    // A low open fifth, slightly detuned, with a slow swell.
    const third = tone.minor ? 3 : 4;
    for (const [semis, detune, level] of [[-24, -4, 0.5], [-17, 3, 0.32], [-12 + third, 5, 0.12]] as const) {
      const osc = ctx.createOscillator();
      osc.type = "triangle";
      osc.frequency.value = tone.root * Math.pow(2, semis / 12);
      osc.detune.value = detune;
      const g = ctx.createGain();
      g.gain.value = level;
      const lfo = ctx.createOscillator();
      lfo.frequency.value = 0.05 + nodes.length * 0.021;
      const lfoGain = ctx.createGain();
      lfoGain.gain.value = level * 0.35;
      lfo.connect(lfoGain).connect(g.gain);
      osc.connect(g).connect(bed);
      osc.start();
      lfo.start();
      nodes.push(osc, lfo);
    }
    // Distant city / water: brown noise, heavily filtered.
    const seconds = 4;
    const buf = ctx.createBuffer(1, ctx.sampleRate * seconds, ctx.sampleRate);
    const data = buf.getChannelData(0);
    let last = 0;
    let seed = 0x2f6b1d;
    for (let i = 0; i < data.length; i++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      last = (last + 0.02 * (seed / 0x80000000 - 1)) / 1.02;
      data[i] = last * 3.5;
    }
    const noise = ctx.createBufferSource();
    noise.buffer = buf;
    noise.loop = true;
    const ng = ctx.createGain();
    ng.gain.value = tone.noise / 0.05;
    noise.connect(ng).connect(bed);
    noise.start();
    nodes.push(noise);
    this.bed = bed;
    this.bedPlaying = null;
    this.bedNodes = nodes;
    this.bedTheme = this.themeId;
  }

  /** One soft bell-like note: a sine with a quiet octave, a quick bloom and a long fall. */
  private note(index: number, firework: boolean): void {
    const ctx = this.ctx;
    if (!ctx || !this.master || !this.echo) return;
    const f = noteFrequency(index, this.themeId, firework);
    const t0 = ctx.currentTime + 0.01;
    const env = ctx.createGain();
    env.gain.setValueAtTime(0, t0);
    env.gain.linearRampToValueAtTime(firework ? 0.16 : 0.12, t0 + 0.04);
    env.gain.exponentialRampToValueAtTime(0.0008, t0 + (firework ? 3.2 : 2.4));
    env.connect(this.master);
    env.connect(this.echo);
    const partials: [number, number][] = firework ? [[1, 1], [2, 0.3], [3.01, 0.12], [4.2, 0.06]] : [[1, 1], [2, 0.22], [3, 0.06]];
    for (const [mult, level] of partials) {
      const osc = ctx.createOscillator();
      osc.type = "sine";
      osc.frequency.value = f * mult;
      const g = ctx.createGain();
      g.gain.value = level;
      osc.connect(g).connect(env);
      osc.start(t0);
      osc.stop(t0 + 3.4);
    }
  }
}

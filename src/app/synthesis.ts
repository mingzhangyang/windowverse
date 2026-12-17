import type { Engine, Mix } from "./sound";
import type { ShowPerformance } from "../letter/director";
import { FULL, openingFor, presentationFor } from "../engine/animation/presentation";
import { arrange, THEME_TONES, type Voice, type Track } from "./score";

/** A transport change retires all sources, including future starts, together.
 * The release gain is separate from the scheduled attack/decay envelope. */
export class Passage {
  private sources = new Set<AudioScheduledSourceNode>();
  private outputs = new Map<Track, GainNode>();
  private bed: GainNode;
  private lastLevel = -1;
  private cursor: number;
  private cycle: number;
  private firstBody: number;
  private ctx: AudioContext;

  private voices: Voice[];

  constructor(private mix: Mix, engine: Engine, elapsed: number, show?: ShowPerformance) {
    const voices = this.voices = arrange(engine.config!, engine.schedule!, engine.units.map(u => u.kind === "firework"), show, engine.reducedMotion);
    const ctx = this.ctx = mix.ctx;
    const moment = engine.momentAt(elapsed);
    this.cycle = moment.cycle;
    this.firstBody = voices.findIndex(v => v.atMs >= openingFor(presentationFor(engine.config)));
    this.cursor = voices.findIndex(v => v.atMs >= moment.positionMs);
    if (this.cursor < 0) this.cursor = voices.length;
    const tone = THEME_TONES[engine.config!.theme];
    this.bed = ctx.createGain();
    this.bed.gain.value = 0;
    this.bed.connect(this.output("ambient"));
    for (const ratio of [0.25, 0.375]) {
      const osc = ctx.createOscillator();
      osc.frequency.value = tone.root * ratio;
      osc.type = "triangle";
      osc.connect(this.bed);
      this.start(osc, ctx.currentTime);
    }
    const noise = ctx.createBufferSource();
    const buffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const samples = buffer.getChannelData(0);
    let seed = engine.config!.seed, last = 0;
    for (let i = 0; i < samples.length; i++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      last = (last + 0.02 * (seed / 0x80000000 - 1)) / 1.02;
      samples[i] = last * 3.5 * tone.noise / tone.bed;
    }
    noise.buffer = buffer;
    noise.loop = true;
    noise.connect(this.bed);
    this.start(noise, ctx.currentTime);
  }

  private output(track: Track) {
    let out = this.outputs.get(track);
    if (!out) {
      out = this.ctx.createGain();
      out.connect(this.mix.tracks[track]);
      this.outputs.set(track, out);
    }
    return out;
  }

  private start(source: AudioScheduledSourceNode, at: number) {
    this.sources.add(source);
    source.onended = () => this.sources.delete(source);
    source.start(at);
  }

  stop() {
    const now = this.ctx.currentTime;
    for (const out of this.outputs.values()) {
      if (this.ctx.state !== "running") out.disconnect();
      else {
        out.gain.setValueAtTime(1, now);
        out.gain.linearRampToValueAtTime(0, now + 0.012);
      }
    }
    for (const source of this.sources) source.stop(now + 0.013);
  }

  update(engine: Engine, show?: ShowPerformance) {
    const elapsed = engine.elapsedMs;
    const now = this.ctx.currentTime;
    const speed = engine.playbackSpeed;
    const schedule = engine.schedule!;
    const at = engine.transportAt(elapsed);
    const phase = at?.presentationPhase;
    const accent = at && (show?.shots[at.segment.index]?.emphasis ||
      (engine.config!.finale === "city" && at.segment.index === schedule.segments.length - 1 && at.phase === "exit"));
    const opening = openingFor(presentationFor(engine.config));
    const tail = opening === FULL.opening && phase === "return"
      ? Math.min(1, (opening + schedule.totalMs + FULL.closing - elapsed) / 1200) : 1;
    const level = tail * THEME_TONES[engine.config!.theme].bed *
      (phase === "city" || phase === "return" ? 0.55 : phase === "letter" ? accent ? 0.06 : 0.2 : 0);
    if (level !== this.lastLevel) {
      this.bed.gain.setTargetAtTime(level, now, 0.04 / speed);
      this.lastLevel = level;
    }
    // The cursor owns a half-open window on the cumulative engine clock.
    // Queue through a wrap so the first attack doesn't wait for a new frame.
    while (this.cursor < this.voices.length) {
      const voice = this.voices[this.cursor]!;
      if (engine.looping && voice.atMs >= opening + schedule.totalMs) {
        this.cursor = this.firstBody;
        this.cycle++;
        continue;
      }
      const delay = (voice.atMs + this.cycle * schedule.totalMs - elapsed) / speed;
      if (delay > 180) break;
      this.cursor++;
      if (delay < -40) continue;
      const start = now + Math.max(0, delay - this.mix.captureLeadMs) / 1000;
      const duration = voice.lengthMs / speed / 1000;
      const osc = this.ctx.createOscillator();
      osc.type = voice.wave;
      osc.frequency.value = voice.hz;
      const env = this.ctx.createGain();
      env.gain.setValueAtTime(0, start);
      env.gain.linearRampToValueAtTime(voice.level, start + Math.min(0.016, duration / 3));
      env.gain.exponentialRampToValueAtTime(0.0001, start + duration);
      osc.connect(env).connect(this.output(voice.track));
      this.start(osc, start);
      osc.stop(start + duration);
    }
  }
}

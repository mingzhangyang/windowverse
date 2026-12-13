import { afterEach, expect, it, vi } from "vitest";
import { Player } from "../../src/app/player";
import { LetterSound } from "../../src/app/sound";
import { CityLightEngineImpl } from "../../src/engine/engine";
import { createLetter } from "../../src/letter/document";
import { directLetter } from "../../src/letter/director";

class NodeStub {
  connect(target: NodeStub) { return target; }
  disconnect() {}
  gain = {
    value: 1, setTargetAtTime: vi.fn(), setValueAtTime: vi.fn(),
    linearRampToValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn(),
  };
  frequency = { value: 0 };
  start = vi.fn();
  stop = vi.fn();
}
class ContextStub {
  currentTime = 10;
  state = "running";
  sampleRate = 8000;
  sources: NodeStub[] = [];
  createGain = () => new NodeStub();
  createBuffer = () => ({ getChannelData: () => new Float32Array(100) });
  createOscillator = () => {
    const osc = new NodeStub();
    this.sources.push(osc);
    return osc;
  };
  createBufferSource = this.createOscillator;
  createDynamicsCompressor = () => Object.assign(new NodeStub(), {
    threshold: {}, knee: {}, ratio: {}, attack: {}, release: {},
  });
  async resume() {}
  async close() {}
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it("cancels queued notes on pause, seek, speed changes and suspension, and wraps only the body", async () => {
  const ctx = new ContextStub();
  vi.stubGlobal("AudioContext", class { constructor() { return ctx; } });
  vi.stubGlobal("document", new EventTarget());
  const show = directLetter({ ...createLetter(["夜"], 1), loop: true });
  const engine = new CityLightEngineImpl(undefined, true);
  engine.config = show.config;
  engine.schedule = show.schedule;
  let elapsed = show.body.startMs - 100;
  let playing = true;
  let speed = 1;
  vi.spyOn(engine, "elapsedMs", "get").mockImplementation(() => elapsed);
  vi.spyOn(engine, "isPlaying", "get").mockImplementation(() => playing);
  vi.spyOn(engine, "playbackSpeed", "get").mockImplementation(() => speed);
  const sound = new LetterSound(() => engine);
  sound.setShow(show);
  sound.sync();
  expect(ctx.sources).toHaveLength(0);
  await sound.enable();
  sound.sync();
  const queued = ctx.sources.slice();
  expect(queued).toHaveLength(5); // three ambient sources, city and light
  expect(queued[3]!.start).toHaveBeenCalledWith(10.1);
  sound.sync();
  expect(ctx.sources).toHaveLength(5);
  playing = false;
  sound.sync(true);
  for (const source of queued) expect(source.stop).toHaveBeenLastCalledWith(10.013);
  elapsed = show.body.endMs - 100;
  sound.sync(true);
  expect(ctx.sources).toHaveLength(5);
  playing = true;
  speed = 2;
  sound.sync(true);
  expect(ctx.sources).toHaveLength(10);
  expect(ctx.sources.at(-1)!.start).toHaveBeenCalledWith(10.05);
  speed = 1;
  sound.sync(true);
  expect(ctx.sources[9]!.stop).toHaveBeenLastCalledWith(10.013);
  expect(ctx.sources.at(-1)!.start).toHaveBeenCalledWith(10.1);
  elapsed = show.body.endMs + 1;
  sound.sync();
  expect(ctx.sources).toHaveLength(15);
  ctx.state = "suspended";
  sound.sync();
  expect(ctx.sources.at(-1)!.stop).toHaveBeenLastCalledWith(10.013);
  ctx.state = "running";
  sound.sync();
  expect(ctx.sources).toHaveLength(18); // resume after the attack
  elapsed = 0;
  sound.sync(true);
  expect(ctx.sources).toHaveLength(22); // replay adds opening city cue
  sound.destroy();
  expect(ctx.sources.at(-1)!.stop).toHaveBeenLastCalledWith(10.013);
});

it("applies Opus lead only during capture and releases the tap without stopping preview", async () => {
  const track = { readyState: "live", stop: vi.fn() };
  const ctx = Object.assign(new ContextStub(), {
    createMediaStreamDestination: () => ({
      stream: { getAudioTracks: () => [track], getTracks: () => [track] },
    }),
  });
  vi.stubGlobal("AudioContext", class { constructor() { return ctx; } });
  vi.stubGlobal("document", new EventTarget());
  const show = directLetter(createLetter(["夜"], 2));
  const engine = new CityLightEngineImpl(undefined, true);
  engine.config = show.config;
  engine.schedule = show.schedule;
  vi.spyOn(engine, "elapsedMs", "get").mockReturnValue(show.body.startMs - 100);
  const playing = vi.spyOn(engine, "isPlaying", "get").mockReturnValue(false);
  const sound = new LetterSound(() => engine);
  await sound.enable();
  expect(await sound.capture("video/webm;codecs=vp9,opus")).toBe(track);
  playing.mockReturnValue(true);
  sound.sync(true);
  expect(ctx.sources.at(-1)!.start).toHaveBeenCalledWith(10.08);
  sound.releaseCapture();
  expect(track.stop).toHaveBeenCalledOnce();
  sound.sync(true);
  expect(ctx.sources.at(-1)!.start).toHaveBeenCalledWith(10.1);
  sound.destroy();
});

it.each([0, 2])("keeps exact running seek attacks in cycle %i without replaying mid-note attacks", async cycle => {
  const ctx = new ContextStub();
  vi.stubGlobal("AudioContext", class { constructor() { return ctx; } });
  vi.stubGlobal("document", new EventTarget());
  let now = 1000;
  vi.spyOn(performance, "now").mockImplementation(() => now);
  const show = directLetter({ ...createLetter(["夜"], 1), loop: true });
  const engine = new CityLightEngineImpl(undefined, true);
  engine.config = show.config;
  engine.schedule = show.schedule;
  // Player requires a loaded city; rendering itself is mocked with a real clock cost.
  engine.city = {} as NonNullable<CityLightEngineImpl["city"]>;
  vi.spyOn(engine, "renderAt").mockImplementation(() => { now += 12; });
  const target = show.body.startMs + cycle * show.schedule.totalMs;
  engine.seek(cycle === 0 ? target - 500 : target + 500);
  engine.play();
  const sound = new LetterSound(() => engine);
  sound.setShow(show);
  // Exercise the actual Player transport without constructing a canvas renderer.
  const player = Object.assign(Object.create(Player.prototype) as Player, { engine, onClock: sound.sync });
  vi.spyOn(player, "emitStatus").mockImplementation(() => {});
  try {
    await sound.enable();
    const before = ctx.sources.length;
    if (cycle === 0) player.skipOpening();
    else player.seek(show.body.startMs);
    expect(engine.elapsedMs).toBe(target + 12);
    const attacks = ctx.sources.slice(before + 3); // skip the new ambient bed
    expect(attacks).toHaveLength(2); // first body light and city cue
    for (const attack of attacks) expect(attack.start).toHaveBeenCalledWith(10);
    sound.sync();
    expect(ctx.sources).toHaveLength(before + 5); // no duplicate attacks

    const mid = ctx.sources.length;
    player.seek(show.body.startMs + 100);
    expect(engine.elapsedMs).toBe(target + 112);
    expect(ctx.sources.slice(mid)).toHaveLength(3); // ambient only, no earlier attacks
  } finally {
    sound.destroy();
  }
});

it("preserves the opening cue when Play restarts a completed show without replaying it on resume", async () => {
  const ctx = new ContextStub();
  vi.stubGlobal("AudioContext", class { constructor() { return ctx; } });
  vi.stubGlobal("document", new EventTarget());
  vi.stubGlobal("requestAnimationFrame", vi.fn(() => 1));
  vi.stubGlobal("cancelAnimationFrame", vi.fn());
  let now = 1000;
  // Every running-clock sample is strictly later than the start stamp.
  vi.spyOn(performance, "now").mockImplementation(() => (now += 5));
  const show = directLetter({ ...createLetter(["夜"], 1), loop: false });
  const engine = new CityLightEngineImpl(undefined, true);
  engine.config = show.config;
  engine.schedule = show.schedule;
  engine.city = {} as NonNullable<CityLightEngineImpl["city"]>;
  vi.spyOn(engine, "renderAt").mockImplementation(() => {});
  engine.seek(engine.durationMs);
  const sound = new LetterSound(() => engine);
  sound.setShow(show);
  const onClock = vi.fn(sound.sync);
  const player = Object.assign(Object.create(Player.prototype) as Player, { engine, onClock, raf: null });
  vi.spyOn(player, "emitStatus").mockImplementation(() => {});
  try {
    await sound.enable();
    expect(ctx.sources).toHaveLength(0);
    player.play();
    expect(engine.elapsedMs).toBeGreaterThan(0);
    expect(onClock).toHaveBeenLastCalledWith(true, 0);
    expect(ctx.sources).toHaveLength(4); // three ambient sources and the opening city cue
    expect(ctx.sources[3]!.start).toHaveBeenCalledWith(10);
    sound.sync();
    expect(ctx.sources).toHaveLength(4); // no duplicate opening cue

    player.pause();
    const paused = engine.elapsedMs;
    expect(paused).toBeGreaterThan(0);
    expect(paused).toBeLessThan(engine.openingMs);
    const beforeResume = ctx.sources.length;
    player.play();
    expect(onClock).toHaveBeenLastCalledWith(true, paused);
    expect(ctx.sources.slice(beforeResume)).toHaveLength(3); // ambient only
  } finally {
    player.pause();
    sound.destroy();
  }
});

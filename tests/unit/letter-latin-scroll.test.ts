import { describe, expect, it } from "vitest";
import { CityLightEngineImpl } from "../../src/engine/engine";
import { createLetter, MOODS, type Mood } from "../../src/letter/document";
import { directLetter, isLatinLetter } from "../../src/letter/director";

const letterOf = (...texts: string[]) => createLetter(texts, 20261216);

describe("all-Latin letters ride in like a train", () => {
  it("tells an all-Latin letter from one with Chinese or another script", () => {
    expect(isLatinLetter(letterOf("hello world"))).toBe(true);
    expect(isLatinLetter(letterOf("Miss you ♡!", "See you soon, 2027."))).toBe(true);
    expect(isLatinLetter(letterOf("Café crème"))).toBe(true);
    expect(isLatinLetter(letterOf("hello", "我想你了"))).toBe(false);
    expect(isLatinLetter(letterOf("hello 北京"))).toBe(false);
    expect(isLatinLetter(letterOf("Привет"))).toBe(false);
    expect(isLatinLetter(letterOf("520 1314"))).toBe(false);
  });

  it("scrolls each English paragraph whole instead of paging it letter by letter", () => {
    const show = directLetter(letterOf("hello world", "I miss you."));
    expect(show.config.playback).toMatchObject({ mode: "scroll", scrollDirection: "rtl", latinUnits: "word" });
    expect(show.config.scenes.map(s => s.text)).toEqual(["hello world", "I miss you."]);
    expect(show.schedule.segments.map(s => [s.kind, s.text])).toEqual([["scroll", "hello world"], ["scroll", "I miss you."]]);
    expect(show.shots.map(s => s.paragraphId)).toEqual(["p1", "p2"]);
    expect(show.tracks.typography.map(t => t.text)).toEqual(["hello world", "I miss you."]);
  });

  it("lights the city on the love finale once the last line has driven off", async () => {
    const show = directLetter(createLetter(["Hi", "♡"], 77, "love"));
    const last = show.schedule.segments.at(-1)!;
    expect(last).toMatchObject({ kind: "scroll", exitMs: show.config.playback.exitMs });
    expect(show.schedule.segments[0]!.exitMs).toBe(0);
    expect(show.tracks.lighting.at(-1)?.cityResponse).toBe(true);
    const engine = new CityLightEngineImpl(undefined, true);
    const plain = new CityLightEngineImpl(undefined, true);
    try {
      await engine.load(show.config);
      await plain.load({ ...show.config, finale: undefined });
      expect(engine.schedule).toEqual(show.schedule);
      const shot = show.shots.at(-1)!;
      const mid = (shot.exitAtMs + shot.endMs) / 2;
      expect(engine.frameAt(mid).phase.phase).toBe("exit");
      expect(engine.frameAt(mid).frame.lit.size).toBeGreaterThan(plain.frameAt(mid).frame.lit.size);
      // The text itself scrolls exactly as without the finale.
      const during = (shot.startMs + shot.exitAtMs) / 2;
      const text = (e: CityLightEngineImpl) => [...e.frameAt(during).frame.lit].filter(([, w]) => w.isText).map(([k]) => k);
      expect(text(engine).length).toBeGreaterThan(0);
      expect(text(engine)).toEqual(text(plain));
    } finally { engine.destroy(); plain.destroy(); }
  });

  it("adds no exit to letters without a finale", () => {
    const show = directLetter(createLetter(["Hi", "good night"], 77, "goodnight"));
    expect(show.schedule.segments.map(s => s.exitMs)).toEqual([0, 0]);
  });

  it("keeps the mood's hold effect on the scrolling words", async () => {
    const show = directLetter(createLetter(["I love you"], 77, "love"));
    expect(show.config.playback.hold).toBe("heartbeat");
    const engine = new CityLightEngineImpl(undefined, true);
    const still = new CityLightEngineImpl(undefined, true);
    try {
      await engine.load(show.config);
      await still.load({ ...show.config, playback: { ...show.config.playback, hold: "static" } });
      const glow = (e: CityLightEngineImpl, t: number) =>
        [...e.frameAt(t).frame.lit.values()].filter(w => w.isText).map(w => w.brightness.toFixed(3)).join();
      const shot = show.shots[0]!;
      const times = Array.from({ length: 8 }, (_, i) => shot.startMs + (shot.exitAtMs - shot.startMs) * (0.3 + i * 0.05));
      expect(times.some(t => glow(engine, t) !== glow(still, t))).toBe(true);
    } finally { engine.destroy(); still.destroy(); }
  });

  it("keeps paging Chinese and mixed letters sent with director 1", () => {
    const v1 = (...texts: string[]) => ({ ...letterOf(...texts), directorVersion: "1" as const });
    const zh = directLetter(v1("北京今天下雪了。"));
    expect(zh.config.playback.mode).toBe("whole");
    expect(zh.config.playback.latinUnits).toBeUndefined();
    expect(zh.config.scenes.length).toBeGreaterThan(1);
    expect(directLetter(v1("hello 我想你")).config.playback.mode).toBe("whole");
    expect(directLetter(v1("圣诞快乐！")).schedule.segments.map(s => s.text)).toEqual(["圣诞快", "乐！"]);
  });

  it("lets a line too long for the city ride in whole from the right", () => {
    expect(letterOf("圣诞快乐！").directorVersion).toBe("3");
    for (const directorVersion of ["2", "3"] as const) for (const aspectRatio of ["16:9", "9:16", "4:5", "1:1"]) {
      const show = directLetter({ ...letterOf("圣诞快乐！"), aspectRatio, directorVersion });
      expect(show.config.playback).toMatchObject({ mode: "scroll", scrollDirection: "rtl" });
      expect(show.schedule.segments.map(s => [s.kind, s.text])).toEqual([["scroll", "圣诞快乐！"]]);
    }
    // One long paragraph decides for the letter: it never mixes the two.
    const mixed = directLetter(letterOf("晚安", "hello 我想你"));
    expect(mixed.schedule.segments.map(s => [s.kind, s.text])).toEqual([["scroll", "晚安"], ["scroll", "hello 我想你"]]);
    expect(mixed.shots.map(s => s.paragraphId)).toEqual(["p1", "p2"]);
  });

  it.each(["16:9", "9:16", "4:5", "1:1"])("lights up paragraphs that fit, each whole on its own screen, on %s", async aspectRatio => {
    const show = directLetter({ ...letterOf("生日快乐", "晚安"), aspectRatio });
    expect(show.config.playback).toMatchObject({ mode: "whole" });
    expect(show.schedule.segments.map(s => [s.kind, s.text])).toEqual([["unit", "生日快乐"], ["unit", "晚安"]]);
    const engine = new CityLightEngineImpl(undefined, true);
    try {
      await engine.load(show.config);
      expect(engine.schedule).toEqual(show.schedule);
      expect(engine.units.map(u => u.kind)).toEqual(["unit", "unit"]);
    } finally { engine.destroy(); }
  });

  it("gives every mood its own pace again, and obeys the author's timing", () => {
    const short = (mood: Mood) => createLetter(["生日快乐"], 20261216, mood);
    const paces = MOODS.map(mood => directLetter(short(mood)).schedule.segments.map(s => [s.enterMs, s.holdMs, s.exitMs]).join());
    expect(new Set(paces).size).toBe(MOODS.length);
    const edited = short("longing");
    edited.paragraphs[0]!.durationMs = 3100;
    edited.overrides = { enterMs: 700, exitMs: 900 };
    expect(directLetter(edited).schedule.segments[0]).toMatchObject({ enterMs: 700, holdMs: 3100, exitMs: 900 });
  });

  it("keeps letters sent with director 2 riding past at exactly the pace they were sent", () => {
    // Durations recorded when director 2 was current (#110).
    const v2 = (mood: Mood, aspectRatio: string) => directLetter({ ...createLetter(["生日快乐"], 20261216, mood), aspectRatio, directorVersion: "2" });
    for (const aspectRatio of ["16:9", "9:16", "4:5", "1:1"]) for (const mood of MOODS) {
      const show = v2(mood, aspectRatio);
      expect(show.config.playback).toMatchObject({ mode: "scroll", scrollDirection: "rtl", latinUnits: "word" });
      expect(show.schedule.segments.map(s => [s.kind, s.enterMs, s.holdMs, s.exitMs]), mood + aspectRatio)
        .toEqual([["scroll", 0, 15852, mood === "love" ? 1800 : 0]]);
    }
  });

  it.each(["16:9", "9:16"])("matches the engine clock for a Chinese letter on %s", async aspectRatio => {
    const show = directLetter({ ...letterOf("圣诞快乐！", "新年见。"), aspectRatio });
    const engine = new CityLightEngineImpl(undefined, true);
    try {
      await engine.load(show.config);
      expect(engine.schedule).toEqual(show.schedule);
      expect(engine.durationMs).toEqual(show.durationMs);
      expect(engine.units.map(u => u.kind)).toEqual(["scroll", "scroll"]);
      const shot = show.shots[0]!;
      const lit = [...engine.frameAt((shot.startMs + shot.exitAtMs) / 2).frame.lit.values()].filter(w => w.isText);
      expect(lit.length).toBeGreaterThan(0);
    } finally { engine.destroy(); }
  });

  it.each(["16:9", "9:16", "4:5", "1:1"])("matches the engine clock on %s", async aspectRatio => {
    const show = directLetter({ ...letterOf("hello world", "See you soon!"), aspectRatio });
    const engine = new CityLightEngineImpl(undefined, true);
    try {
      await engine.load(show.config);
      expect(engine.schedule).toEqual(show.schedule);
      expect(engine.durationMs).toEqual(show.durationMs);
      expect(engine.units.map(u => u.kind)).toEqual(["scroll", "scroll"]);
    } finally { engine.destroy(); }
  });
});

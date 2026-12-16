import { describe, expect, it } from "vitest";
import { CityLightEngineImpl } from "../../src/engine/engine";
import { createLetter } from "../../src/letter/document";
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

  it("has no exit for the love finale to light the city on", () => {
    const show = directLetter(createLetter(["Hi", "♡"], 77, "love"));
    expect(show.schedule.segments.at(-1)).toMatchObject({ kind: "scroll", exitMs: 0 });
    expect(show.tracks.lighting.at(-1)?.cityResponse).toBe(false);
  });

  it("keeps paging Chinese and mixed letters as before", () => {
    const zh = directLetter(letterOf("北京今天下雪了。"));
    expect(zh.config.playback.mode).toBe("whole");
    expect(zh.config.playback.latinUnits).toBeUndefined();
    expect(zh.config.scenes.length).toBeGreaterThan(1);
    expect(directLetter(letterOf("hello 我想你")).config.playback.mode).toBe("whole");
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

import { describe, expect, it } from "vitest";
import { CityLightEngineImpl } from "../../src/engine/engine";
import { OPENING_MS, CLOSING_MS } from "../../src/engine/animation/presentation";
import { createLetter, MOODS } from "../../src/letter/document";
import { directLetter, performanceAt } from "../../src/letter/director";

const example = () => {
  const letter = createLetter(["北京今天下雪了。", "突然想起那年冬天。", "我想你了。"], 20261129);
  letter.paragraphs[2]!.emphasis = true;
  letter.weather = { kind: "snow", intensity: 0.4 };
  return letter;
};

describe("U23b deterministic direction", () => {
  it("paces the six moods, respects manual changes and reserves reading time", () => {
    // Page dwells and per-paragraph effects belong to paged letters (director "1").
    const shows = MOODS.map(mood => directLetter({ ...createLetter(["我想你了♡"], 5, mood), directorVersion: "1" }));
    const [longing, love, birthday, goodnight, gratitude, memorial] = shows.map(show => show.config.playback);
    expect(longing?.enter).toBe("sunrise");
    expect(love?.hold).toBe("heartbeat");
    expect(birthday!.enterMs).toBeLessThan(longing!.enterMs);
    expect(shows[2]!.config.scenes[0]).toMatchObject({ text: "我想你", durationMs: 1440 });
    expect(goodnight!.exitMs).toBeGreaterThan(longing!.exitMs);
    expect(gratitude?.enter).toBe("city-relay");
    expect(memorial!.holdMs).toBeGreaterThan(longing!.holdMs);
    expect(shows[5]!.tracks.camera.mode).toBe("fixed");
    const letter = { ...example(), directorVersion: "1" as const };
    expect(directLetter(letter).config.scenes.at(-1)?.durationMs).toBe(3700);
    letter.camera.mode = "rise";
    letter.overrides = { enterMs: 750, holdMs: 2001 };
    Object.assign(letter.paragraphs[2]!, { enter: "domino", durationMs: 2800 });
    const show = directLetter(letter);
    expect(show.tracks.camera.mode).toBe("rise");
    expect(show.schedule.segments[0]).toMatchObject({ enterMs: 750, holdMs: 2001 });
    expect(show.schedule.segments.at(-1)?.holdMs).toBe(2800);
    expect(show.tracks.lighting.at(-1)?.enter).toBe("domino");
    expect(show.tracks.atmosphere.kind).toBe("snow");
  });

  it.each(["16:9", "9:16", "4:5", "1:1"])("matches the engine clock and seeking on %s", async aspectRatio => {
    const letter = { ...example(), aspectRatio };
    const original = structuredClone(letter);
    const show = directLetter(letter);
    expect(show).toEqual(directLetter(original));
    expect(letter).toEqual(original);
    const engine = new CityLightEngineImpl(undefined, true);
    const other = new CityLightEngineImpl(undefined, true);
    await engine.load(show.config);
    await other.load(directLetter(original).config);
    expect(engine.schedule).toEqual(show.schedule);
    expect(engine.durationMs).toEqual(show.durationMs);
    expect(show.durationMs).toBe(show.body.endMs + CLOSING_MS);
    expect(show.tracks.audio.map(e => e.cue)).toEqual(["opening", "paragraph", "paragraph", "emphasis", "return"]);
    expect(performanceAt(show, OPENING_MS - 1).typography).toBeNull();
    expect(performanceAt(show, show.body.endMs).moment.phase).toBe("return");
    expect(performanceAt(show, show.durationMs).moment.phase).toBe("done");
    const target = show.shots.at(-1)!.holdAtMs + 100;
    const step = aspectRatio === "9:16" ? 1000 / 30 : 500;
    for (let t = 0; t < target; t += step) engine.frameAt(t);
    const played = engine.frameAt(target);
    other.frameAt(show.durationMs);
    const sought = other.frameAt(target);
    expect(played.frame.lit).toEqual(sought.frame.lit);
    expect(played.phase).toEqual(performanceAt(show, target).at);
    expect(performanceAt(show, target).typography).toMatchObject({ paragraphId: "p3", emphasis: true });
  });

  it("repeats only the body, including the first paragraph cue", () => {
    const show = directLetter({ ...example(), loop: true });
    expect(show.durationMs).toBe(show.body.endMs);
    const next = performanceAt(show, show.durationMs);
    expect(next.moment).toMatchObject({ cycle: 1, positionMs: OPENING_MS });
    expect(next.typography?.paragraphId).toBe("p1");
    expect(next.audio?.cue).toBe("paragraph");
    expect(performanceAt(show, show.durationMs + 17).audio).toEqual(next.audio);
  });

  it("lights the city on the last exit, preserving all other frames", async () => {
    const letter = createLetter(["Hi", "♡"], 77, "love");
    const show = directLetter(letter);
    expect(show.tracks.lighting.at(-1)?.cityResponse).toBe(true);
    const short = directLetter({ ...letter, overrides: { exitMs: 500 } });
    expect(short.tracks.lighting.at(-1)?.cityResponse).toBe(false);
    const engine = new CityLightEngineImpl(undefined, true);
    const plain = new CityLightEngineImpl(undefined, true);
    await engine.load(show.config);
    await plain.load({ ...show.config, finale: undefined });
    const last = show.shots.at(-1)!;
    const mid = (last.exitAtMs + last.endMs) / 2;
    expect(engine.frameAt(mid).frame.lit.size).toBeGreaterThan(plain.frameAt(mid).frame.lit.size);
    expect(engine.frameAt(last.holdAtMs).frame.lit).toEqual(plain.frameAt(last.holdAtMs).frame.lit);
  });
});

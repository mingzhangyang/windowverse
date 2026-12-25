import { expect, it } from "vitest";
import { arrange } from "../../src/app/score";
import { CityLightEngineImpl } from "../../src/engine/engine";
import { GOLD_LAYOUT } from "../../src/engine/city/city";
import { createLetter, DIRECTOR_VERSION, MOODS, type DirectorVersion, type Mood } from "../../src/letter/document";
import { directLetter, performanceAt } from "../../src/letter/director";
import { mapWord } from "../../src/engine/mapping/mapper";

function score(mood: Mood, aspectRatio = "16:9", directorVersion: DirectorVersion = "1") {
  // Portrait pages its glyphs only for a letter sent with director "1".
  const letter = { ...createLetter(["我想你了"], 20261129, mood), directorVersion };
  letter.cityId = GOLD_LAYOUT;
  letter.textFit = "1";
  letter.camera.track = "2";
  letter.aspectRatio = aspectRatio;
  return directLetter(letter);
}

it.each(["16:9", "9:16"])("plays the four attacks on their glyph slots in %s", async aspect => {
  const show = score("longing", aspect);
  const engine = new CityLightEngineImpl(undefined, true);
  await engine.load(show.config);
  expect(engine.durationMs).toBe(26000);
  expect(show.durationMs).toBe(engine.durationMs);
  expect(engine.openingMs).toBe(show.body.startMs);
  const notes = arrange(show.config, show.schedule, [], show.body.startMs, show);
  expect(notes[0]!.atMs).toBe(3000);
  const starts = notes.filter(v => v.track === "lights").map(v => v.atMs);
  expect(starts).toEqual(aspect === "16:9" ? [10000,11250,12500,13750] : [10000,11250,16500,17750]);
  for (const t of starts) {
    expect(engine.frameAt(t + 1000).frame.textCount).toBeGreaterThan(engine.frameAt(t).frame.textCount);
  }
  for (const t of [23500, 3500, 14600, 10000, 26000, 0]) {
    engine.seekInCycle(t);
    expect(engine.momentAt(t)).toEqual(performanceAt(show, t).moment);
  }
  expect(engine.stats.cityGenerations).toBe(1);
  engine.destroy();
});

it.each(MOODS)("still plays the full %s show for a letter written today, not only for old links", mood => {
  const today = score(mood, "16:9", DIRECTOR_VERSION), signature = score(mood);
  expect(today.schedule).toEqual(signature.schedule);
  expect(today.durationMs).toBe(signature.durationMs);
  expect(today.config).toEqual(signature.config);
  // A portrait tower row holds two glyphs, so there the line rides past.
  expect(score(mood, "9:16", DIRECTOR_VERSION).schedule.segments.map(s => s.kind)).toEqual(["scroll"]);
});

it.each(MOODS)("places the %s cadence on the final hold and returns at the scheduled exit", mood => {
  const show = score(mood);
  const voices = arrange(show.config, show.schedule, [], show.body.startMs, show);
  const peak = show.shots.at(-1)!.holdAtMs;
  expect(voices.filter(v => v.atMs === peak && v.track === "music").length).toBeGreaterThanOrEqual(3);
  expect(voices.at(-1)?.atMs).toBe(show.body.endMs);
  expect(performanceAt(show, show.body.endMs).moment.phase).toBe("return");
});

it("strikes one note per line under low motion, when the glyphs light together", () => {
  const show = score("longing");
  const lights = (reduced: boolean) => arrange(show.config, show.schedule, [], show.body.startMs, show, reduced)
    .filter(v => v.track === "lights").map(v => v.atMs);
  expect(lights(false).length).toBeGreaterThan(show.schedule.segments.length);
  expect(lights(true)).toEqual(show.schedule.segments.map(s => s.startMs + lights(false)[0]! - show.schedule.segments[0]!.startMs));
});

it("indexes each letter of a facade word, so track 2 writes it letter by letter", () => {
  const city = { buildings: [{ id: "b", isDisplay: true, windowCols: 40, windowRows: 8, windows: [] }] };
  const letter = [[1, 1], [1, 1]];
  const map = mapWord(city as never, [letter, letter, letter], undefined, true);
  expect(map.fallback).toBe("none");
  expect([...new Set(map.placements.map(p => p.glyph))]).toEqual([0, 1, 2]);
  // Older tracks keep the exact mapping they had (U13a mapping hashes).
  expect(mapWord(city as never, [letter, letter, letter]).placements.every(p => !("glyph" in p))).toBe(true);
});

it("brings the opening pane back for the coda even if the ambient cycle switched it off", async () => {
  const show = score("longing");
  const engine = new CityLightEngineImpl(undefined, true);
  await engine.load(show.config);
  engine.frameAt(0);
  const pane = (engine as unknown as { openingPane: string }).openingPane;
  expect(pane).toBeTruthy();
  const raw = (engine as unknown as { rawFrameAt: (t: number) => { frame: { lit: Map<string, unknown> } } });
  const original = raw.rawFrameAt.bind(engine);
  raw.rawFrameAt = t => { const r = original(t); r.frame.lit.delete(pane); return r; };
  for (const t of [engine.durationMs - 2000, engine.durationMs - 800])
    expect(engine.frameAt(t).frame.lit.get(pane)?.brightness).toBeGreaterThan(0.2);
  engine.destroy();
});

it("indexes facade words only on camera track 2", async () => {
  const glyphs = async (track: "1" | "2") => {
    const letter = createLetter(["miss you"], 20261129);
    letter.cityId = GOLD_LAYOUT;
    letter.textFit = "1";
    letter.camera.track = track;
    const config = directLetter(letter).config;
    config.playback = { ...config.playback, mode: "per-word", latinUnits: "word" };
    const engine = new CityLightEngineImpl(undefined, true);
    await engine.load(config);
    const words = engine.units.filter(u => u.kind === "unit" && /^[a-z]+$/.test(u.text));
    engine.destroy();
    expect(words.length).toBeGreaterThan(0);
    return words.flatMap(u => u.map.placements.map(p => p.glyph));
  };
  expect(new Set(await glyphs("2")).size).toBeGreaterThan(1);
  expect((await glyphs("1")).every(g => g === undefined)).toBe(true);
});

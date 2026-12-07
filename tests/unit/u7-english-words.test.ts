// U7 · English words: tokenizer, typed units, proportional packing, auto
// layout, firework units (determinism, reduced motion, flash rate), old
// configs unchanged, share-link field, timeline/schedule agreement.
import { describe, it, expect, beforeAll } from "vitest";
import { createCanvas } from "@napi-rs/canvas";
import { setCanvasFactory } from "../../src/engine/renderer/canvasFactory";
import { CityLightEngineImpl } from "../../src/engine/engine";
import { createDefaultShowConfig, validateShowConfig, type ShowConfig } from "../../src/engine/config/showConfig";
import { tokenizeLatin, facadeWordCandidates, latinScrollPlan } from "../../src/engine/glyph/latinWords";
import { effectiveTimelineMs, segmentSceneText, segmentSceneUnits } from "../../src/engine/animation/schedule";
import { CityGenerator, recommendLayout, type City } from "../../src/engine/city/city";
import { mapWord } from "../../src/engine/mapping/mapper";
import { trimGlyphColumns } from "../../src/engine/glyph/glyph";
import { fireworkAt, planFirework, FIREWORK_SHELL_DELAY_MS } from "../../src/engine/renderer/fireworks";
import { MAX_FLASH_HZ } from "../../src/engine/animation/effects";
import { encodeShowConfig, decodeShowConfig } from "../../src/sharing/codec/codec";
import { configFromState, stateFromConfig, starterShowConfig } from "../../src/app/editorState";
import { classicShowConfig } from "./classicShow";

beforeAll(() => setCanvasFactory((w, h) => createCanvas(w, h) as never));

const base = classicShowConfig();
function show(text: string, over: Partial<ShowConfig["playback"]> = {}, rest: Partial<ShowConfig> = {}): ShowConfig {
  return { ...base, title: text.slice(0, 80), scenes: [{ text }], ...rest, playback: { ...base.playback, latinUnits: "word", ...over } };
}
async function load(cfg: ShowConfig) {
  const e = new CityLightEngineImpl();
  await e.load(cfg);
  return e;
}

describe("tokenizer", () => {
  const tok = (t: string) => tokenizeLatin(t).filter((x) => x.kind !== "space").map((x) => `${x.kind}:${x.text}:${x.letters}`);
  it("splits mixed text into Latin words and single graphemes", () => {
    expect(tok("我 love 你 forever")).toEqual(["glyph:我:0", "latin:love:4", "glyph:你:0", "latin:forever:7"]);
    expect(tok("我love你")).toEqual(["glyph:我:0", "latin:love:4", "glyph:你:0"]);
  });
  it("keeps inner apostrophes and hyphens, trailing punctuation uncounted", () => {
    expect(tok("don't well-being Wow!! really?! end.")).toEqual([
      "latin:don't:4", "latin:well-being:9", "latin:Wow!!:3", "latin:really?!:6", "latin:end.:3",
    ]);
    expect(tok("'hi' -x")).toEqual(["glyph:':0", "latin:hi:2", "glyph:':0", "glyph:-:0", "latin:x:1"]);
  });
  it("counts digits as letters and Latin accents as letters", () => {
    expect(tok("2026 café ♡ 👍")).toEqual(["latin:2026:4", "latin:café:4", "glyph:♡:0", "glyph:👍:0"]);
  });
});

describe("typed playback units", () => {
  it("per-char: ≤8 letters is a word, 9+ a firework, whitespace is a separator", () => {
    expect(segmentSceneUnits("我 love 你 wonderful", "per-char", "", "word")).toEqual([
      { text: "我", kind: "glyph" }, { text: "love", kind: "word" },
      { text: "你", kind: "glyph" }, { text: "wonderful", kind: "firework" },
    ]);
    expect(segmentSceneUnits("forever Jennifer Missed", "per-char", "", "word").map((u) => u.kind)).toEqual(["word", "word", "word"]);
    expect(segmentSceneUnits("Mingzhang", "per-char", "", "word").map((u) => u.kind)).toEqual(["firework"]);
  });
  it("per-word: separators decide segments; Latin words inside stand alone", () => {
    expect(segmentSceneUnits("生日/happy birthday/快乐", "per-word", "/", "word")).toEqual([
      { text: "生日", kind: "glyph" }, { text: "happy", kind: "word" }, { text: "birthday", kind: "word" }, { text: "快乐", kind: "glyph" },
    ]);
    expect(segmentSceneUnits("我love你", "per-word", "", "word").map((u) => u.text)).toEqual(["我", "love", "你"]);
  });
  it("other modes and configs without the field are unchanged", () => {
    for (const mode of ["whole", "per-line", "scroll"] as const) {
      expect(segmentSceneUnits("Miss you", mode, "", "word").map((u) => u.text)).toEqual(segmentSceneText("Miss you", mode));
    }
    expect(segmentSceneUnits("Miss you", "per-char").map((u) => u.text)).toEqual([..."Miss you"]);
    expect(segmentSceneUnits("Miss you", "per-char", "", "letter").every((u) => u.kind === "glyph")).toBe(true);
  });
});

/** World height (from the ground) of a window row's top edge. */
const rowHeight = (b: City["buildings"][number], row: number) => b.height - (5 + row * (b.windowHeight + b.windowGapY));

describe("proportional packing", () => {
  const letter = (w: number) => Array.from({ length: 16 }, (_, y) => Array.from({ length: w }, () => (y > 3 && y < 14 ? 1 : 0)));
  it("never cuts a letter, keeps letter spacing 1 and one baseline", () => {
    const city = new CityGenerator().generate(20261129, 18, "skyline", 16, 16 / 9, { minDisplayCols: 19 });
    const widths = [11, 4, 8, 8, 12, 9];
    const map = mapWord(city, widths.map(letter));
    expect(map.fallback).toBe("none");
    // Recover each letter: placements of row 4 (lit across the letter),
    // grouped into contiguous column runs per building, in reading order.
    const display = city.buildings.filter((b) => b.isDisplay);
    const runs: { b: string; from: number; to: number; top: number }[] = [];
    for (const b of display) {
      const cols = map.placements.filter((p) => p.buildingId === b.id);
      if (!cols.length) continue;
      const minRow = Math.min(...cols.map((p) => p.row));
      const xs = [...new Set(cols.filter((p) => p.row === minRow).map((p) => p.col))].sort((a, z) => a - z);
      let start = xs[0]!;
      for (let i = 1; i <= xs.length; i++) {
        if (i === xs.length || xs[i] !== xs[i - 1]! + 1) { runs.push({ b: b.id, from: start, to: xs[i - 1]!, top: rowHeight(b, minRow) }); start = xs[i]!; }
      }
    }
    expect(runs.map((r) => r.to - r.from + 1)).toEqual(widths);
    // one baseline: every letter's top row sits at the same world height
    expect(new Set(runs.map((r) => r.top)).size).toBe(1);
    // letter spacing 1 between letters on one building
    for (let i = 1; i < runs.length; i++) if (runs[i]!.b === runs[i - 1]!.b) expect(runs[i]!.from - runs[i - 1]!.to).toBe(2);
    // 2–3 letters per building
    const perBuilding = new Map<string, number>();
    for (const r of runs) perBuilding.set(r.b, (perBuilding.get(r.b) ?? 0) + 1);
    expect(Math.max(...perBuilding.values())).toBeLessThanOrEqual(3);
  });
  it("spreads letters evenly over the fewest buildings", () => {
    const city = new CityGenerator().generate(20261129, 18, "skyline", 16, 16 / 9, { minDisplayCols: 19 });
    // Greedy alone would give 3 + 2 + 2 + 1 here (4+8+4 fits 19 columns).
    const map = mapWord(city, [4, 8, 4, 8, 8, 8, 8, 8].map(letter));
    const perBuilding = new Map<string, Set<number>>();
    for (const p of map.placements) (perBuilding.get(p.buildingId) ?? perBuilding.set(p.buildingId, new Set()).get(p.buildingId)!).add(p.col);
    expect(perBuilding.size).toBe(4);
    const counts = [...perBuilding.values()].map((cols) => [...cols].sort((a, z) => a - z).filter((c, i, a) => i === 0 || c !== a[i - 1]! + 1).length);
    expect(Math.max(...counts) - Math.min(...counts)).toBeLessThanOrEqual(1);
  });
  it("trims glyph columns but keeps the rows", () => {
    const m = [[0, 0, 1, 0], [0, 1, 1, 0]];
    expect(trimGlyphColumns(m)).toEqual([[0, 1], [1, 1]]);
  });
  it("reports firework when the facade cannot hold the word", () => {
    const city = new CityGenerator().generate(7, 18, "twin-towers", 16);
    expect(mapWord(city, [12, 12, 12, 12, 12, 12, 12, 12].map(letter)).fallback).toBe("firework");
  });
});

describe("auto layout", () => {
  it("gives facade words enough (and wide enough) display buildings", async () => {
    expect(recommendLayout({ totalGraphemes: 10, mode: "per-char", facadeWordLetters: 4 })).toBe("continuous-group");
    expect(recommendLayout({ totalGraphemes: 3, mode: "per-char", facadeWordLetters: 2 })).toBe("twin-towers");
    expect(recommendLayout({ totalGraphemes: 7, mode: "per-char", skyWords: true })).toBe("skyline");
    const e = await load(show("Miss you ♡", {}, { city: { layout: "auto", buildingCount: 18 } }));
    const display = e.city!.buildings.filter((b) => b.isDisplay);
    expect(display.length).toBeGreaterThanOrEqual(4);
    expect(Math.min(...display.map((b) => b.windowCols))).toBeGreaterThanOrEqual(19);
    expect(e.units.map((u) => [u.text, u.kind, u.map.fallback])).toEqual([
      ["Miss", "unit", "none"], ["you", "unit", "none"], ["♡", "unit", "none"],
    ]);
  });
  it("7- and 8-letter names stay on the facade", async () => {
    const e = await load(show("Michael Jennifer Xiaoming", {}, { city: { layout: "auto", buildingCount: 18 } }));
    expect(e.units.map((u) => [u.text, u.kind])).toEqual([["Michael", "unit"], ["Jennifer", "unit"], ["Xiaoming", "unit"]]);
    expect(e.autoFallbackNote).toBe("");
  });
  it("a word the aspect cannot hold blooms as a firework and the editor is told", async () => {
    const e = await load(show("WWWWWWWW", {}, { city: { layout: "twin-towers", buildingCount: 18 }, aspectRatio: "9:16" }));
    expect(e.units[0]!.kind).toBe("firework");
    expect(e.autoFallbackNote).toMatch(/firework/);
  });
});

describe("English shows on the engine", () => {
  it("English starter scrolls by default; per-char lights Miss, you, ♡ as three units", async () => {
    const starter = starterShowConfig("en");
    const scroll = await load(starter);
    expect(scroll.units.map((u) => [u.text, u.kind])).toEqual([["Miss you ♡", "scroll"]]);
    const e = await load({ ...starter, playback: { ...starter.playback, mode: "per-char" } });
    expect(e.units.map((u) => u.text)).toEqual(["Miss", "you", "♡"]);
    expect(e.units[0]!.latin).toBe("word");
    expect(e.schedule!.segments).toHaveLength(3);
  });
  it("effectiveTimelineMs matches the built schedule", async () => {
    const cases = [
      show("Miss you forever, wonderful ♡"),
      show("我 love 你 wonderful", { mode: "per-word" }),
      show("Congratulations on the new job, Ming! 恭喜", { holdMs: 2000 }, { aspectRatio: "9:16", city: { layout: "auto", buildingCount: 18 } }),
      show("WWWWWWWW mmm", {}, { city: { layout: "twin-towers", buildingCount: 18 } }),
      show("hello 世界", { mode: "per-word" }, { city: { layout: "single-tower", buildingCount: 12 } }),
      { ...show("Miss you"), playback: { ...base.playback } }, // no field
    ];
    for (const cfg of cases) {
      expect(validateShowConfig(cfg).ok).toBe(true);
      const e = await load(cfg);
      expect(e.durationMs).toBe(effectiveTimelineMs(cfg));
    }
  });
  it("trailing punctuation alone never sends a short word to the sky", async () => {
    expect(facadeWordCandidates("there!!!")).toEqual(["there!!!", "there!", "there"]);
    expect(facadeWordCandidates("end.")).toEqual(["end.", "end"]);
    expect(facadeWordCandidates("Miss")).toEqual(["Miss"]);
    const cfg = show("Hi, there" + "!".repeat(24), {}, { city: { layout: "auto", buildingCount: 18 } });
    const e = await load(cfg);
    expect(e.skyFallbackWords).toEqual([]);
    expect(e.units.map((u) => [u.text, u.kind])).toEqual([["Hi,", "unit"], ["there" + "!".repeat(24), "unit"]]);
    // the word as written keeps its timing, so the link's timeline is exact
    expect(e.durationMs).toBe(effectiveTimelineMs(cfg));
    // shorter marks are what the facade shows: the run is cut, never a letter
    const fits = await load(show("there!", {}, { city: { layout: "auto", buildingCount: 18 } }));
    expect([...e.units[1]!.map.placements].length).toBeGreaterThan(0);
    expect(e.units[1]!.map.placements.length).toBeLessThanOrEqual(fits.units[0]!.map.placements.length);
  });
  it("a word too wide without its punctuation still blooms", async () => {
    const e = await load(show("MWMWMW!!!", {}, { city: { layout: "auto", buildingCount: 18 } }));
    expect(e.skyFallbackWords).toEqual(["MWMWMW!!!"]);
    expect(e.units[0]!.kind).toBe("firework");
  });
  it("a config without latinUnits stays letter by letter and frame-identical to 'letter'", async () => {
    const old: ShowConfig = { ...show("Miss you"), playback: { ...base.playback } };
    const letter = show("Miss you", { latinUnits: "letter" });
    const a = await load(old);
    const b = await load(letter);
    expect(a.units.map((u) => u.text)).toEqual([..."Miss you"]);
    expect(b.units.map((u) => u.text)).toEqual([..."Miss you"]);
    // Midnight Gold now sculpts decorative plots; the Latin-unit contract
    // compares the same themed city, while preserving the legacy text grids.
    const gen = new CityGenerator();
    const plain = gen.generate(old.seed, 18, "skyline", 16, 16 / 9);
    const themed = gen.generate(old.seed, 18, "skyline", 16, 16 / 9, { theme: old.theme });
    expect(a.city).toEqual(themed);
    expect(b.city).toEqual(themed);
    expect(themed.buildings.some((building) => building.decoRoof !== undefined)).toBe(true);
    expect(themed.buildings.filter((building) => building.isDisplay)).toEqual(plain.buildings.filter((building) => building.isDisplay));
    expect([themed.worldWidth, themed.worldHeight, themed.foreground]).toEqual([plain.worldWidth, plain.worldHeight, plain.foreground]);
    expect(a.units.map((u) => u.map)).toEqual(b.units.map((u) => u.map));
    expect(a.durationMs).toBe(b.durationMs);
    for (const t of [0, 450, 1600, 4000, 9100]) {
      expect([...a.frameAt(t).frame.lit]).toEqual([...b.frameAt(t).frame.lit]);
      expect(a.frameAt(t).frame.firework).toBeUndefined();
      expect(b.frameAt(t).frame.firework).toBeUndefined();
    }
  });
});

describe("proportional scroll (word units)", () => {
  const scroll = (text: string, over: Partial<ShowConfig["playback"]> = {}) => show(text, { mode: "scroll", ...over });
  it("plans narrow gaps inside words, a word space between them, squares elsewhere", () => {
    const plan = latinScrollPlan("Hi 你 ok", 16, 2);
    expect(plan.glyphs).toEqual([
      { g: "H", trim: true, gapBefore: 0 }, { g: "i", trim: true, gapBefore: 1 },
      { g: "你", trim: false, gapBefore: 6 },
      { g: "o", trim: true, gapBefore: 6 }, { g: "k", trim: true, gapBefore: 1 },
    ]);
    expect(plan.nominalCols).toBe(8 + 1 + 8 + 6 + 16 + 6 + 8 + 1 + 8);
  });
  it("packs English letters closely and keeps the timeline exact", async () => {
    const cfg = scroll("Miss you ♡");
    const e = await load(cfg);
    const unit = e.units[0]!;
    expect(unit.kind).toBe("scroll");
    // Square glyphs: 10 graphemes × 16 + 9 × 2 = 178 columns; proportional is far shorter.
    expect(unit.strip!.cols).toBeLessThan(110);
    expect(unit.strip!.rows).toBe(16);
    expect(e.durationMs).toBe(effectiveTimelineMs(cfg));
    const old = await load({ ...cfg, playback: { ...cfg.playback, latinUnits: undefined } });
    expect(e.durationMs).toBeLessThan(old.durationMs);
    // Every letter keeps all of its lit cells: trimming removes only empty columns.
    const lit = (m: number[][]) => m.flat().filter((v) => v > 0.05).length;
    expect(lit(unit.strip!.data)).toBe(lit(old.units[0]!.strip!.data));
  });
  it("timeline stays exact for mixed text, per scene, at other sizes and spacings", async () => {
    const cases = [
      scroll("我 love 你 forever!"),
      { ...scroll("Happy birthday"), scenes: [{ text: "Happy birthday" }, { text: "生日快乐 Mom" }] },
      { ...scroll("well-being don't"), typography: { matrixSize: 24, letterSpacing: 4, lineSpacing: 2 } },
    ];
    for (const cfg of cases) {
      expect(validateShowConfig(cfg).ok).toBe(true);
      const e = await load(cfg);
      expect(e.durationMs).toBe(effectiveTimelineMs(cfg));
    }
  });
  it("older scroll shows (no latinUnits) and vertical scroll are unchanged", async () => {
    for (const latinUnits of [undefined, "letter"] as const) {
      const cfg = { ...scroll("Miss you"), playback: { ...scroll("Miss you").playback, latinUnits } };
      const e = await load(cfg);
      expect(e.units[0]!.strip!.cols).toBe(8 * 16 + 7 * 2);
    }
    const v = await load(scroll("Miss you", { scrollDirection: "btt" }));
    expect(v.units[0]!.strip!.rows).toBe(8 * 16 + 7 * 2);
  });
});

describe("firework unit", () => {
  const cfg = show("wonderful", { holdMs: 2000 });
  it("stays readable for most of its time at the default phases", async () => {
    const def = show("wonderful");
    const e = await load(def);
    const plan = e.units[0]!.firework!;
    const timing = { enterMs: def.playback.enterMs, holdMs: def.playback.holdMs, exitMs: def.playback.exitMs };
    const total = timing.enterMs + timing.holdMs + timing.exitMs;
    const targets = plan.shells.flatMap((s) => s.dots);
    // "Readable": every target spark within half a dot pitch of its dot,
    // at ≥ 80% brightness. Sparks come first in each frame, shell by shell.
    let readable = 0;
    for (let t = 0; t < total; t += 10) {
      const sp = fireworkAt(plan, t, timing).sparks;
      let k = 0, ok = true;
      for (const s of plan.shells) for (const d of s.dots) {
        const p = sp[k++];
        if (!p || Math.hypot((p.x - d.x) / plan.pitchX, (p.y - d.y) / plan.pitchY) > 0.5 || p.a < 0.8 * d.b * 0.86) { ok = false; break; }
        while (sp[k] && sp[k]!.r < 1) k++; // skip willow streaks
      }
      if (ok && targets.length) readable += 10;
    }
    expect(readable).toBeGreaterThanOrEqual(1150); // was 780 ms before the acceptance fix
    expect(readable / total).toBeGreaterThan(0.38);
  });
  it("is written in the sky above every roof it covers, with a bounded spark budget", async () => {
    const e = await load(cfg);
    const plan = e.units[0]!.firework!;
    expect(plan).toBeDefined();
    const dots = plan.shells.flatMap((s) => s.dots);
    expect(dots.length).toBeGreaterThan(60);
    for (const b of e.city!.buildings) {
      if (b.x + b.width < plan.bounds.minX || b.x > plan.bounds.maxX) continue;
      expect(plan.bounds.minY).toBeGreaterThan(b.height + b.antennaHeight);
    }
    for (const t of [700, 1100, 1500, 2500]) {
      const fw = e.frameAt(t).frame.firework!;
      expect(fw.sparks.length + fw.rockets.length).toBeLessThanOrEqual(600);
    }
    // in hold every target dot is lit at its target (minus the droop)
    const hold = e.frameAt(cfg.playback.enterMs + cfg.playback.holdMs - 10).frame.firework!;
    expect(hold.sparks.length).toBe(dots.length);
  });
  it("phases: launch shows a rocket, burst a flash, hold no rocket", async () => {
    const e = await load(cfg);
    const fw = (t: number) => e.frameAt(t).frame.firework!;
    expect(fw(100).rockets.length).toBeGreaterThan(0);
    expect(fw(100).sparks.length).toBe(0);
    const flashes = [500, 560, 620, 700].map((t) => fw(t).flashes.length);
    expect(Math.max(...flashes)).toBeGreaterThan(0);
    expect(fw(2400).rockets.length + fw(2400).flashes.length).toBe(0);
  });
  it("seek away and back gives the identical frame", async () => {
    const e = await load(cfg);
    for (const t of [120, 610, 900, 1300, 2200, 3200, 3500]) {
      const a = JSON.stringify(e.frameAt(t).frame.firework);
      e.seek(9000); e.frameAt(77);
      e.seek(t);
      expect(JSON.stringify(e.frameAt(t).frame.firework)).toBe(a);
      const other = await load(cfg);
      expect(JSON.stringify(other.frameAt(t).frame.firework)).toBe(a);
    }
  });
  it("reduced motion: no launch, no flash — the word fades in place", async () => {
    const e = await load(cfg);
    e.lowMotion = true;
    const plan = e.units[0]!.firework!;
    const targets = new Set(plan.shells.flatMap((s) => s.dots).map((d) => `${d.x}|${d.y}`));
    for (const t of [50, 300, 600, 900, 2500, 3400]) {
      const fw = e.frameAt(t).frame.firework!;
      expect(fw.rockets).toHaveLength(0);
      expect(fw.flashes).toHaveLength(0);
      for (const s of fw.sparks) expect(targets.has(`${s.x}|${s.y}`)).toBe(true);
    }
    expect(e.frameAt(50).frame.firework!.sparks[0]!.a).toBeLessThan(e.frameAt(600).frame.firework!.sparks[0]!.a);
  });
  it("split shells never flash faster than MAX_FLASH_HZ, at any speed", async () => {
    const e = await load(show("Pneumonoultramicroscopic", { holdMs: 2400 }, { aspectRatio: "9:16" }));
    const plan = e.units[0]!.firework!;
    expect(plan.shells.length).toBeGreaterThan(1);
    const timing = { enterMs: 900, holdMs: 2400, exitMs: 700 };
    const flashCount: number[] = [];
    for (const speed of [1, 2, 4]) {
      // wall-clock times at which a flash starts
      const starts: number[] = [];
      let prev = 0;
      for (let t = 0; t < 4000; t += 5) {
        const n = fireworkAt(plan, t, timing, { speed }).flashes.length;
        if (n > prev) starts.push(t / speed);
        prev = n;
      }
      for (let i = 1; i < starts.length; i++) expect(starts[i]! - starts[i - 1]!).toBeGreaterThanOrEqual(1000 / MAX_FLASH_HZ - 5);
      flashCount.push(starts.length);
    }
    expect(flashCount[0]).toBe(plan.shells.length); // every shell flashes at 1×
    expect(flashCount[2]).toBe(1); // at 4× only the first does
    expect(FIREWORK_SHELL_DELAY_MS).toBeGreaterThan(1000 / MAX_FLASH_HZ);
  });
  it("plans fit the sky width; very long words split into stacked lines", () => {
    const city = new CityGenerator().generate(3, 18, "skyline", 16, 9 / 16);
    const letters = Array.from({ length: 24 }, () => Array.from({ length: 16 }, () => [1, 1, 1, 1, 1, 1, 1, 1]));
    const plan = planFirework(city, letters, letters.map(() => "a"), { seed: 3, unitIndex: 0, aspect: 9 / 16, waterBand: 0.22 });
    expect(plan.bounds.minX).toBeGreaterThanOrEqual(0);
    expect(plan.bounds.maxX).toBeLessThanOrEqual(city.worldWidth);
    expect(plan.shells.length).toBeGreaterThan(1);
  });
  it("renders on a canvas, including the reflection pass", async () => {
    const canvas = createCanvas(640, 360);
    const e = new CityLightEngineImpl(canvas as never);
    await e.load(cfg);
    for (const t of [200, 600, 1200, 2500, 3400]) e.renderAt(t);
    expect(e.rendererStats!.framesDrawn).toBe(5);
    e.destroy();
  });
});

describe("share links and editor", () => {
  it("latinUnits round-trips; links without it decode without it", async () => {
    const en = starterShowConfig("en");
    expect(await decodeShowConfig(await encodeShowConfig(en))).toEqual(en);
    const old = await decodeShowConfig(await encodeShowConfig({ ...en, playback: { ...base.playback } }));
    expect(old.playback.latinUnits).toBeUndefined();
    expect(validateShowConfig({ ...en, playback: { ...en.playback, latinUnits: "syllable" } }).ok).toBe(false);
  });
  it("editing the text turns word units on when it has Latin words, unchanged text keeps them as they were", () => {
    const old: ShowConfig = { ...show("Miss you"), playback: { ...base.playback } };
    const st = stateFromConfig(old);
    const same = configFromState({ ...st, theme: "neon-future" }, old);
    expect(same.ok && same.config.playback.latinUnits).toBe(undefined);
    const edited = configFromState({ ...st, text: "Miss you so much" }, old);
    expect(edited.ok && edited.config.playback.latinUnits).toBe("word");
    const zh = configFromState({ ...st, text: "想你" }, show("Miss you"));
    expect(zh.ok && "latinUnits" in zh.config.playback).toBe(false);
  });
});

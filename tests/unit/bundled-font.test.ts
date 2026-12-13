// Bundled glyph font: coverage table and share-link snapshot selection.
import { describe, it, expect } from "vitest";
import { bundledCovers, bundledGlyphReady } from "../../src/engine/glyph/bundledFont";
import { BUNDLED_FONT_DIR, BUNDLED_FONT_SLICES } from "../../src/engine/glyph/bundledFontData";
import { FONT_STACKS, DEFAULT_FONT_ID, EmbeddedGlyphSource, createGlyphSnapshot } from "../../src/engine/glyph/glyph";
import { CityLightEngineImpl } from "../../src/engine/engine";
import { createDefaultShowConfig, createTextShowConfig } from "../../src/engine/config/showConfig";
import { buildShareLinks, collectSnapshots, type DrawnGlyph } from "../../src/sharing/share";
import { decodeShowConfig } from "../../src/sharing/codec/codec";
import { readFileSync } from "node:fs";

const embedded = new EmbeddedGlyphSource();
const GLYPH_VERSION = createDefaultShowConfig().glyphVersion;
const size = createDefaultShowConfig().typography.matrixSize;

describe("bundled font coverage", () => {
  it("matches the installed @fontsource package and lists every slice", () => {
    const pkg = JSON.parse(readFileSync("node_modules/@fontsource/noto-sans-sc/package.json", "utf8")) as { version: string };
    expect(BUNDLED_FONT_DIR).toBe(`noto-sans-sc-700-${pkg.version}`);
    expect(BUNDLED_FONT_SLICES.split(";").length).toBe(101);
  });

  it("covers common CJK, Latin, punctuation and the show's symbols, not emoji", () => {
    for (const g of ["我", "想", "你", "了", "♡", "♥", "★", "☺", "生", "霜", "A", "z", "é", "。", "！", "？"]) expect(bundledCovers(g), g).toBe(true);
    for (const g of ["😀", "👨‍👩‍👧", "é", "͸", "𠀀"]) expect(bundledCovers(g), g).toBe(false);
  });

  it("draws with the bundled family first", () => {
    expect(FONT_STACKS[DEFAULT_FONT_ID]!.startsWith('"SkyLetter Sans",')).toBe(true);
  });

  it("is never 'ready' without a DOM (headless rasterization uses system fonts)", () => {
    expect(bundledGlyphReady("我")).toBe(false);
  });
});

describe("share links leave out snapshots the bundled font makes unnecessary", () => {
  /** The stage drew every glyph; covered ones from the loaded bundled font. */
  const drawn: DrawnGlyph = (g) => ({
    snapshot: createGlyphSnapshot(embedded, g, size, DEFAULT_FONT_ID, GLYPH_VERSION),
    portable: bundledCovers(g),
  });

  it("skips covered glyphs and keeps the rest", () => {
    const cfg = createTextShowConfig(createDefaultShowConfig(), "生日😀快乐");
    expect(collectSnapshots(cfg, embedded, drawn).map((s) => s.char)).toEqual(["😀"]);
  });

  it("keeps snapshots an incoming link already carries", () => {
    const cfg = createDefaultShowConfig();
    const incoming = { ...cfg, glyphSnapshots: collectSnapshots(cfg, embedded) };
    expect(collectSnapshots(incoming, embedded, drawn)).toHaveLength(5);
  });

  it("freezes what the stage drew, decided when it drew it, not what the font can do now", () => {
    // The stage fell back to another font for 生 (its slice was late), so
    // even though 生 is covered, the link carries the stage's own matrix —
    // not a fresh rasterization by today's source.
    const cfg = createTextShowConfig(createDefaultShowConfig(), "生日");
    const stageMatrix = Array.from({ length: size }, (_, y) => Array.from({ length: size }, (_, x) => (x === y ? 1 : 0)));
    const stage: DrawnGlyph = (g) => g === "生"
      ? { snapshot: { char: g, size, fontId: "embedded", glyphVersion: GLYPH_VERSION, width: size, height: size, data: stageMatrix.flat() }, portable: false }
      : drawn(g);
    const today = { rasterize: () => { throw new Error("must not re-rasterize a glyph the stage drew"); } };
    const snaps = collectSnapshots(cfg, today, stage);
    expect(snaps.map((s) => s.char)).toEqual(["生"]);
    expect(snaps[0]!.data).toEqual(stageMatrix.flat());
    expect(snaps[0]!.fontId).toBe(DEFAULT_FONT_ID);
  });

  it("rasterizes glyphs the stage has no record of", () => {
    const cfg = createTextShowConfig(createDefaultShowConfig(), "生日");
    expect(collectSnapshots(cfg, embedded, () => undefined).map((s) => s.char)).toEqual(["生", "日"]);
  });

  it("the default show shares as a bare-settings link with no snapshot notice", async () => {
    const links = await buildShareLinks(createDefaultShowConfig(), "https://skyletter.orangely.xyz", "/", embedded, drawn);
    const payload = /#p=([bn]\.[A-Za-z0-9_-]+)$/.exec(links.playUrl)?.[1];
    expect(payload).toBeDefined();
    expect(payload!.length).toBeLessThan(44); // U18d: the 24 default typography costs one or two characters
    expect(links.snapshotOmitted).toBe(false);
    const decoded = await decodeShowConfig(payload!);
    expect(decoded.glyphSnapshots).toBeUndefined();
    expect(decoded).toEqual(createDefaultShowConfig());
  });
});

describe("the engine records how it drew each glyph", () => {
  it("keeps the drawn matrices per load; headless glyphs are never portable", async () => {
    const engine = new CityLightEngineImpl();
    await engine.load(createTextShowConfig(createDefaultShowConfig(), "生日"));
    const g = engine.drawnGlyph("生");
    expect(g?.portable).toBe(false);
    expect(g?.snapshot.data.length).toBe(size * size);
    expect(engine.drawnGlyph("我")).toBeUndefined();
    await engine.load(createDefaultShowConfig());
    expect(engine.drawnGlyph("生")).toBeUndefined();
    expect(engine.drawnGlyph("我")?.portable).toBe(false);
    engine.destroy();
  });

  it("records an incoming link's snapshot as what was drawn", async () => {
    const cfg = createDefaultShowConfig();
    const glyphSnapshots = collectSnapshots(cfg, embedded);
    const engine = new CityLightEngineImpl();
    await engine.load({ ...cfg, glyphSnapshots });
    expect(engine.drawnGlyph("我")?.snapshot).toEqual(glyphSnapshots[0]);
    engine.destroy();
  });
});

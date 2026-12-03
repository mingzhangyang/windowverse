// Bundled glyph font: coverage table and share-link snapshot selection.
import { describe, it, expect } from "vitest";
import { bundledCovers, bundledGlyphReady } from "../../src/engine/glyph/bundledFont";
import { BUNDLED_FONT_DIR, BUNDLED_FONT_SLICES } from "../../src/engine/glyph/bundledFontData";
import { FONT_STACKS, DEFAULT_FONT_ID, EmbeddedGlyphSource } from "../../src/engine/glyph/glyph";
import { createDefaultShowConfig, createTextShowConfig } from "../../src/engine/config/showConfig";
import { buildShareLinks, collectSnapshots } from "../../src/sharing/share";
import { decodeShowConfig } from "../../src/sharing/codec/codec";
import { readFileSync } from "node:fs";

const embedded = new EmbeddedGlyphSource();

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
  const ready = (g: string) => bundledCovers(g);

  it("skips covered glyphs and keeps the rest", () => {
    const cfg = createTextShowConfig(createDefaultShowConfig(), "生日😀快乐");
    expect(collectSnapshots(cfg, embedded, (g) => !ready(g)).map((s) => s.char)).toEqual(["😀"]);
  });

  it("keeps snapshots an incoming link already carries", () => {
    const cfg = createDefaultShowConfig();
    const incoming = { ...cfg, glyphSnapshots: collectSnapshots(cfg, embedded) };
    expect(collectSnapshots(incoming, embedded, (g) => !ready(g))).toHaveLength(5);
  });

  it("the default show shares as a bare-settings link with no snapshot notice", async () => {
    const links = await buildShareLinks(createDefaultShowConfig(), "https://skyletter.orangely.xyz", "/", embedded, (g) => !ready(g));
    expect(links.playUrl).toBe("https://skyletter.orangely.xyz/#p=b.AAA");
    expect(links.snapshotOmitted).toBe(false);
    expect((await decodeShowConfig("b.AAA")).glyphSnapshots).toBeUndefined();
  });
});

import { describe, it, expect, vi, afterEach } from "vitest";
import { createCanvas } from "@napi-rs/canvas";
import { setCanvasFactory } from "../../src/engine/renderer/canvasFactory";
import { createDefaultShowConfig, createTextShowConfig, validateShowConfig, type ShowConfig } from "../../src/engine/config/showConfig";
import { encodeShowConfig, decodeShowConfig } from "../../src/sharing/codec/codec";
import { buildShareLinks, collectSnapshots, parseShareRoute, shareUrls, SHARE_URL_LIMIT } from "../../src/sharing/share";
import { CanvasGlyphSource, EmbeddedGlyphSource, snapshotToMatrix } from "../../src/engine/glyph/glyph";
import { configFromState, stateFromConfig } from "../../src/app/editorState";
import { CityLightEngineImpl } from "../../src/engine/engine";
import { buildBlocks, encodeQr, drawQr, rsCheck, byteCapacity } from "../../src/sharing/qr/qr";
import { POSTER_SIZES, posterLayout, posterHeadline, coverCrop, containFrame } from "../../src/sharing/poster";

setCanvasFactory((w, h) => createCanvas(w, h));

const ORIGIN = "https://skyletter.orangely.xyz";
const embedded = new EmbeddedGlyphSource();

function withSnapshots(cfg: ShowConfig): ShowConfig {
  return { ...cfg, glyphSnapshots: collectSnapshots(cfg, embedded) };
}

describe("codec: back-compat + snapshot wire packing (M5 §11)", () => {
  it("plain configs (M0–M4 links) round-trip unchanged", async () => {
    const cfg = createDefaultShowConfig();
    const back = await decodeShowConfig(await encodeShowConfig(cfg));
    expect(back).toEqual(cfg);
    expect(back.glyphSnapshots).toBeUndefined();
  });

  it("snapshots survive encode/decode within quantization error", async () => {
    const cfg = withSnapshots(createDefaultShowConfig());
    expect(cfg.glyphSnapshots).toHaveLength(5);
    const back = await decodeShowConfig(await encodeShowConfig(cfg));
    expect(back.glyphSnapshots).toHaveLength(5);
    for (let i = 0; i < 5; i++) {
      const a = cfg.glyphSnapshots![i]!;
      const b = back.glyphSnapshots![i]!;
      expect(b.char).toBe(a.char);
      expect(b.size).toBe(a.size);
      const ma = snapshotToMatrix(a);
      const mb = snapshotToMatrix(b);
      for (let y = 0; y < a.height; y++)
        for (let x = 0; x < a.width; x++)
          expect(Math.abs(mb[y]![x]! - ma[y]![x]!)).toBeLessThanOrEqual(1 / 30 + 0.001);
    }
  });

  it("packed wire form is much shorter than raw snapshot JSON would be", async () => {
    const cfg = withSnapshots(createTextShowConfig(createDefaultShowConfig(), "Happy birthday to you"));
    const enc = await encodeShowConfig(cfg);
    // raw JSON of the canonical config is >5kB of snapshot numbers alone;
    // the packed+gzipped link stays shareable
    expect(enc.length).toBeLessThan(2000);
    const back = await decodeShowConfig(enc);
    expect(back.glyphSnapshots!.length).toBeGreaterThan(8);
  });

  it("validation rejects malformed snapshots", () => {
    const base = createDefaultShowConfig();
    const good = collectSnapshots(base, embedded)[0]!;
    const bad1 = { ...base, glyphSnapshots: [{ ...good, size: 15 }] };
    expect(validateShowConfig(bad1).ok).toBe(false);
    const bad2 = { ...base, glyphSnapshots: [{ ...good, data: good.data.slice(0, 10) }] };
    expect(validateShowConfig(bad2).ok).toBe(false);
    const bad3 = { ...base, glyphSnapshots: [{ ...good, data: good.data.map((v, i) => (i === 0 ? 2 : v)) }] };
    expect(validateShowConfig(bad3).ok).toBe(false);
    const bad4 = { ...base, glyphSnapshots: Array.from({ length: 65 }, () => good) };
    expect(validateShowConfig(bad4).ok).toBe(false);
  });
});

describe("share route parsing (M5 §11)", () => {
  it("parses editor and play links in any order", () => {
    expect(parseShareRoute("#c=abc")).toEqual({ encoded: "abc", play: false, legacy: false });
    expect(parseShareRoute("#c=abc&play=1")).toEqual({ encoded: "abc", play: true, legacy: false });
    expect(parseShareRoute("#play=1&c=abc")).toEqual({ encoded: "abc", play: true, legacy: false });
    expect(parseShareRoute("#s=xyz")).toEqual({ encoded: "xyz", play: false, legacy: true });
    expect(parseShareRoute("")).toEqual({ encoded: null, play: false, legacy: false });
    expect(parseShareRoute("#c=")).toEqual({ encoded: null, play: false, legacy: false });
    expect(parseShareRoute("#play=1")).toEqual({ encoded: null, play: true, legacy: false });
  });

  it("keeps the original play payload and accepts the letter flag in either order", () => {
    const urls = shareUrls(ORIGIN, "/", "b.AAA");
    expect(urls.letterUrl).toBe(`${urls.playUrl}&letter=1`);
    for (const hash of [new URL(urls.letterUrl).hash, "#letter=1&p=b.AAA"]) {
      expect(parseShareRoute(hash)).toEqual({ encoded: "b.AAA", play: true, letter: true, legacy: false });
    }
    expect(parseShareRoute("#p=&letter=1")).toMatchObject({ encoded: null, play: true, letter: true });
    // share-link v4 letters
    expect(parseShareRoute("#l=b.AAA")).toEqual({ encoded: "b.AAA", play: true, letter: true, legacy: false });
    expect(parseShareRoute("#l=")).toEqual({ encoded: null, play: false, legacy: false });
  });

  it("shareUrls builds the short #p= play variant", () => {
    const u = shareUrls(ORIGIN, "/", "z.abc");
    expect(u.editorUrl).toBe(`${ORIGIN}/#c=z.abc`);
    expect(u.playUrl).toBe(`${ORIGIN}/#p=z.abc`);
    expect(parseShareRoute(new URL(u.playUrl).hash)).toEqual({ encoded: "z.abc", play: true, legacy: false });
  });
});

describe("buildShareLinks length guard (M5 §11)", () => {
  it("includes snapshots for a typical short show", async () => {
    const links = await buildShareLinks(createDefaultShowConfig(), ORIGIN, "/", embedded);
    expect(links.snapshotIncluded).toBe(true);
    expect(links.snapshotOmitted).toBe(false);
    expect(links.playUrl.length).toBeLessThanOrEqual(SHARE_URL_LIMIT);
    expect(links.config.glyphSnapshots).toHaveLength(5);
  });

  it("counts the opening flag against the snapshot budget", async () => {
    const cfg = createDefaultShowConfig();
    const links = await buildShareLinks(cfg, ORIGIN, "/", embedded);
    const padding = "a".repeat(SHARE_URL_LIMIT - links.playUrl.length);
    const tight = await buildShareLinks(cfg, ORIGIN, "/" + padding, embedded);
    expect(tight.snapshotOmitted).toBe(true);
    expect(tight.letterUrl.length).toBeLessThanOrEqual(SHARE_URL_LIMIT);
  });

  it("omits snapshots (visibly) when the letter URL would exceed the limit", async () => {
    // high-entropy rasterizer: gzip cannot shrink pseudo-random matrices,
    // so a long text's snapshots cannot fit — the guard must trip anywhere
    const noisy = {
      rasterize(g: string, size: number): number[][] {
        let s = 1234567 + g.codePointAt(0)! * 7919;
        const rnd = () => { s = (s * 1103515245 + 12345) & 0x7fffffff; return (s % 1000) / 1000; };
        return Array.from({ length: size }, () => Array.from({ length: size }, rnd));
      },
    };
    const longText = "天地玄黄宇宙洪荒日月盈昃辰宿列张寒来暑往秋收冬藏云腾致雨露结为霜金生丽水玉出昆冈";
    const baseCfg = createDefaultShowConfig();
    const cfg: ShowConfig = { ...baseCfg, title: longText, scenes: [{ text: longText }] };
    expect(validateShowConfig(cfg).ok).toBe(true);
    const incoming = { ...cfg, glyphSnapshots: collectSnapshots(cfg, noisy) };
    const links = await buildShareLinks(incoming, ORIGIN, "/", noisy);
    expect(links.snapshotIncluded).toBe(false);
    expect(links.snapshotOmitted).toBe(true);
    expect(links.config.glyphSnapshots).toBeUndefined();
    const back = await decodeShowConfig(parseShareRoute(new URL(links.playUrl).hash).encoded!);
    expect(back.scenes.map((s) => s.text).join("")).toBe(longText);
    expect(back.glyphSnapshots).toBeUndefined();
    expect(links.playUrl.length).toBeLessThanOrEqual(SHARE_URL_LIMIT);
  });

  it("reuses the first size-compatible snapshot and rasterizes only missing glyphs", () => {
    const cfg = createTextShowConfig(createDefaultShowConfig(), "AB");
    const a = collectSnapshots(cfg, embedded)[0]!;
    const rasterize = vi.fn((g: string, size: number) => embedded.rasterize(g, size));
    const snaps = collectSnapshots({ ...cfg, glyphSnapshots: [{ ...a, size: a.size + 1 }, a, { ...a, data: a.data.map(() => 0) }] }, { rasterize });
    expect(snaps[0]).toEqual(a);
    expect(snaps.map((s) => s.char)).toEqual(["A", "B"]);
    expect(rasterize).toHaveBeenCalledTimes(1);
  });

  it("collectSnapshots dedupes graphemes and skips whitespace", () => {
    const cfg = createTextShowConfig(createDefaultShowConfig(), "我想想你 了");
    const snaps = collectSnapshots(cfg, embedded);
    expect(snaps.map((s) => s.char).sort()).toEqual(["了", "你", "想", "我"].sort());
  });
});

describe("cross-device glyph determinism (M5 §11)", () => {
  afterEach(() => vi.restoreAllMocks());

  async function litTextKeys(cfg: ShowConfig): Promise<string[]> {
    const canvas = createCanvas(1280, 720);
    const eng = new CityLightEngineImpl(canvas as never);
    await eng.load(cfg);
    const { frame } = eng.frameAt(1600);
    const keys = [...frame.lit.entries()].filter(([, v]) => v.isText).map(([k]) => k).sort();
    eng.destroy();
    return keys;
  }

  it("decode -> editor -> re-share preserves the sender's rendered glyphs", async () => {
    const incoming = await decodeShowConfig(await encodeShowConfig(withSnapshots(createDefaultShowConfig())));
    const expected = await litTextKeys(incoming);
    expect(expected.length).toBeGreaterThan(50);
    const edited = configFromState(stateFromConfig(incoming), incoming);
    if (!edited.ok) throw new Error("editor rejected shared config");
    const wrong = vi.spyOn(CanvasGlyphSource.prototype, "rasterize").mockImplementation(
      (_g: string, size = 16) => Array.from({ length: size }, () => Array<number>(size).fill(0.9)),
    );
    const links = await buildShareLinks(edited.config, ORIGIN, "/", new CanvasGlyphSource({}));
    expect(links.snapshotIncluded).toBe(true);
    expect(wrong).not.toHaveBeenCalled();
    const back = await decodeShowConfig(decodeURIComponent(parseShareRoute(new URL(links.playUrl).hash).encoded!));
    expect(await litTextKeys(back)).toEqual(expected);
  });

  it("snapshot config renders identical lit sets even with a wrong local glyph source", async () => {
    const cfg = withSnapshots(createDefaultShowConfig());
    const expected = await litTextKeys(cfg);
    expect(expected.length).toBeGreaterThan(50);
    // a "different device" whose local font rasterizes everything as blobs
    const spy = vi.spyOn(CanvasGlyphSource.prototype, "rasterize").mockImplementation(
      ((_g: string, size = 16) => Array.from({ length: size }, () => Array<number>(size).fill(0.9))) as never,
    );
    const withWrongSource = await litTextKeys(cfg);
    expect(withWrongSource).toEqual(expected);
    // sanity: the wrong source really would have changed the show without snapshots
    const plain = createDefaultShowConfig();
    const wrongNoSnapshot = await litTextKeys(plain);
    expect(wrongNoSnapshot).not.toEqual(expected);
    spy.mockRestore();
  });
});

describe("QR encoder (M5 §11)", () => {
  it("produces the right size class and is deterministic", () => {
    const a = encodeQr("HELLO");
    expect(a.version).toBe(1);
    expect(a.size).toBe(21);
    const b = encodeQr("HELLO");
    expect(b.modules).toEqual(a.modules);
    const url = "https://skyletter.orangely.xyz/#c=gz.abc&play=1";
    const q = encodeQr(url);
    expect(q.size).toBe(q.version * 4 + 17);
    expect(new TextEncoder().encode(url).length).toBeLessThanOrEqual(byteCapacity(q.version));
    if (q.version > 1) expect(new TextEncoder().encode(url).length).toBeGreaterThan(byteCapacity(q.version - 1));
  });

  it("every RS block has zero syndromes", () => {
    for (const sample of ["HELLO", "https://skyletter.orangely.xyz/#c=gz.H4sIAAAAAAAAAw&play=1", "x".repeat(500), "天际来信".repeat(30)]) {
      const { blocks } = buildBlocks(sample);
      for (const b of blocks) expect(rsCheck([...b.data, ...b.ecc], b.ecc.length)).toBe(true);
    }
  });

  it("has finder patterns at three corners and a correct timing pattern", () => {
    const q = encodeQr("https://example.com/play");
    const m = q.modules;
    const finderAt = (r0: number, c0: number) => {
      for (let dr = 0; dr < 7; dr++)
        for (let dc = 0; dc < 7; dc++) {
          const want = dr === 0 || dr === 6 || dc === 0 || dc === 6 || (dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4);
          expect(m[r0 + dr]![c0 + dc]).toBe(want);
        }
    };
    finderAt(0, 0);
    finderAt(0, q.size - 7);
    finderAt(q.size - 7, 0);
    for (let i = 8; i < q.size - 8; i++) {
      expect(m[6]![i]).toBe(i % 2 === 0);
      expect(m[i]![6]).toBe(i % 2 === 0);
    }
  });

  it("format info decodes to level M with a valid BCH remainder", () => {
    const q = encodeQr("format check");
    const m = q.modules;
    let bits = 0;
    for (let i = 0; i < 15; i++) {
      const r = i < 6 ? i : i < 8 ? i + 1 : q.size - 15 + i;
      if (m[r]![8]) bits |= 1 << i;
    }
    const unmasked = bits ^ 0x5412;
    const data = unmasked >> 10;
    expect(data >> 3).toBe(0); // level M indicator bits are 0b00
    // BCH(15,5): the full 15-bit word must be divisible by the generator 0x537
    let d = unmasked;
    for (let i = 14; i >= 10; i--) if ((d >>> i) & 1) d ^= 0x537 << (i - 10);
    expect(d).toBe(0);
    // horizontal copy agrees
    let bits2 = 0;
    for (let i = 0; i < 15; i++) {
      const c = i < 8 ? q.size - i - 1 : i === 8 ? 7 : 15 - i - 1;
      if (m[8]![c]) bits2 |= 1 << i;
    }
    expect(bits2).toBe(bits);
  });

  it("version info (v>=7) carries the version with valid BCH", () => {
    const q = encodeQr("v".repeat(200));
    expect(q.version).toBeGreaterThanOrEqual(7);
    let bits = 0;
    for (let i = 0; i < 18; i++) {
      if (q.modules[Math.floor(i / 3)]![(i % 3) + q.size - 11]) bits |= 1 << i;
    }
    expect(bits >> 12).toBe(q.version);
    let d = bits;
    for (let i = 17; i >= 12; i--) if ((d >>> i) & 1) d ^= 0x1f25 << (i - 12);
    expect(d).toBe(0);
  });

  it("drawQr paints a quiet zone and dark finder centers", () => {
    const q = encodeQr("HELLO");
    const scale = 4;
    const dim = (q.size + 8) * scale;
    const canvas = createCanvas(dim, dim);
    const ctx = canvas.getContext("2d");
    drawQr(ctx as never, q, 0, 0, scale);
    const px = (x: number, y: number) => {
      const d = ctx.getImageData(x, y, 1, 1).data;
      return d[0]! + d[1]! + d[2]!;
    };
    expect(px(2, 2)).toBe(765); // quiet zone is white
    expect(px((4 + 3) * scale + 1, (4 + 3) * scale + 1)).toBe(0); // finder center is black
  });

  it("rejects payloads beyond V40-M capacity", () => {
    expect(() => encodeQr("x".repeat(3000))).toThrow(/too long/);
  });
});

describe("poster layout (M5 §11)", () => {
  it("regions are in-bounds and never overlap for both sizes", () => {
    for (const size of Object.values(POSTER_SIZES)) {
      const L = posterLayout(size.width, size.height);
      const inside = (r: { x: number; y: number; w: number; h: number }) =>
        r.x >= 0 && r.y >= 0 && r.x + r.w <= size.width && r.y + r.h <= size.height;
      for (const r of [L.image, L.kicker, L.text, L.tagline, L.brand, L.site, L.qrCard, L.qr, L.qrCaption]) expect(inside(r)).toBe(true);
      const ordered = [L.image, L.kicker, L.text, L.tagline, L.brand, L.site];
      for (let i = 1; i < ordered.length; i++) {
        expect(ordered[i-1]!.y + ordered[i-1]!.h).toBeLessThanOrEqual(ordered[i]!.y);
      }
      expect(Math.floor(L.qr.w / (177 + 8))).toBeGreaterThanOrEqual(2);
      expect(posterLayout(size.width, size.height, false).text.w).toBeGreaterThan(L.text.w);
      // text column and QR card are horizontally disjoint
      expect(L.text.x + L.text.w).toBeLessThanOrEqual(L.qrCard.x);
      expect(L.tagline.x + L.tagline.w).toBeLessThanOrEqual(L.qrCard.x);
      expect(L.brand.x + L.brand.w).toBeLessThanOrEqual(L.qrCard.x);
      // QR sits inside its card, caption below the QR inside the card
      expect(L.qr.x).toBeGreaterThan(L.qrCard.x);
      expect(L.qr.y + L.qr.h).toBeLessThanOrEqual(L.qrCaption.y);
      expect(L.qrCaption.y + L.qrCaption.h).toBeLessThanOrEqual(L.qrCard.y + L.qrCard.h);
      // image occupies the top, brand the bottom
      expect(L.image.y).toBe(0);
      expect(L.brand.y + L.brand.h).toBeLessThanOrEqual(size.height);
    }
  });

  it("coverCrop crops the overflowing dimension symmetrically", () => {
    const wide = coverCrop(1280, 720, { x: 0, y: 0, w: 1080, h: 837 });
    expect(wide.h).toBe(720);
    expect(wide.w).toBeLessThan(1280);
    expect(wide.x).toBeGreaterThan(0);
    const tall = coverCrop(540, 960, { x: 0, y: 0, w: 1080, h: 670 });
    expect(tall.w).toBe(540);
    expect(tall.h).toBeLessThan(960);
  });

  it("contains the entire frame at all four aspects without stretching", () => {
    const dst = { x: 56, y: 34, w: 968, h: 500 };
    for (const [w, h] of [[960, 540], [540, 960], [600, 600], [480, 600]] as const) {
      const fit = containFrame(w, h, dst);
      expect(fit.w / fit.h).toBeCloseTo(w / h, 10);
      expect(fit.x).toBeGreaterThanOrEqual(dst.x - 0.001);
      expect(fit.y).toBeGreaterThanOrEqual(dst.y - 0.001);
      expect(fit.x + fit.w).toBeLessThanOrEqual(dst.x + dst.w + 0.001);
      expect(fit.y + fit.h).toBeLessThanOrEqual(dst.y + dst.h + 0.001);
      expect(fit.x + fit.w / 2).toBeCloseTo(dst.x + dst.w / 2, 10);
      expect(fit.y + fit.h / 2).toBeCloseTo(dst.y + dst.h / 2, 10);
    }
  });

  it("posterHeadline takes the first line and truncates by grapheme", () => {
    expect(posterHeadline("我想你了\n第二行")).toBe("我想你了");
    expect(posterHeadline("一二三四五六七八九十甲乙丙丁戊己")).toBe("一二三四五六七八九十甲乙丙丁…");
    expect(posterHeadline("短文本")).toBe("短文本");
  });
});

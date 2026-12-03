// Compact share-link wire format "z." (diff vs frozen base + binary glyph
// tail + deflate-raw) and the #p= play route. Old gz./raw. links and
// #c=...&play=1 routes must keep working.
import { describe, it, expect } from "vitest";
import { createDefaultShowConfig, createTextShowConfig, type ShowConfig } from "../../src/engine/config/showConfig";
import { encodeShowConfig, decodeShowConfig } from "../../src/sharing/codec/codec";
import { buildShareLinks, collectSnapshots, parseShareRoute } from "../../src/sharing/share";
import { EmbeddedGlyphSource } from "../../src/engine/glyph/glyph";

const ORIGIN = "https://skyletter.orangely.xyz";
const embedded = new EmbeddedGlyphSource();
const b64url = (bytes: Uint8Array) => btoa(Array.from(bytes, (b) => String.fromCharCode(b)).join("")).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
async function compress(bytes: Uint8Array, format: CompressionFormat): Promise<Uint8Array> {
  return new Uint8Array(await new Response(new Blob([bytes as BlobPart]).stream().pipeThrough(new CompressionStream(format))).arrayBuffer());
}
/** smooth grayscale rasterizer, like a real font's anti-aliased edges */
const gray = {
  rasterize(g: string, size: number): number[][] {
    const k = g.codePointAt(0)! % 7;
    return Array.from({ length: size }, (_, y) => Array.from({ length: size }, (_, x) => {
      const v = Math.max(0, 1 - Math.hypot(x - size / 2, y - size / 2 - k / 3) / (size / 2.2));
      return Math.round(v * 1000) / 1000;
    }));
  },
};

describe("share link v2 wire format", () => {
  it("uses the z. prefix and keeps the default show tiny", async () => {
    const enc = await encodeShowConfig(createDefaultShowConfig());
    expect(enc.startsWith("z.")).toBe(true);
    expect(enc.length).toBeLessThan(16);
  });

  it("round-trips configs that diverge from the base, including removed optional keys", async () => {
    const base = createDefaultShowConfig();
    const pb = { ...base.playback, mode: "scroll" as const, holdMs: 2100 };
    delete pb.speed;
    delete pb.preset;
    const cfg: ShowConfig = {
      ...createTextShowConfig(base, "生日快乐"),
      seed: 42,
      theme: "neon-future",
      textColor: "#ff8800",
      lighting: { ...base.lighting, glow: 0.55 },
      playback: pb,
    };
    cfg.scenes = [{ text: "生日" }, { text: "快乐", durationMs: 4000, enter: base.playback.enter }];
    const back = await decodeShowConfig(await encodeShowConfig(cfg));
    expect(back).toEqual(cfg);
    expect("speed" in back.playback).toBe(false);
  });

  it("packs grayscale snapshots: lit cells stay lit, brightness within 1/30", async () => {
    const cfg = createTextShowConfig(createDefaultShowConfig(), "Hi!");
    const withSnap = { ...cfg, glyphSnapshots: collectSnapshots(cfg, gray) };
    const back = await decodeShowConfig(await encodeShowConfig(withSnap));
    expect(back.glyphSnapshots).toHaveLength(withSnap.glyphSnapshots.length);
    withSnap.glyphSnapshots.forEach((a, i) => {
      const b = back.glyphSnapshots![i]!;
      expect({ ...b, data: [] }).toEqual({ ...a, data: [] });
      a.data.forEach((v, j) => {
        expect(b.data[j]! > 0.05).toBe(v > 0.05);
        if (v > 0.05) expect(Math.abs(b.data[j]! - v)).toBeLessThanOrEqual(1 / 30 + 0.001);
        else expect(b.data[j]).toBe(0);
      });
    });
  });

  it("keeps non-default snapshot metadata", async () => {
    const cfg = createDefaultShowConfig();
    const snaps = collectSnapshots(cfg, embedded).map((s, i) => (i === 0 ? { ...s, fontId: "other-font", glyphVersion: "v9" } : s));
    const back = await decodeShowConfig(await encodeShowConfig({ ...cfg, glyphSnapshots: snaps }));
    expect(back.glyphSnapshots).toEqual(snaps);
  });

  it("rejects a glyph tail that does not match the snapshot list", async () => {
    const enc = async (bytes: Uint8Array) => "z." + b64url(await compress(bytes, "deflate-raw"));
    const json = new TextEncoder().encode(JSON.stringify({ $g: ["A"] }));
    const short = new Uint8Array(json.length + 1 + 10); short.set(json);
    await expect(decodeShowConfig(await enc(short))).rejects.toThrow("glyph");
    const long = new Uint8Array(json.length + 1 + 257); long.set(json);
    await expect(decodeShowConfig(await enc(long))).rejects.toThrow("glyph");
    const hot = new Uint8Array(json.length + 1 + 256); hot.set(json); hot[json.length + 1] = 200;
    await expect(decodeShowConfig(await enc(hot))).rejects.toThrow("glyph");
  });

  it("still decodes legacy gz. and raw. links", async () => {
    const cfg = createTextShowConfig(createDefaultShowConfig(), "旧链接");
    const json = new TextEncoder().encode(JSON.stringify(cfg));
    expect(await decodeShowConfig("gz." + b64url(await compress(json, "gzip")))).toEqual(cfg);
    expect(await decodeShowConfig("raw." + b64url(json))).toEqual(cfg);
  });

  it("default play link with glyph snapshots is a fraction of the old ~1.7k chars", async () => {
    const links = await buildShareLinks(createDefaultShowConfig(), ORIGIN, "/", gray);
    expect(links.snapshotIncluded).toBe(true);
    expect(links.playUrl).toMatch(/^https:\/\/skyletter\.orangely\.xyz\/#p=z\./);
    expect(links.playUrl.length).toBeLessThan(700);
    const route = parseShareRoute(new URL(links.playUrl).hash);
    expect(route.play).toBe(true);
    expect((await decodeShowConfig(route.encoded!)).glyphSnapshots).toHaveLength(5);
  });

  it("old #c=...&play=1 play links still route to the play view", () => {
    expect(parseShareRoute("#c=gz.abc&play=1")).toEqual({ encoded: "gz.abc", play: true, legacy: false });
  });
});

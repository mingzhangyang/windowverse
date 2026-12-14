// Share-link wire formats: v3 numeric byte stream ("b."/"d."), v2 JSON diff
// ("z.", decode only since v4), and the #p= play route. Old gz./raw. links
// and #c=...&play=1 routes must keep working. v4 has share-link-v4.test.ts.
import { describe, it, expect, vi } from "vitest";
import { createDefaultShowConfig, createTextShowConfig, type ShowConfig } from "../../src/engine/config/showConfig";
import { encodeShowConfig, decodeShowConfig } from "../../src/sharing/codec/codec";
import { packBinary, unpackBinary, expectedAfterWire, V4 } from "../../src/sharing/codec/binary";
import { buildShareLinks, collectSnapshots, parseShareRoute } from "../../src/sharing/share";
import { EmbeddedGlyphSource } from "../../src/engine/glyph/glyph";
import { classicShowConfig } from "./classicShow";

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

/** a show with most settings changed from the defaults */
function customized(): ShowConfig {
  const d = createDefaultShowConfig();
  return {
    ...createTextShowConfig(d, "生日快乐"),
    seed: 583921, theme: "neon-future", city: { layout: "twin-towers", buildingCount: 24 },
    typography: { matrixSize: 24, letterSpacing: 3, lineSpacing: 1 },
    lighting: { brightness: 0.9, glow: 0.6, ambient: 0.4 }, weather: { kind: "snow", intensity: 0.5 }, camera: { mode: "pan" },
    playback: { ...d.playback, mode: "whole", speed: 1.5, preset: "festival", enter: "domino", hold: "color-cycle", exit: "particle-disintegrate", holdMs: 2000, loop: false, lowMotion: true, scrollDirection: "ttb", segmentSeparator: "/" },
    aspectRatio: "9:16", textColor: "#ff88aa",
  };
}

describe("share link v3 numeric format", () => {
  it("preserves the frozen classic payload and appended renderer version IDs", async () => {
    const frozen = { ...classicShowConfig(), rendererVersion: "0.4.0" };
    expect(await encodeShowConfig(frozen)).toBe("b.AAA");
    expect(await decodeShowConfig("b.AAA")).toEqual(frozen);
    for (const [version, id] of [["0.4.1", 3], ["0.4.2", 4], ["0.4.3", 5], ["0.4.4", 6], ["0.4.5", 7], ["0.4.6", 8], ["0.4.7", 9], ["0.4.8", 10], ["0.4.9", 11], ["0.4.10", 12], ["0.4.11", 13], ["0.4.12", 14], ["0.4.13", 15], ["0.4.14", 16], ["0.4.15", 17], ["0.4.16", 18], ["0.4.17", 19], ["0.4.18", 20], ["0.4.19", 21]] as const) {
      const updated = { ...frozen, rendererVersion: version };
      // Field 31 in the frozen mask, appended enum IDs, never reorder.
      const bytes = new Uint8Array([128, 128, 128, 128, 8, 0, id]);
      expect(packBinary(updated)).toEqual(bytes);
      expect(unpackBinary(bytes)).toEqual(updated);
      expect(await decodeShowConfig(await encodeShowConfig(updated))).toEqual(updated);
    }
  });

  it("encodes settings as numbers: current classic, default and customized shows stay tiny", async () => {
    // The current classic show differs from the frozen base by its renderer
    // version; the scroll default also changes its scene form and mode.
    const currentClassic = classicShowConfig();
    const classic = await encodeShowConfig(currentClassic);
    expect(classic).toMatch(/^[bd]\./);
    expect(classic.length).toBeLessThan(13);
    expect(await decodeShowConfig(classic)).toEqual(currentClassic);
    const def = await encodeShowConfig(createDefaultShowConfig());
    expect(def).toMatch(/^[bdnm]\./);
    expect(def.length).toBeLessThan(44); // U18d: the 24 default typography costs one or two characters
    expect(await decodeShowConfig(def)).toEqual(createDefaultShowConfig());
    const custom = await encodeShowConfig(customized());
    expect(custom).toMatch(/^[bdnm]\./);
    expect(custom.length).toBeLessThan(90);
    expect(await decodeShowConfig(custom)).toEqual(customized());
  });

  it("round-trips scene forms, titles, negative seeds and literal enum values", async () => {
    const base = createDefaultShowConfig();
    const cases: ShowConfig[] = [
      createTextShowConfig(base, "👨‍👩‍👧 hi"),
      { ...createTextShowConfig(base, "生日快乐"), title: "给妈妈" },
      { ...base, seed: -7, scenes: [{ text: "春" }, { text: "夏秋", durationMs: 3000, enter: "ripple", hold: "twinkle", exit: "morph" }] },
      { ...base, aspectRatio: "3:2", city: { layout: "mystery", buildingCount: 5 }, rendererVersion: "9.9.9" },
    ];
    for (const cfg of cases) {
      const bin = packBinary(cfg);
      expect(bin).not.toBeNull();
      expect(unpackBinary(bin!)).toEqual(cfg);
      expect(await decodeShowConfig(await encodeShowConfig(cfg))).toEqual(cfg);
    }
  });

  it("packs snapshots, including literal chars and non-default metadata", async () => {
    const cfg = createTextShowConfig(createDefaultShowConfig(), "Hi!");
    const snaps = collectSnapshots(cfg, gray);
    snaps.push({ ...snaps[0]!, char: "♥" }, { ...snaps[1]!, fontId: "other-font", glyphVersion: "v9" });
    const withSnap = { ...cfg, glyphSnapshots: snaps };
    const bin = packBinary(withSnap);
    expect(bin).not.toBeNull();
    expect(unpackBinary(bin!)).toEqual(expectedAfterWire(withSnap));
  });

  it("falls back to the gzip JSON form for what it cannot represent exactly", async () => {
    const base = createDefaultShowConfig();
    for (const cfg of [
      { ...base, seed: 1.5 },
      { ...base, textColor: "#FF8800" },
      { ...base, lighting: { ...base.lighting, glow: 0.12345 } },
      { ...base, extra: 1 } as unknown as ShowConfig,
    ]) {
      expect(packBinary(cfg)).toBeNull();
      expect(packBinary(cfg, V4)).toBeNull();
      const enc = await encodeShowConfig(cfg);
      expect(enc.startsWith("gz.")).toBe(true);
      expect(await decodeShowConfig(enc)).toEqual(cfg);
    }
  });

  it("preserves the lit mask of snapshots in gzip and raw fallback links", async () => {
    const base = createTextShowConfig(createDefaultShowConfig(), "A");
    const snap = collectSnapshots(base, gray)[0]!;
    const values = [0, 0.049, 0.0491, 0.05, 0.05001, 0.051, 0.5, 1];
    const data = Array.from({ length: snap.width * snap.height }, (_, i) => values[i % values.length]!);
    const snapshot = { ...snap, data };
    const cfg = { ...base, seed: 1.5, glyphSnapshots: [snapshot] };
    expect(packBinary(cfg)).toBeNull();
    expect(packBinary(cfg, V4)).toBeNull();
    const check = async (encoded: string, prefix: string) => {
      expect(encoded.startsWith(prefix)).toBe(true);
      const decoded = await decodeShowConfig(encoded);
      expect(decoded.seed).toBe(1.5);
      expect(decoded.glyphSnapshots![0]!.data.map(v => v > 0.05)).toEqual(data.map(v => v > 0.05));
    };
    await check(await encodeShowConfig(cfg), "gz.");
    try {
      vi.stubGlobal("CompressionStream", undefined);
      await check(await encodeShowConfig(cfg), "raw.");
    } finally {
      vi.unstubAllGlobals();
    }
    // Historical byte 13 must still decode to 0.051 in both old wire forms.
    const { data: _omit, ...metadata } = snapshot;
    const oldBytes = Uint8Array.from(data, v => Math.round(v * 255));
    const json = new TextEncoder().encode(JSON.stringify({ ...cfg, glyphSnapshots: [{ ...metadata, data64: b64url(oldBytes) }] }));
    for (const old of ["raw." + b64url(json), "gz." + b64url(await compress(json, "gzip"))]) {
      expect((await decodeShowConfig(old)).glyphSnapshots![0]!.data).toEqual(Array.from(oldBytes, b => Math.round(b / 255 * 1000) / 1000));
    }
  });

  it("rejects truncated or tampered byte streams", async () => {
    const bin = packBinary({ ...customized(), glyphSnapshots: collectSnapshots(customized(), embedded) })!;
    const enc = (b: Uint8Array) => "b." + b64url(b);
    await expect(decodeShowConfig(enc(bin.subarray(0, 12)))).rejects.toThrow();
    await expect(decodeShowConfig(enc(bin.subarray(0, bin.length - 1)))).rejects.toThrow("glyph");
    const extra = new Uint8Array(bin.length + 1); extra.set(bin);
    await expect(decodeShowConfig(enc(extra))).rejects.toThrow("glyph");
    await expect(decodeShowConfig(enc(new Uint8Array([255, 255, 255, 255, 255, 255, 1, 0])))).rejects.toThrow();
    await expect(decodeShowConfig(enc(new Uint8Array([8, 0, 99])))).rejects.toThrow(); // theme index out of range
  });
});

describe("share link v2 JSON-diff format", () => {
  it("round-trips configs that diverge from the base, including removed optional keys", async () => {
    const base = createDefaultShowConfig();
    // (the numeric format represents this too; the decoder must accept both)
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
    // was 1715 characters before the compact formats
    const links = await buildShareLinks(createDefaultShowConfig(), ORIGIN, "/", gray);
    expect(links.snapshotIncluded).toBe(true);
    expect(links.playUrl).toMatch(/^https:\/\/skyletter\.orangely\.xyz\/#p=[bdnm]\./);
    expect(links.playUrl.length).toBeLessThan(700);
    const route = parseShareRoute(new URL(links.playUrl).hash);
    expect(route.play).toBe(true);
    expect((await decodeShowConfig(route.encoded!)).glyphSnapshots).toHaveLength(5);
  });

  it("old #c=...&play=1 play links still route to the play view", () => {
    expect(parseShareRoute("#c=gz.abc&play=1")).toEqual({ encoded: "gz.abc", play: true, legacy: false });
  });
});

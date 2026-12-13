// Share-link v4 ("n." / "m.", #l= letter route). Links made before v4 must
// open exactly as before: the fixture holds real links from the old encoder.
// The decoder ships first, so a rollback can still read v4 links.
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { createDefaultShowConfig, createTextShowConfig, type ShowConfig } from "../../src/engine/config/showConfig";
import { createLetter, letterConfig, type Letter } from "../../src/letter/document";
import { decodeShowConfig } from "../../src/sharing/codec/codec";
import { packBinary, unpackBinary, V4 } from "../../src/sharing/codec/binary";
import { decodeSharedShow } from "../../src/sharing/letter";
import { parseShareRoute } from "../../src/sharing/share";

const fixture = JSON.parse(readFileSync(new URL("../fixtures/share-links-pre-v4.json", import.meta.url), "utf8")) as
  { links: { name: string; hash: string; config: ShowConfig }[] };
const b64url = (bytes: Uint8Array) => btoa(Array.from(bytes, (b) => String.fromCharCode(b)).join("")).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const wire = (cfg: ShowConfig): ShowConfig => JSON.parse(JSON.stringify(cfg));
const v4 = (bin: Uint8Array) => "n." + b64url(bin);
async function compress(bytes: Uint8Array): Promise<Uint8Array> {
  return new Uint8Array(await new Response(new Blob([bytes as BlobPart]).stream().pipeThrough(new CompressionStream("deflate-raw"))).arrayBuffer());
}

function fullLetter(): Letter {
  const l = createLetter(["北京今天下雪了。", "突然想起那年冬天。", "我想你了。"], 482913, "love");
  Object.assign(l, {
    sender: "北", recipient: "南", theme: "winter-letter", weather: { kind: "snow", intensity: 0.4 }, textColor: "#ffd7a8",
    aspectRatio: "9:16", lighting: { brightness: 0.9, glow: 0.7, ambient: 0.3 }, cityId: "twin-towers", buildingCount: 22,
    camera: { mode: "push-in" }, overrides: { holdMs: 2200, exitMs: 1500 }, replyWindow: "east", loop: true, lowMotion: true,
    typography: { matrixSize: 32, letterSpacing: 2, lineSpacing: 4 },
  });
  l.paragraphs[0] = { ...l.paragraphs[0]!, durationMs: 3000, enter: "domino", hold: "twinkle", exit: "morph" };
  l.paragraphs[1]!.emphasis = false;
  l.paragraphs[2]!.emphasis = true;
  return l;
}

describe("links made before share-link v4", () => {
  it("open exactly as before (fixture from the old encoder)", async () => {
    expect(fixture.links.length).toBeGreaterThan(10);
    const prefixes = new Set<string>();
    for (const { name, hash, config } of fixture.links) {
      const route = parseShareRoute(hash);
      expect(route.encoded, name).toBeTruthy();
      expect(route.play, name).toBe(/[#&](p=|play=1)/.test(hash));
      expect(!!route.letter, name).toBe(hash.includes("letter=1"));
      const encoded = decodeURIComponent(route.encoded!);
      prefixes.add(encoded.slice(0, encoded.indexOf(".")));
      expect(await decodeShowConfig(encoded), name).toEqual(config);
      const shared = await decodeSharedShow(encoded);
      expect(!!shared.letter, name).toBe("skyLetter" in config);
    }
    expect([...prefixes].sort()).toEqual(["b", "d", "gz", "raw", "z"]);
  });
});

describe("share-link v4", () => {
  it("keeps a frozen base and field order: the default letter is n.AAA", async () => {
    const def = letterConfig(createLetter(["我想你了♡"], 20261129));
    expect(def.rendererVersion).toBe("0.5.1");
    expect(packBinary(def, V4)).toEqual(new Uint8Array([0, 0]));
    expect(await decodeShowConfig("n.AAA")).toEqual(wire(def));
    // A permutation of every field; scenes, then title, before the direction.
    expect([...V4.order].sort((a, b) => a - b)).toEqual([...Array(38).keys()]);
    expect(V4.order.slice(0, 3)).toEqual([0, 1, 37]);
    // Golden links: changing the base, the order or a field writer fails here.
    const golden: [Letter, string][] = [
      [createLetter(["今晚月色很美，想你了。"], 20261129), "n.AwAEARdOymZaZwiCcl-If47_DGDzT2BOhjACAAA"],
      [fullLetter(), "n.v__3gLACAAQDEVMXTqxOylkpTguW6k6GMAIPuBcGBAgTeoFxNmDzjXeQo150UaxZKTACIAtiEWDzT2BOhjACEAED5Y2XAQEBAjWYEdwLA1MXwvk6BKiv_wcCBZADAwMWhAesArwFIAEBAgQB"],
    ];
    for (const [letter, link] of golden) {
      expect(v4(packBinary(letterConfig(letter), V4)!)).toBe(link);
      expect(await decodeShowConfig(link)).toEqual(wire(letterConfig(letter)));
    }
  });

  it("round-trips letters with every authored option", async () => {
    const reordered = createLetter(["第一段", "第二段", "第三段"], -5, "birthday");
    reordered.paragraphs = [reordered.paragraphs[2]!, reordered.paragraphs[0]!, reordered.paragraphs[1]!, { id: "x_9-z", text: "Happy birthday!" }];
    reordered.overrides = {};
    const letters: Letter[] = [
      fullLetter(),
      { ...fullLetter(), recipient: "另一个人", overrides: { enterMs: 1 } },
      { ...fullLetter(), recipient: undefined, sender: "Alex 🌙" },
      reordered,
      createLetter(["Hi 🌙", "晚安♡"], 42, "goodnight"),
    ];
    for (const letter of letters) {
      const cfg = letterConfig(letter);
      const bin = packBinary(cfg, V4);
      expect(bin).not.toBeNull();
      expect(unpackBinary(bin!, V4)).toEqual(wire(cfg));
      for (const enc of [v4(bin!), "m." + b64url(await compress(bin!))]) {
        expect(await decodeShowConfig(enc)).toEqual(wire(cfg));
        expect((await decodeSharedShow(enc)).letter).toEqual(JSON.parse(JSON.stringify(letter)));
      }
    }
  });

  it("writes CJK text as UTF-16 and Latin text as UTF-8", () => {
    const len = (texts: string[]) => packBinary(letterConfig(createLetter(texts, 20261129)), V4)!.length;
    // Each extra CJK character costs two bytes, each extra Latin letter one.
    expect(len(["今晚月色很美啊"]) - len(["今晚月色很美"])).toBe(2);
    expect(len(["Good night!!"]) - len(["Good night!"])).toBe(1);
  });

  it("leaves the v3 format as it was: appended fields and forms are v4 only", async () => {
    const show = createTextShowConfig(createDefaultShowConfig(), "晚安");
    for (const cfg of [{ ...show, sender: "小北" }, { ...show, replyWindow: "east" as const }, letterConfig(createLetter(["晚安"], 7))]) {
      expect(packBinary(cfg)).toBeNull();
      expect(unpackBinary(packBinary(cfg, V4)!, V4)).toEqual(wire(cfg));
    }
    // A title that starts the text stays a UTF-8 literal in v3, as before.
    expect(packBinary({ ...show, title: "晚" })!.length).toBe(packBinary({ ...show, title: "X" })!.length + 2);
    // Pre-v4 decoders knew 34 fields: a v3 mask past them is rejected.
    await expect(decodeShowConfig("b." + b64url(new Uint8Array([128, 128, 128, 128, 64, 0, 0])))).rejects.toThrow();
  });

  it("keeps classic scene and title reader semantics for b. and d.", async () => {
    const encodings = async (bytes: number[]) => {
      const bin = new Uint8Array(bytes);
      return ["b." + b64url(bin), "d." + b64url(await compress(bin))];
    };
    // Form 4 is a valid v4 paragraph, but was never a classic scene form.
    for (const enc of await encodings([1, 0, 4, 1, 4, 72, 105, 0])) {
      await expect(decodeShowConfig(enc)).rejects.toThrow();
    }
    // Classic treated every nonzero title mode as a UTF-8 literal. Mode 2
    // must keep that meaning, rather than consuming a v4 prefix length.
    for (const enc of await encodings([2, 0, 2, 2, 72, 105])) {
      expect((await decodeShowConfig(enc)).title).toBe("Hi");
    }
    const prefixTitle = [2, 0, 2, 2];
    for (const enc of await encodings(prefixTitle)) await expect(decodeShowConfig(enc)).rejects.toThrow();
    expect((await decodeShowConfig(v4(new Uint8Array(prefixTitle)))).title).toBe("我想");
  });

  it("decodes the independent recipient release fixtures", async () => {
    const links = JSON.parse(readFileSync(new URL("../fixtures/share-links-v4-recipient.json", import.meta.url), "utf8")) as
      { encoded: string; title: string; text: string }[];
    expect(links.map(({ encoded }) => encoded.slice(0, 2))).toEqual(["n.", "m."]);
    for (const { encoded, title, text } of links) {
      const route = parseShareRoute("#l=" + encoded);
      expect(route).toEqual({ encoded, play: true, letter: true, legacy: false });
      const shared = await decodeSharedShow(encoded);
      expect(shared.letter?.recipient).toBe(title);
      expect(shared.letter?.paragraphs.map((p) => p.text).join("\n")).toBe(text);
    }
  });

  it("rejects truncated or tampered v4 streams", async () => {
    const bin = packBinary(letterConfig(fullLetter()), V4)!;
    const enc = v4;
    for (let n = 1; n < bin.length; n += 7) await expect(decodeShowConfig(enc(bin.subarray(0, n)))).rejects.toThrow();
    // present bit 2 (direction): version 1, director "1", city "1", mood index 9
    await expect(decodeShowConfig(enc(new Uint8Array([4, 0, 1, 1, 1, 9, 0])))).rejects.toThrow();
    // a mask bit past the last field
    await expect(decodeShowConfig(enc(new Uint8Array([128, 128, 128, 128, 128, 8, 0])))).rejects.toThrow();
    // a paragraph cut off after its UTF-16 text
    await expect(decodeShowConfig(enc(new Uint8Array([1, 0, 4, 1, 3, 0x4e, 0])))).rejects.toThrow();
  });
});

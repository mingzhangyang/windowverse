// Share-link v4 ("n." / "m.", #l= letter route).
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { createDefaultShowConfig, createTextShowConfig, type ShowConfig } from "../../src/engine/config/showConfig";
import { EmbeddedGlyphSource } from "../../src/engine/glyph/glyph";
import { createLetter as createNewLetter, letterConfig, type Letter } from "../../src/letter/document";
import { replyLetter } from "../../src/app/letterReply";
import { chooseTheme, compose } from "../../src/app/composition";
import { starterShowConfig } from "../../src/app/editorState";
import { decodeShowConfig, encodeShowConfig } from "../../src/sharing/codec/codec";
import { expectedAfterWire, packBinary, unpackBinary, V4 } from "../../src/sharing/codec/binary";
import { buildLetterLinks, decodeSharedShow } from "../../src/sharing/letter";
import { collectSnapshots, parseShareRoute } from "../../src/sharing/share";

const ORIGIN = "https://skyletter.orangely.xyz";
const embedded = new EmbeddedGlyphSource();
/** The share sheet in a browser: the bundled font draws everything but astral emoji. */
const browser = (g: string) => g.codePointAt(0)! > 0xffff ? undefined
  : { snapshot: { char: g, size: 24, fontId: "x", glyphVersion: "x", width: 24, height: 24, data: [] }, portable: true };
const b64url = (bytes: Uint8Array) => btoa(Array.from(bytes, (b) => String.fromCharCode(b)).join("")).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const wire = (cfg: ShowConfig): ShowConfig => JSON.parse(JSON.stringify(cfg));
/** What the composer starts from: 鎏金水岸, or the theme's own city. */
function newLetter(text: string, theme: Letter["theme"] = "midnight-gold"): Letter {
  const draft = compose(undefined, true);
  draft.letter.paragraphs[0]!.text = text;
  chooseTheme(draft, theme, true);
  return draft.letter;
}
// Letters of the first director, in the skyline.
const createLetter = (...args: Parameters<typeof createNewLetter>): Letter => ({ ...createNewLetter(...args), directorVersion: "1" });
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

const golden = (): [Letter, string][] => [
  [newLetter("今晚月色很美，想你了。"), "n.AwAEARdOymZaZwiCcl-If47_DGDzT2BOhjACAAA"],
  [createLetter(["今晚月色很美，想你了。"], 20261129), "n.hwGABgQBF07KZlpnCIJyX4h_jv8MYPNPYE6GMAIAAAEBAQEAAQ"],
  [fullLetter(), "n.v_nfg8AJgAYEAxFTF06sTspZKU4LlupOhjACD7gXBgQIE3qBcTZg8413kKNedFGsWSkwAiALYhFg809gToYwAhABA-WNlwEBAQI1mBHcCwNTF8L5OgQDAgWQA6iv_wcDFoQHrAK8BSABAQIEAQ"],
];

describe("share-link v4", () => {
  it("keeps a frozen base and field order: the default letter is n.AAA", async () => {
    const def = letterConfig(newLetter("我想你了♡"));
    expect(def.rendererVersion).toBe("0.5.1");
    expect(packBinary(def, V4)).toEqual(new Uint8Array([0, 0]));
    expect(await decodeShowConfig("n.AAA")).toEqual(wire(def));
    // A permutation of every field; scenes, then title, before the direction.
    expect([...V4.order].sort((a, b) => a - b)).toEqual([...Array(41).keys()]);
    expect(V4.order.slice(0, 3)).toEqual([0, 1, 37]);
    // The second mask byte: what choosing a city, a frame or the weather sets.
    expect(V4.order.slice(7, 14)).toEqual([30, 38, 39, 12, 13, 14, 11]);
    // Golden links: changing the base, the order or a field writer fails here.
    for (const [letter, link] of golden()) {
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
      { ...fullLetter(), keepsake: "老地方见 🌙" },
      { ...newLetter("晚安"), keepsake: "7.11" },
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

  it.each(["2", "3"] as const)("carries director \"%s\" as an index", async version => {
    expect(createNewLetter(["我想你了♡"], 20261129).directorVersion).toBe("3");
    for (const texts of [["我想你了♡"], ["北京今天下雪了。", "突然想起那年冬天。", "我想你了。"]]) {
      const fresh = { ...createNewLetter(texts, 20261129), directorVersion: version };
      const bin = packBinary(letterConfig(fresh), V4)!;
      // The base has the current director, so only an earlier one costs bytes.
      const first = packBinary(letterConfig(createLetter(texts, 20261129)), V4)!;
      expect(bin.length).toBe(version === "3" ? first.length - 5 : first.length);
      expect((await decodeSharedShow(v4(bin))).letter).toEqual(JSON.parse(JSON.stringify(fresh)));
    }
  });

  it("writes CJK text as UTF-16 and Latin text as UTF-8", () => {
    const len = (texts: string[]) => packBinary(letterConfig(createLetter(texts, 20261129)), V4)!.length;
    // Each extra CJK character costs two bytes, each extra Latin letter one.
    expect(len(["今晚月色很美啊"]) - len(["今晚月色很美"])).toBe(2);
    expect(len(["Good night!!"]) - len(["Good night!"])).toBe(1);
  });

  it("costs a letter without hidden words nothing, and one with them their text", () => {
    const plain = newLetter("今晚月色很美，想你了。"), size = (l: Letter) => packBinary(letterConfig(l), V4)!.length;
    expect(size({ ...plain, keepsake: undefined })).toBe(size(plain));
    // Six mask bytes for the last field, one length byte, two bytes a character.
    expect(size({ ...plain, keepsake: "老地方见" }) - size(plain)).toBeLessThanOrEqual(6 + 1 + 8);
  });

  it("leaves the v3 format as it was: appended fields and forms are v4 only", async () => {
    const show = createTextShowConfig(createDefaultShowConfig(), "晚安");
    for (const cfg of [{ ...show, sender: "小北" }, { ...show, replyWindow: "east" as const }, { ...show, keepsake: "晚安" }, letterConfig(createLetter(["晚安"], 7))]) {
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
      expect(route).toEqual({ encoded, play: true, letter: true });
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
    await expect(decodeShowConfig(enc(new Uint8Array([128, 128, 128, 128, 128, 32, 0])))).rejects.toThrow();
    // a paragraph cut off after its UTF-16 text
    await expect(decodeShowConfig(enc(new Uint8Array([1, 0, 4, 1, 3, 0x4e, 0])))).rejects.toThrow();
  });
});

describe("share-link v4 encoder", () => {
  it("writes the golden v4 links", async () => {
    expect(await encodeShowConfig(letterConfig(newLetter("我想你了♡")))).toBe("n.AAA");
    for (const [letter, link] of golden()) expect(await encodeShowConfig(letterConfig(letter))).toBe(link);
  });

  it("keeps a first letter's link short in every city", async () => {
    // Text, title and nothing else: the base is the letter a new author starts.
    expect(await encodeShowConfig(letterConfig(newLetter("我想你了")))).toBe("n.AwAEAQliEWDzT2BOhgAA");
    for (const [theme, link] of [
      ["neon-future", "n.owEABAEJYhFg809gToYAAAIG"], ["moonlit-city", "n.owEABAEJYhFg809gToYAAAMH"],
      ["winter-letter", "n.owEABAEJYhFg809gToYAAAQI"], ["harbor-lights", "n.owEABAEJYhFg809gToYAAAUJ"],
      ["minimal-noir", "n.owEABAEJYhFg809gToYAAAYK"],
      // The paintings have no city of their own.
      ["painted-night", "n.owGABgQBCWIRYPNPYE6GAAAHAQ"], ["starry-night", "n.owGABgQBCWIRYPNPYE6GAAAIAQ"],
    ] as const) {
      const letter = newLetter("我想你了", theme);
      expect(await encodeShowConfig(letterConfig(letter)), theme).toBe(link);
      expect((await decodeSharedShow(link)).letter, theme).toEqual(wire(letter as never));
    }
  });

  it("carries every config the app writes, never falling back to JSON", async () => {
    const d = createDefaultShowConfig();
    const withSnaps = (cfg: ShowConfig) => ({ ...cfg, glyphSnapshots: collectSnapshots(cfg, embedded) });
    const configs: ShowConfig[] = [
      d, starterShowConfig("zh"), starterShowConfig("en"),
      { ...createTextShowConfig(d, "晚安 Hi 🌙"), sender: "小北", replyWindow: "east", finale: "city" },
      letterConfig({ ...replyLetter(letterConfig(fullLetter())), paragraphs: [{ id: "p1", text: "回信" }] }),
      withSnaps(letterConfig(createLetter(["Hi 🌙", "晚安♡"], 42, "goodnight"))),
      withSnaps(createTextShowConfig(d, "生日快乐")),
    ];
    for (const cfg of configs) {
      const enc = await encodeShowConfig(cfg);
      expect(enc).toMatch(/^[bdnm]\./);
      expect(await decodeShowConfig(enc)).toEqual(expectedAfterWire(cfg));
    }
  });

  it("makes letter links several times shorter", async () => {
    const cases: [Letter, number][] = [
      [newLetter("今晚月色很美，想你了。"), 75], // was 351
      [(() => { const l = newLetter(""); l.paragraphs = createLetter(["北京今天下雪了。", "突然想起那年冬天。", "我想你了。"], 1).paragraphs; l.paragraphs[2]!.emphasis = true; return l; })(), 115], // was 416
      [fullLetter(), 190], // was ~700
    ];
    for (const [letter, max] of cases) {
      const links = await buildLetterLinks(letter, ORIGIN, "/", embedded, browser);
      expect(links.letterUrl.length).toBeLessThanOrEqual(max);
      expect(links.letterUrl).toMatch(/^https:\/\/skyletter\.orangely\.xyz\/#l=[nm]\./);
      expect(links.playUrl).toBe(links.letterUrl.replace("#l=", "#p="));
      expect(links.editorUrl).toBe(links.letterUrl.replace("#l=", "#c="));
    }
  });
});

import { expect, it } from "vitest";
import { mulberry32 } from "../../src/engine/city/city";
import { EmbeddedGlyphSource } from "../../src/engine/glyph/glyph";
import { createLetter, letterConfig, UnsupportedLetterVersion } from "../../src/letter/document";
import { buildLetterLinks, decodeSharedShow } from "../../src/sharing/letter";
import { encodeShowConfig, decodeShowConfig } from "../../src/sharing/codec/codec";
import { parseShareRoute, SHARE_URL_LIMIT } from "../../src/sharing/share";
import { encodeQr } from "../../src/sharing/qr/qr";
import { replyLetter } from "../../src/app/letterReply";

const origin = "https://skyletter.orangely.xyz";
const source = new EmbeddedGlyphSource();
const payload = (url: string) => parseShareRoute(new URL(url).hash).encoded!;

it("preserves mixed text and needed glyphs in a backward-readable, QR-sized letter", async () => {
  const letter = createLetter(["Hi 🌙", "晚安♡"], 42, "goodnight");
  letter.sender = "小北";
  letter.recipient = "小南";
  letter.paragraphs[1]!.emphasis = true;
  const links = await buildLetterLinks(letter, origin, "/", source);
  expect(links.letterUrl.length).toBeLessThan(800);
  expect(links.snapshotIncluded).toBe(true);
  expect(encodeQr(links.letterUrl)).toBeTruthy();
  const wire = await decodeShowConfig(payload(links.letterUrl));
  expect(wire.scenes).toEqual(letter.paragraphs);
  expect(wire.playback.mode).toBe("scroll");
  expect(wire).not.toHaveProperty("tracks");
  expect(wire).not.toHaveProperty("shots");
  const shared = await decodeSharedShow(payload(links.editorUrl));
  expect(shared.config).toEqual(links.config);
  expect(shared.letter).toMatchObject(letter);
  expect(shared.performance?.tracks.typography.map(t => t.text).join("")).toBe("Hi 🌙晚安♡");
  expect(shared.config.glyphSnapshots?.some(s => s.char === "🌙")).toBe(true);
  const reply = JSON.stringify(replyLetter(shared.config));
  for (const value of ["小北", "小南", "晚安", "🌙", "skyLetter", "glyphSnapshots"]) expect(reply).not.toContain(value);
});

it("drops oversized snapshots with notice, and a too-long QR still has a readable link", async () => {
  const random = mulberry32(9);
  const letter = createLetter(Array.from({ length: 32 }, (_, i) => String.fromCodePoint(0x4e00 + i)), 13);
  const noisy = { rasterize: (_: string, size: number) => Array.from({ length: size }, () => Array.from({ length: size }, random)) };
  const links = await buildLetterLinks(letter, origin, "/", noisy);
  expect(links.snapshotOmitted).toBe(true);
  expect(links.config.glyphSnapshots).toBeUndefined();
  expect(links.letterUrl.length).toBeLessThan(SHARE_URL_LIMIT);
  for (const p of letter.paragraphs) {
    p.id = Array.from({ length: 64 }, () => "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-_"[Math.floor(random() * 64)]).join("");
  }
  const long = await buildLetterLinks(letter, origin, "/", source);
  expect(long.letterUrl.length).toBeGreaterThan(SHARE_URL_LIMIT);
  expect(() => encodeQr(long.letterUrl)).toThrow(/too long/);
  expect((await decodeSharedShow(payload(long.letterUrl))).letter).toEqual(letter);
});

it("distinguishes a newer document from damaged links and legacy configs", async () => {
  const wire = letterConfig(createLetter(["晚安"], 7));
  const encoded = await encodeShowConfig({ ...wire, skyLetter: { ...wire.skyLetter, version: 2 } } as unknown as typeof wire);
  await expect(decodeSharedShow(encoded)).rejects.toThrow(UnsupportedLetterVersion);
  await expect(decodeSharedShow("b.A")).rejects.toThrow();
  await expect(decodeSharedShow("b.AAA")).resolves.toMatchObject({ letter: null, performance: null });
});

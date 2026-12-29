import { describe, expect, it } from "vitest";
import { DRAFT_KEY, restoreEditorDraft } from "../../src/app/editorState";
import { createLetter, letterConfig, readLetter, reorderParagraphs, UnsupportedLetterVersion } from "../../src/letter/document";
import { decodeShowConfig, encodeShowConfig } from "../../src/sharing/codec/codec";
import { parseShareRoute } from "../../src/sharing/share";
import history from "../fixtures/u22.json";

describe("U23a author document", () => {
  it("keeps identity, timing and emphasis on the paragraph, including identical text", async () => {
    const letter = createLetter(["Hi 🌙", "Hi 🌙"], 7);
    Object.assign(letter.paragraphs[0]!, { emphasis: true, durationMs: 3200, enter: "city-relay" });
    letter.sender = "北";
    letter.recipient = "南";
    letter.overrides = { exitMs: 1400 };
    const moved = reorderParagraphs(letter, ["p2", "p1"]);
    expect(moved.paragraphs[1]).toBe(letter.paragraphs[0]);
    expect(() => reorderParagraphs(letter, ["p1", "p1"])).toThrow();
    const encoded = await encodeShowConfig(letterConfig(moved));
    expect(readLetter(await decodeShowConfig(encoded))).toEqual(moved);
  });

  it("rejects duplicates, bad versions and malformed overrides before directing", () => {
    const cfg = letterConfig(createLetter(["春", "夏"], 2));
    for (const key of ["version", "cityVersion", "directorVersion"]) {
      expect(() => readLetter({ ...cfg, skyLetter: { ...cfg.skyLetter, [key]: 9 } } as typeof cfg)).toThrow(UnsupportedLetterVersion);
    }
    for (const directorVersion of ["1", "2", "3"]) {
      expect(readLetter({ ...cfg, skyLetter: { ...cfg.skyLetter, directorVersion } } as typeof cfg)?.directorVersion).toBe(directorVersion);
    }
    expect(() => readLetter({ ...cfg, skyLetter: { ...cfg.skyLetter, directorVersion: "4" } } as unknown as typeof cfg)).toThrow(UnsupportedLetterVersion);
    expect(() => readLetter({ ...cfg, scenes: [cfg.scenes[0]!, cfg.scenes[0]!] })).toThrow();
    expect(() => letterConfig({ ...createLetter(["春"], 1), overrides: { holdMs: 0 } })).toThrow();
    for (const keepsake of ["x".repeat(25), "two\nlines", 711]) {
      expect(() => letterConfig({ ...createLetter(["春"], 1), keepsake: keepsake as string }), String(keepsake)).toThrow();
    }
    expect(letterConfig({ ...createLetter(["春"], 1), keepsake: "x".repeat(24) }).keepsake).toHaveLength(24);
  });

  it("reads the original routes without inventing a mood", async () => {
    for (const [i, hash] of history.routes.entries()) {
      const route = parseShareRoute(hash);
      expect(route.play).toBe(i === 0);
      const cfg = await decodeShowConfig(route.encoded!);
      expect(readLetter(cfg)).toBeNull();
      expect(cfg.scenes.map(s => s.text).join("")).toBe("我想你了♡");
    }
    for (const hash of history.broken) await expect(decodeShowConfig(parseShareRoute(hash).encoded!)).rejects.toThrow();
  });

  it.each([history.damagedDraft, history.futureDraft, '{"version":1,"state":{}}'])("preserves invalid drafts (%s)", raw => {
    const at = (key: string) => ({ getItem: (k: string) => k === key ? raw : null });
    expect(restoreEditorDraft(at(DRAFT_KEY))).toEqual({ draft: null, canSave: false });
    expect(restoreEditorDraft(at("another key"))).toEqual({ draft: null, canSave: true });
  });
});

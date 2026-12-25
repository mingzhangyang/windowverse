import { describe, expect, it, vi } from "vitest";
import { DRAFT_KEY, LEGACY_DRAFT_KEY, restoreEditorDraft } from "../../src/app/editorState";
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

  it("only retires old drafts after a successful migration", () => {
    const raw = JSON.stringify(history.draft);
    const storage = { getItem: (k: string) => k === LEGACY_DRAFT_KEY ? raw : null,
      setItem: vi.fn(), removeItem: vi.fn() };
    storage.setItem.mockImplementationOnce(() => { throw new Error("quota"); });
    expect(restoreEditorDraft(storage).draft?.text).toBe(history.draft.state.text);
    expect(storage.removeItem).not.toHaveBeenCalled();
    restoreEditorDraft(storage);
    expect(storage.setItem).toHaveBeenCalledWith(DRAFT_KEY, raw);
    expect(storage.removeItem).toHaveBeenCalledWith(LEGACY_DRAFT_KEY);
  });

  it.each([history.damagedDraft, history.futureDraft, '{"version":1,"state":{}}'])("preserves invalid drafts (%s)", raw => {
    for (const key of [LEGACY_DRAFT_KEY, DRAFT_KEY]) {
      const storage = { getItem: (k: string) => k === key ? raw : null, setItem: vi.fn(), removeItem: vi.fn() };
      expect(restoreEditorDraft(storage)).toEqual({ draft: null, protectedDraft: true, canSave: key !== DRAFT_KEY });
      expect(storage.setItem).not.toHaveBeenCalled();
      expect(storage.removeItem).not.toHaveBeenCalled();
    }
  });
});

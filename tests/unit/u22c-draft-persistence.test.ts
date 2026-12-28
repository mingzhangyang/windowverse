import { expect, it, vi } from "vitest";
import { createDefaultShowConfig } from "../../src/engine/config/showConfig";
import { sanitizeState, stateFromConfig, configFromState, serializeDraft, parseDraft } from "../../src/app/editorState";
import { restoreLetterDraft, saveLetterDraft, type LetterDraft } from "../../src/app/letterDraft";

it("preserves supported matrix detail and the isolated base on invalid input", () => {
  const base = createDefaultShowConfig();
  base.typography.matrixSize = 32;
  const defaults = stateFromConfig(base);
  for (const matrixSize of [16, 24, 32]) {
    const state = sanitizeState({ ...defaults, matrixSize }, defaults)!;
    expect(state.matrixSize).toBe(matrixSize);
    expect(parseDraft(serializeDraft(state))?.matrixSize).toBe(matrixSize);
    const result = configFromState(state, base);
    expect(result.ok && result.config.typography.matrixSize).toBe(matrixSize);
  }
  for (const matrixSize of [undefined, null, "16", NaN, Infinity, 17]) {
    expect(sanitizeState({ matrixSize }, defaults)?.matrixSize).toBe(32);
  }
  expect(sanitizeState({ text: "" }, defaults)?.text).toBe("");
  expect(defaults.matrixSize).toBe(32);
});

it("restores the newest valid revision across storage failure and recovery", () => {
  const base = createDefaultShowConfig();
  const defaults = stateFromConfig(base);
  const hash = "#copy=" + "a".repeat(32);
  const draft: LetterDraft = { hash, kind: "copy", base };
  const restored = (entry: LetterDraft) => restoreLetterDraft(entry, raw => sanitizeState(raw, defaults))?.text;
  let stored: string | null = null;
  let blocked = false;
  vi.stubGlobal("location", { hash });
  vi.stubGlobal("history", { replaceState() {} });
  vi.stubGlobal("window", {});
  vi.stubGlobal("sessionStorage", {
    getItem: () => stored,
    setItem: (_key: string, value: string) => {
      if (blocked) throw new Error("quota");
      stored = value;
    },
  });
  const clock = vi.spyOn(Date, "now").mockReturnValue(100);
  try {
    expect(restored({ ...draft })).toBeUndefined();
    saveLetterDraft(draft, { ...defaults, text: "stored first" });
    blocked = true;
    saveLetterDraft(draft, { ...defaults, text: "history newer" });
    const oldBackup = draft.fallback;
    expect(restored({ ...draft })).toBe("history newer");
    const reopened = { hash, kind: "copy" as const, base, fallback: oldBackup };
    expect(restored(reopened)).toBe("history newer");
    blocked = false;
    saveLetterDraft(reopened, { ...defaults, text: "stored newest" });
    // No forward entry remains to clear the source backup.
    const stale = { hash, kind: "copy" as const, base, fallback: oldBackup };
    expect(restored(stale)).toBe("stored newest");
    // A subsequent failed write, even deliberately blank, is newer again.
    blocked = true;
    saveLetterDraft(stale, { ...defaults, text: "" });
    expect(restored({ ...stale })).toBe("");
    stored = JSON.stringify({ revision: 999, state: null });
    expect(restored({ ...stale })).toBe("");
    // A reader that rejects one copy still gets the other.
    stored = JSON.stringify({ revision: 999, state: "other version" });
    const strict = (raw: unknown) => { if (typeof raw === "string") throw Error("unreadable"); return raw as { text: string }; };
    expect(restoreLetterDraft({ ...stale }, strict)?.text).toBe("");
  } finally {
    clock.mockRestore();
    vi.unstubAllGlobals();
  }
});

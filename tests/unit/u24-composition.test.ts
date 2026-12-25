import { describe, expect, it } from "vitest";
import { addParagraph, compose, directedConfig, moveParagraph, restoreComposition } from "../../src/app/composition";
import { createLetter, letterConfig } from "../../src/letter/document";
import { LIMITS } from "../../src/engine/config/showConfig";

describe("U24 authoring", () => {
  it("moves an entire paragraph and allocates a free ID after removal", () => {
    const draft = compose(createLetter(["同一句","同一句","同一句"], 24));
    draft.letter.paragraphs.splice(1, 1);
    Object.assign(draft.letter.paragraphs[1]!, { emphasis:true, durationMs:1800, enter:"sunrise" });
    draft.active = 1;
    moveParagraph(draft,-1);
    addParagraph(draft);
    expect(draft.letter.paragraphs.map(p => p.id)).toEqual(["p3","p2","p1"]);
    expect(draft.letter.paragraphs[0]).toMatchObject({ emphasis:true, durationMs:1800, enter:"sunrise" });
    expect(draft.active).toBe(1);
  });

  it("keeps unfinished drafts editable without allowing a stale share", () => {
    const draft = compose(createLetter(["第一段"], 24));
    addParagraph(draft);
    for (const text of ["", "  ", "字".repeat(LIMITS.textLength)]) {
      draft.letter.paragraphs[1]!.text = text;
      const restored = restoreComposition(JSON.stringify(draft));
      expect(restored).toEqual(draft);
      expect(directedConfig(restored.letter)).toBeNull();
    }
    draft.letter.paragraphs[1]!.text = "👩‍👧";
    expect(directedConfig(draft.letter)?.scenes[1]?.text).toBe("👩‍👧");
  });

  it("restores over-budget drafts without allowing playback or sharing", () => {
    const draft = compose(createLetter(Array.from({ length: LIMITS.scenes }, () => "A"), 24));
    draft.letter.cityId = "skyline";
    draft.letter.buildingCount = LIMITS.buildingCount;
    draft.expanded = true;
    draft.active = LIMITS.scenes - 1;
    expect(() => letterConfig(draft.letter)).toThrow(/timeline/);
    const restored = restoreComposition(JSON.stringify(draft));
    expect(restored).toEqual(draft);
    expect(directedConfig(restored.letter)).toBeNull();
    restored.letter.paragraphs.splice(1);
    restored.letter.buildingCount = 18;
    restored.active = 0;
    expect(directedConfig(restored.letter)).not.toBeNull();
    restored.letter.buildingCount = LIMITS.buildingCount + 1;
    expect(() => restoreComposition(JSON.stringify(restored))).toThrow();
  });

  it("plays a restored draft with the current director: a draft has not been sent", () => {
    for (const directorVersion of ["1", "2"] as const) {
      const draft = compose({ ...createLetter(["圣诞快乐！"], 24), directorVersion });
      expect(restoreComposition(JSON.stringify(draft)).letter.directorVersion).toBe("3");
    }
  });

  it("rejects unknown versions, invalid positions and duplicate IDs", () => {
    const draft = compose(createLetter(["早","晚"], 24));
    expect(() => restoreComposition(JSON.stringify({...draft,active:2}))).toThrow();
    expect(() => restoreComposition(JSON.stringify({...draft,letter:{...draft.letter,version:2}}))).toThrow();
    draft.letter.paragraphs[1]!.id = "p1";
    expect(() => restoreComposition(JSON.stringify(draft))).toThrow();
  });
});

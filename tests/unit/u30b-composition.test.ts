import { describe, expect, it } from "vitest";
import { chooseLayout, chooseTheme, compose, directedConfig, followsBlueprint, restoreComposition } from "../../src/app/composition";
import { BLUEPRINT_THEMES, GOLD_LAYOUT, WATERFRONT_LAYOUT, WINTER_LAYOUT } from "../../src/engine/city/city";
import { worldEligible } from "../../src/engine/renderer/world/support";
import { createLetter, letterConfig, readLetter } from "../../src/letter/document";
import { decodeShowConfig, encodeShowConfig } from "../../src/sharing/codec/codec";
import { replyBase } from "../../src/app/letterReply";

describe("U30b · theme-linked cities", () => {
  it("starts new letters on the same settings as manual Golden Quay", () => {
    const manual = compose();
    expect(manual.letter.cityId).toBe("skyline");
    chooseLayout(manual, WATERFRONT_LAYOUT);
    const candidate = compose(undefined, true);
    expect(candidate).toEqual(manual);
    expect(candidate.letter).toMatchObject({
      theme: "midnight-gold", cityId: WATERFRONT_LAYOUT, textFit: "1", camera: { mode: "auto", track: "2" },
    });
    chooseTheme(manual, "winter-letter", false);
    expect(manual.letter.cityId).toBe("skyline");
    expect(manual.letter.textFit).toBeUndefined();
    expect(manual.letter.camera.track).toBeUndefined();
  });

  it("keeps all six directed cities eligible, through either painting and draft recovery", () => {
    let draft = compose(undefined, true);
    draft.letter.paragraphs[0]!.text = "我想你了";
    for (const [layout, theme] of Object.entries(BLUEPRINT_THEMES)) {
      if (layout === GOLD_LAYOUT) continue; // its theme now chooses the waterfront
      for (const painting of ["painted-night", "starry-night"] as const) {
        chooseTheme(draft, painting, true);
        expect(draft.letter.cityId).toBe("skyline");
        expect(draft.letter.textFit).toBeUndefined();
        expect(draft.letter.camera.track).toBeUndefined();
        expect(directedConfig(draft.letter)?.theme).toBe(painting);
        draft = restoreComposition(JSON.stringify(draft));
        chooseTheme(draft, theme, true);
        expect(draft.letter.cityId).toBe(layout);
        const config = directedConfig(draft.letter)!;
        expect(worldEligible(config, { presentation: true, fullClock: true })).toBe(true);
      }
    }
  });

  it.each(["auto", "skyline", "single-tower", "twin-towers", "continuous-group"])(
    "keeps a manual %s across themes and reload until another blueprint is chosen", layout => {
      let draft = compose(undefined, true);
      draft.letter.camera.mode = "pan";
      draft.letter.buildingCount = 13;
      chooseTheme(draft, "starry-night", true);
      chooseLayout(draft, layout);
      draft = restoreComposition(JSON.stringify(draft));
      chooseTheme(draft, "midnight-gold", true);
      expect(followsBlueprint(draft)).toBe(false);
      expect(draft.letter.cityId).toBe(layout);
      chooseLayout(draft, GOLD_LAYOUT);
      chooseTheme(draft, "winter-letter", true);
      expect(draft.letter).toMatchObject({ cityId: WINTER_LAYOUT, buildingCount: 13, camera: { mode: "pan", track: "2" } });
    },
  );

  it("carries the waterfront through a link and into a reply, and leaves the first Golden Quay alone", async () => {
    const sent = compose(undefined, true).letter;
    sent.paragraphs[0]!.text = "我想你了";
    const first = createLetter(["旧信"], 17);
    Object.assign(first, { cityId: GOLD_LAYOUT, textFit: "1" });
    first.camera.track = "2";
    for (const letter of [sent, first]) {
      const config = await decodeShowConfig(await encodeShowConfig(letterConfig(letter)));
      expect(readLetter(config)?.cityId).toBe(letter.cityId);
      expect(replyBase(config).city).toMatchObject({ layout: letter.cityId, textFit: "1" });
      // Reopening a draft or an edit link does not move it to the new look.
      expect(restoreComposition(JSON.stringify(compose(letter, true))).letter.cityId).toBe(letter.cityId);
    }
  });

  it("does not upgrade a legacy letter, its track, or a saved classic draft", () => {
    const source = createLetter(["旧信"], 17);
    source.directorVersion = "1";
    source.cityId = GOLD_LAYOUT;
    source.camera.track = "1";
    const original = structuredClone(source);
    const draft = compose(source, true);
    chooseTheme(draft, "midnight-gold", true);
    expect(draft.letter).toEqual(original);
    const saved = restoreComposition(JSON.stringify(compose()));
    chooseTheme(saved, "winter-letter", true);
    expect(saved.letter.cityId).toBe("skyline");
  });
});

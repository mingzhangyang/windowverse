import { describe, expect, it } from "vitest";
import { createDefaultShowConfig, validateShowConfig } from "../../src/engine/config/showConfig";
import { buildSchedule } from "../../src/engine/animation/schedule";
import { OPENING_MS, presentationDuration } from "../../src/engine/animation/presentation";
import { letterChapter, revealCues } from "../../src/app/letterReveal";
import { configFromState, parseDraft, serializeDraft, starterShowConfig, stateFromConfig } from "../../src/app/editorState";
import { decodeShowConfig, encodeShowConfig } from "../../src/sharing/codec/codec";

describe("U22b", () => {
  const unit = { kind: "unit" as const, sceneIndex: 0, text: "A", enterMs: 600, holdMs: 1400, exitMs: 400 };
  for (const loop of [true, false]) {
    it(`derives the first pass from the authored segments (loop=${loop})`, () => {
      const schedule = buildSchedule([unit, unit], loop);
      const cues = revealCues(schedule);
      const duration = presentationDuration(schedule.totalMs, loop, true);
      const at = (t: number) => letterChapter(t, duration, cues);
      expect(at(0)).toBe("waking");
      expect(at(OPENING_MS)).toBe("lightingUp");
      expect(at(OPENING_MS + 600)).toBe("reading");
      expect(at(OPENING_MS + 2400)).toBe("reading");
      expect(at(OPENING_MS + 3700)).toBe("climax");
      expect(at(OPENING_MS + 4400)).toBe("afterglow");
      expect(at(duration - 0.001)).toBe("afterglow");
      expect(at(duration)).toBe("signed");
    });
  }

  it("uses the midpoint of a scroll for the keepsake", () => {
    const scroll = buildSchedule([{ ...unit, kind: "scroll", enterMs: 0, holdMs: 8000, exitMs: 0 }], false);
    expect(revealCues(scroll)).toEqual({ reading: 1000, peak: 4000, afterglow: 7000 });
  });

  it("stops new letters but preserves explicit loops, signatures, and unsigned drafts", async () => {
    for (const lang of ["zh", "en"] as const) expect(starterShowConfig(lang).playback.loop).toBe(false);
    const old = createDefaultShowConfig();
    expect(old.playback.loop).toBe(true);
    const state = stateFromConfig(old);
    const draft = parseDraft(serializeDraft({ ...state, sender: "  小北 🌙  " }))!;
    const signed = configFromState(draft, old);
    if (!signed.ok) throw new Error(signed.errors.join());
    const decoded = await decodeShowConfig(await encodeShowConfig(signed.config));
    expect(decoded.sender).toBe("小北 🌙");
    expect(decoded.playback.loop).toBe(true);
    expect(configFromState(state, decoded)).toEqual({ ok: true, config: old });
    const { sender, ...legacy } = state;
    expect(parseDraft(JSON.stringify({ version: 1, state: legacy }))).toEqual(state);
    for (const sender of [false, "a".repeat(33), "a\nb"]) {
      expect(validateShowConfig({ ...old, sender }).ok).toBe(false);
    }
  });
});

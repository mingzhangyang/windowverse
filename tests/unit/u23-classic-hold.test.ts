import { expect, it } from "vitest";
import { configFromState, stateFromConfig } from "../../src/app/editorState";
import { CityLightEngineImpl } from "../../src/engine/engine";
import { planSchedule } from "../../src/engine/animation/schedule";
import { createLetter } from "../../src/letter/document";
import { directLetter } from "../../src/letter/director";
import { encodeShowConfig } from "../../src/sharing/codec/codec";
import { decodeSharedShow } from "../../src/sharing/letter";

it("replaces directed page dwells only on an explicit classic hold edit", async () => {
  const letter = { ...createLetter(["春", "夏"], 7, "longing"), directorVersion: "1" as const };
  Object.assign(letter.paragraphs[1]!, { emphasis: true, durationMs: 3700, enter: "domino" });
  const base = directLetter(letter).config;
  const state = stateFromConfig(base);
  const unchanged = configFromState({ ...state, sender: "北" }, base);
  if (!unchanged.ok) throw new Error(unchanged.errors.join("; "));
  expect(unchanged.config.scenes).toEqual(base.scenes);
  expect(planSchedule(base).segments.map(s => s.holdMs)).toEqual([2500, 3700]);

  const edited = configFromState({ ...state, holdMs: 3500 }, base);
  if (!edited.ok) throw new Error(edited.errors.join("; "));
  expect(edited.config.scenes.map(s => s.text)).toEqual(base.scenes.map(s => s.text));
  expect(edited.config.scenes[1]?.enter).toBe("domino");
  expect(edited.config.scenes.every(s => s.durationMs === undefined)).toBe(true);
  expect(base.scenes[1]?.durationMs).toBe(3700);
  const engine = new CityLightEngineImpl(undefined, true);
  await engine.load(edited.config);
  const schedule = engine.schedule;
  if (!schedule) throw new Error("Expected a loaded engine schedule");
  expect(schedule.segments.map(s => s.holdMs)).toEqual([3500, 3500]);
  const shared = await decodeSharedShow(await encodeShowConfig(edited.config));
  expect(shared.letter).toBeNull();
  expect(planSchedule(shared.config)).toEqual(schedule);
});

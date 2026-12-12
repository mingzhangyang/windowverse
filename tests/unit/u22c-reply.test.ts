import { expect, it } from "vitest";
import { createDefaultShowConfig, validateShowConfig } from "../../src/engine/config/showConfig";
import { configFromState, stateFromConfig } from "../../src/app/editorState";
import { replyBase } from "../../src/app/letterReply";
import { decodeShowConfig, encodeShowConfig } from "../../src/sharing/codec/codec";

it("starts with scenery only and alternates the window through the codec", async () => {
  const base = createDefaultShowConfig();
  const source = {
    ...base, title: "秘密标题", sender: "秘密署名", seed: 734,
    scenes: [{ text: "秘密原文", durationMs: 3000 }, { text: "另一段秘密" }],
    playback: { ...base.playback, segmentSeparator: "秘密", speed: 2 },
    city: { ...base.city, private: "秘密" }, extra: "秘密",
    lighting: { brightness: .1, glow: .2, ambient: .3, extra: "秘密" },
    weather: { kind: "auto", intensity: .5, extra: "秘密" },
    textColor: "#112233",
    glyphSnapshots: [{ char: "秘密", size: 8, fontId: "secret", glyphVersion: "1", width: 1, height: 1, data: [1] }],
  };
  const reply = replyBase(source);
  const state = stateFromConfig(reply);
  expect(state).toMatchObject({ text: "", sender: "", seed: 734, loop: false, speed: 1, segmentSeparator: "" });
  expect(reply.title).toBe("");
  expect(reply.glyphSnapshots).toBeUndefined();
  expect(JSON.stringify(reply)).not.toContain("秘密");
  expect(configFromState(state, reply).ok).toBe(false);
  const result = configFromState({ ...state, text: "新信" }, reply);
  if (!result.ok) throw new Error(result.errors.join());
  const decoded = await decodeShowConfig(await encodeShowConfig(result.config));
  expect(decoded).toMatchObject({ title: "新信", scenes: [{ text: "新信" }], replyWindow: "east",
    lighting: { glow: .2 }, weather: { intensity: .5 }, textColor: "#112233" });
  expect(replyBase(decoded).replyWindow).toBeUndefined();
  expect(source.sender).toBe("秘密署名");
  expect(validateShowConfig({ ...base, replyWindow: "other" }).ok).toBe(false);
});

import { expect, it } from "vitest";
import { createDefaultShowConfig, validateShowConfig } from "../../src/engine/config/showConfig";
import { WINTER_LAYOUT } from "../../src/engine/city/city";
import { DIRECTOR_VERSION, letterConfig } from "../../src/letter/document";
import { replyLetter } from "../../src/app/letterReply";
import { decodeShowConfig, encodeShowConfig } from "../../src/sharing/codec/codec";

it("starts with scenery only and alternates the window through the codec", async () => {
  const base = createDefaultShowConfig();
  const source = {
    ...base, title: "秘密标题", sender: "秘密署名", keepsake: "窗里的秘密", seed: 734, theme: "winter-letter" as const, aspectRatio: "9:16",
    scenes: [{ text: "秘密原文", durationMs: 3000 }, { text: "另一段秘密" }],
    playback: { ...base.playback, segmentSeparator: "秘密", speed: 2 },
    city: { layout: WINTER_LAYOUT, buildingCount: 9, private: "秘密" }, extra: "秘密",
    lighting: { brightness: .1, glow: .2, ambient: .3, extra: "秘密" },
    weather: { kind: "auto", intensity: .5, extra: "秘密" },
    textColor: "#112233",
    glyphSnapshots: [{ char: "秘密", size: 8, fontId: "secret", glyphVersion: "1", width: 1, height: 1, data: [1] }],
  };
  const reply = replyLetter(source);
  expect(JSON.stringify(reply)).not.toContain("秘密");
  expect(reply).toMatchObject({
    directorVersion: DIRECTOR_VERSION, paragraphs: [{ id: "p1", text: "" }], loop: false, mood: "longing",
    seed: 734, theme: "winter-letter", cityId: WINTER_LAYOUT, buildingCount: 9, aspectRatio: "9:16",
    lighting: { brightness: .1, glow: .2, ambient: .3 }, weather: { kind: "auto", intensity: .5 }, textColor: "#112233",
    // Drawn as a new letter is, however the received one was.
    textFit: "1", camera: { track: "2" },
  });
  expect(reply).not.toHaveProperty("sender");
  expect(reply).not.toHaveProperty("glyphSnapshots");
  expect(() => letterConfig(reply)).toThrow();
  const written = letterConfig({ ...reply, paragraphs: [{ id: "p1", text: "新信" }] });
  const decoded = await decodeShowConfig(await encodeShowConfig(written));
  expect(decoded).toMatchObject({ title: "新信", scenes: [{ text: "新信" }], replyWindow: "east",
    lighting: { glow: .2 }, weather: { intensity: .5 }, textColor: "#112233" });
  expect(replyLetter(decoded).replyWindow).toBeUndefined();
  // A city its theme does not have falls back to one that fits.
  expect(replyLetter({ ...source, theme: "midnight-gold" }).cityId).toBe("auto");
  expect(source.sender).toBe("秘密署名");
  expect(validateShowConfig({ ...base, replyWindow: "other" }).ok).toBe(false);
});

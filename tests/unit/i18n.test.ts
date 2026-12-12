// Interface language: detection, message table parity, and index.html coverage.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { pickLang, t, getLang } from "../../src/app/i18n";
import { HTML_EN, MESSAGES } from "../../src/app/strings";

const CJK = /[㐀-鿿！-～　-〿]/;

describe("language choice", () => {
  it("prefers a saved choice, then the first browser language", () => {
    expect(pickLang("en", ["zh-CN"])).toBe("en");
    expect(pickLang("zh", ["en-US"])).toBe("zh");
    expect(pickLang(null, ["zh-TW", "en"])).toBe("zh");
    expect(pickLang(null, ["zh"])).toBe("zh");
    expect(pickLang(null, ["en-GB", "zh-CN"])).toBe("en");
    expect(pickLang(null, ["fr-FR"])).toBe("en");
    expect(pickLang("bogus", ["ja"])).toBe("en");
    expect(pickLang(null, [])).toBe("zh");
  });

  it("is Chinese without a DOM, so headless tools and unit tests see the source copy", () => {
    expect(getLang()).toBe("zh");
    expect(t("textTooLong", { max: 500, count: 501 })).toBe("文字太长了，最多 500 个字符（当前 501 个）");
  });
});

describe("copy tables", () => {
  it("every message has both languages, the same placeholders, and English is not Chinese", () => {
    for (const [key, m] of Object.entries(MESSAGES)) {
      const vars = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((x) => x[1]).sort();
      expect(vars(m.en), key).toEqual(vars(m.zh));
      expect(m.en.trim(), key).not.toBe("");
      if (key !== "langToggle" && key !== "langToggleLabel") expect(CJK.test(m.en), key).toBe(false);
    }
  });

  it("every Chinese text and label in index.html has an English translation", () => {
    const html = readFileSync("index.html", "utf8");
    const body = html.slice(html.indexOf("<body"), html.lastIndexOf("<script"));
    const missing: string[] = [];
    // text between tags
    for (const m of body.matchAll(/>([^<>]+)</g)) {
      for (const part of m[1]!.split("\n")) {
        const s = part.trim();
        if (s && CJK.test(s) && !(s in HTML_EN)) missing.push(s);
      }
    }
    for (const m of body.matchAll(/\s(?:aria-label|title|placeholder)="([^"]*)"/g)) {
      if (CJK.test(m[1]!) && !(m[1]!.trim() in HTML_EN)) missing.push(m[1]!);
    }
    expect(missing).toEqual([]);
    for (const [zh, en] of Object.entries(HTML_EN)) expect(CJK.test(en), zh).toBe(false);
  });
});

describe("starter show per language", () => {
  it("new letters stop after one pass and English carries word units (U7)", async () => {
    const { starterShowConfig, starterEditorState } = await import("../../src/app/editorState");
    const { createDefaultShowConfig, validateShowConfig } = await import("../../src/engine/config/showConfig");
    const { segmentSceneUnits } = await import("../../src/engine/animation/schedule");
    const { encodeShowConfig } = await import("../../src/sharing/codec/codec");
    const base = createDefaultShowConfig();
    expect(starterShowConfig("zh")).toEqual({ ...base, playback: { ...base.playback, loop: false } });
    const en = starterShowConfig("en");
    expect(validateShowConfig(en).ok).toBe(true);
    expect(en.title).toBe("Miss you ♡");
    // Scroll is the default mode; the starter keeps word units for when the
    // writer switches to a per-character mode.
    expect(en.playback.mode).toBe("scroll");
    expect(en.playback.latinUnits).toBe("word");
    expect(segmentSceneUnits(en.scenes[0]!.text, "per-char", "", en.playback.latinUnits)).toEqual([
      { text: "Miss", kind: "word" }, { text: "you", kind: "word" }, { text: "♡", kind: "glyph" },
    ]);
    expect(starterEditorState("en").text).toBe("Miss you ♡");
    expect((await encodeShowConfig(en)).length).toBeLessThan(48);
  });
});

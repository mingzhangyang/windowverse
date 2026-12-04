// U10 · Polish: the letter serif subset, theme-adaptive chrome accent and
// optional sound (pure parts; the browser behaviour is in tests/e2e/u10-polish).
import { describe, it, expect, beforeAll } from "vitest";
import { readFileSync } from "node:fs";
import { createCanvas } from "@napi-rs/canvas";
import { setCanvasFactory } from "../../src/engine/renderer/canvasFactory";
import { CityLightEngineImpl } from "../../src/engine/engine";
import { createDefaultShowConfig } from "../../src/engine/config/showConfig";
import { THEMES } from "../../src/engine/themes/themes";
import { LETTER_FONT_DIR, LETTER_FONT_SLICES } from "../../src/app/letterFontData";
import { LETTER_SERIF_STACK, letterFontChars, letterFontFiles, registerLetterFont } from "../../src/app/letterFont";
import { CHROME_ACCENTS, chromeVars } from "../../src/app/chromeTheme";
import { cueFor, litKey, noteFrequency, THEME_TONES, type SoundClock } from "../../src/app/sound";
import { classicShowConfig } from "./classicShow";

beforeAll(() => setCanvasFactory((w, h) => createCanvas(w, h) as never));

const html = readFileSync("index.html", "utf8");

describe("letter serif subset", () => {
  it("matches the installed @fontsource/noto-serif-sc package", () => {
    const pkg = JSON.parse(readFileSync("node_modules/@fontsource/noto-serif-sc/package.json", "utf8")) as { version: string };
    expect(LETTER_FONT_DIR).toBe(`noto-serif-sc-500-${pkg.version}`);
    expect(LETTER_FONT_SLICES.split(";").length).toBeGreaterThan(90);
  });

  it("covers CJK, Latin and punctuation but leaves emoji to the platform", () => {
    expect(letterFontChars("我想你了，Miss you!")).toBe("我想你了，Mis you!");
    expect(letterFontChars("😀🎉🌙")).toBe("");
    expect(letterFontChars("生日😀快乐")).toBe("生日快乐");
    const emoji = "\u2615\u2764\uFE0F\u2600\uFE0F";
    expect(letterFontChars(emoji)).toBe("");
    expect(letterFontFiles(emoji)).toEqual([]);
    expect(letterFontChars("1\uFE0F\u20E3#\u20E3*\uFE0F\u20E3")).toBe("");
    const ordinary = "A123#*\u2661\u2014\uFF0C\u3002";
    expect(letterFontChars(ordinary)).toBe(ordinary);
  });

  it("sees every covered character although slices overlap", () => {
    const latin = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
    expect(letterFontChars(latin)).toBe(latin);
    expect(letterFontChars("é")).toBe("é");
  });

  it("downloads only the slices a title uses", () => {
    const all = LETTER_FONT_SLICES.split(";").length;
    const zh = letterFontFiles("我想你了");
    expect(zh.length).toBeGreaterThan(0);
    expect(zh.length).toBeLessThanOrEqual(4);
    expect(letterFontFiles("Miss you")).toEqual(["noto-serif-sc-latin-500-normal.woff2"]);
    expect(letterFontFiles("")).toEqual([]);
    expect(letterFontFiles("我想你了".repeat(20))).toEqual(zh);
    expect(zh.length).toBeLessThan(all / 20);
  });

  it("is the same stack in CSS and on canvas, shipped font first", () => {
    const css = /--letter-serif:([^;]+);/.exec(html)?.[1];
    expect(css).toBe(LETTER_SERIF_STACK);
    expect(LETTER_SERIF_STACK.startsWith('"SkyLetter Serif",')).toBe(true);
    expect(html).toMatch(/#playTitle \{[^}]*var\(--letter-serif\)/);
    expect(html).toMatch(/#shareLetterTitle \{[^}]*var\(--letter-serif\)/);
    expect(html).not.toMatch(/Georgia,"Songti SC",serif;/);
    expect(readFileSync("src/sharing/poster.ts", "utf8")).toMatch(/const SERIF = `"SkyLetter Serif",/);
  });

  it("registers nothing without a DOM", () => {
    expect(registerLetterFont()).toBe(false);
  });
});

// WCAG relative luminance / contrast.
function lum(hex: string): number {
  const v = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * v[0]! + 0.7152 * v[1]! + 0.0722 * v[2]!;
}
const contrast = (a: string, b: string): number => {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p) as [number, number];
  return (x + 0.05) / (y + 0.05);
};
const cssVar = (name: string): string => new RegExp(`${name}:(#[0-9a-f]{6})`).exec(html)![1]!;

describe("theme-adaptive chrome accent", () => {
  const surfaces = ["--bg", "--panel", "--panel2", "--raised"].map(cssVar);

  it("gives every theme its own accent", () => {
    for (const theme of THEMES) expect(CHROME_ACCENTS[theme.id], theme.id).toBeDefined();
    const accents = THEMES.map((t) => CHROME_ACCENTS[t.id].accent);
    expect(new Set(accents).size).toBe(THEMES.length);
    expect(CHROME_ACCENTS["neon-future"].accent).toMatch(/^#[0-9a-f]{6}$/);
  });

  it("keeps every accent readable on the chrome, and text readable on every accent", () => {
    for (const theme of THEMES) {
      const a = CHROME_ACCENTS[theme.id];
      for (const s of surfaces) expect(contrast(a.accent, s), `${theme.id} on ${s}`).toBeGreaterThanOrEqual(7);
      expect(contrast(a.onAccent, a.accent), `${theme.id} button text`).toBeGreaterThanOrEqual(7);
      expect(contrast(a.onAccent, a.hover), `${theme.id} hover text`).toBeGreaterThanOrEqual(7);
    }
  });

  it("starts from the default theme's accent and falls back to it", () => {
    expect(cssVar("--accent")).toBe(CHROME_ACCENTS["midnight-gold"].accent);
    expect(cssVar("--on-accent")).toBe(CHROME_ACCENTS["midnight-gold"].onAccent);
    expect(cssVar("--accent-hover")).toBe(CHROME_ACCENTS["midnight-gold"].hover);
    expect(chromeVars("no-such-theme")["--accent"]).toBe(CHROME_ACCENTS["midnight-gold"].accent);
    const neon = chromeVars("neon-future");
    expect(neon["--accent-wash"]).toBe(`${CHROME_ACCENTS["neon-future"].accent}12`);
    expect(neon["--stage-sky"]).toBe(THEMES.find((t) => t.id === "neon-future")!.sky.top);
  });

  it("uses no hard-coded accent colour outside the root tokens", () => {
    const rules = html.slice(html.indexOf("*{box-sizing"));
    expect(rules).not.toMatch(/#e5c38c|#f0d2a2|#241b10/i);
  });
});

describe("one stage frame", () => {
  it("shares radius and frame between the editor and the framed recipient stage", () => {
    expect(html).toMatch(/#stage\{[^}]*border-radius:var\(--stage-radius\);box-shadow:var\(--stage-frame\)/);
    expect(html).toMatch(/#playStageSlot #stage \{[^}]*border-radius:var\(--stage-radius\); box-shadow:var\(--stage-frame\)/);
    expect(html).toMatch(/#stageWrap:fullscreen #stage \{ border-radius:0; box-shadow:none; \}/);
  });
});

describe("sound", () => {
  it("plays each theme's pentatonic scale, deterministically", () => {
    for (const theme of THEMES) {
      const tone = THEME_TONES[theme.id];
      expect(tone, theme.id).toBeDefined();
      const allowed = tone.minor ? [0, 3, 5, 7, 10] : [0, 2, 4, 7, 9];
      for (let i = 0; i < 30; i++) {
        const f = noteFrequency(i, theme.id);
        expect(noteFrequency(i, theme.id)).toBe(f);
        const semis = Math.round(12 * Math.log2(f / tone.root));
        expect(allowed).toContain(((semis % 12) + 12) % 12);
        expect(f).toBeGreaterThan(100);
        expect(f).toBeLessThan(1600);
        expect(noteFrequency(i, theme.id, true)).toBeCloseTo(f / 2, 6);
      }
    }
  });

  it("rings only when a unit starts being lit while playing", () => {
    expect(cueFor(null, "0:0", true)).toBe(true);
    expect(cueFor("0:0", "0:0", true)).toBe(false);
    expect(cueFor("0:0", "0:1", false)).toBe(false);
    expect(cueFor("0:0", null, true)).toBe(false);
  });

  it("follows the real schedule: one cue per unit and per loop pass", async () => {
    const engine = new CityLightEngineImpl();
    await engine.load(classicShowConfig());
    let elapsed = 0;
    const clock: SoundClock = {
      isPlaying: true,
      get elapsedMs() { return elapsed; },
      durationMs: engine.durationMs,
      schedule: engine.schedule,
      transportAt: (t) => engine.transportAt(t),
    };
    const units = engine.units.length;
    expect(units).toBe(5);
    let last: string | null = null;
    let cues = 0;
    for (elapsed = 0; elapsed < engine.durationMs * 2; elapsed += 16) {
      const key = litKey(clock);
      if (cueFor(last, key, true)) cues++;
      last = key;
    }
    expect(engine.schedule!.loop).toBe(true);
    expect(cues).toBe(units * 2);
  });
});

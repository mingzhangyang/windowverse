import { describe, it, expect } from "vitest";
import { createCanvas } from "@napi-rs/canvas";
import { CityLightEngineImpl } from "../../src/engine/engine";
import { createDefaultShowConfig, validateShowConfig } from "../../src/engine/config/showConfig";
import { setCanvasFactory } from "../../src/engine/renderer/canvasFactory";
import { THEMES, getTheme } from "../../src/engine/themes/themes";
import { CAMERA_MODES, cameraAt, layerTransform, transformBounds } from "../../src/engine/renderer/camera";
import { classicShowConfig } from "./classicShow";
import {
  aspectValue,
  configFromState,
  defaultEditorState,
  parseDraft,
  qualityLevel,
  sanitizeState,
  serializeDraft,
  stageBox,
  stateFromConfig,
  textStats,
  type EditorState,
} from "../../src/app/editorState";

setCanvasFactory((w, h) => createCanvas(w, h));

function rendererOf(engine: CityLightEngineImpl) {
  return (engine as unknown as { renderer: import("../../src/engine/renderer/renderer").CanvasRenderer }).renderer;
}

describe("editor state -> config mapping", () => {
  it("round-trips the default config through state and back unchanged", () => {
    const base = classicShowConfig();
    const state = stateFromConfig(base);
    const r = configFromState(state, base);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.config).toEqual(base);
    // and the mapping is a fixed point
    const again = configFromState(stateFromConfig(r.ok ? r.config : base), base);
    expect(again.ok).toBe(true);
    if (again.ok) expect(again.config).toEqual(base);
  });

  it("maps every control field onto the config", () => {
    const base = classicShowConfig();
    const s: EditorState = {
      ...defaultEditorState(),
      text: "你好世界",
      theme: "neon-future",
      preset: "future-pulse",
      enter: "radar-scan",
      hold: "twinkle",
      exit: "layer-off",
      enterMs: 1200,
      holdMs: 2000,
      exitMs: 500,
      mode: "whole",
      speed: 1.5,
      loop: false,
      lowMotion: true,
      segmentSeparator: "|",
      scrollDirection: "btt",
      layout: "twin-towers",
      seed: 777,
      buildingCount: 24,
      weatherKind: "snow",
      weatherIntensity: 0.6,
      cameraMode: "pan",
      aspectRatio: "9:16",
      textColor: "#12ab34",
    };
    const r = configFromState(s, base);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const c = r.config;
    expect(c.scenes).toEqual([{ text: "你好世界" }]);
    expect(c.title).toBe("你好世界");
    expect(c.theme).toBe("neon-future");
    expect(c.seed).toBe(777);
    expect(c.city).toEqual({ layout: "twin-towers", buildingCount: 24 });
    expect(c.weather).toEqual({ kind: "snow", intensity: 0.6 });
    expect(c.camera.mode).toBe("pan");
    expect(c.aspectRatio).toBe("9:16");
    expect(c.textColor).toBe("#12ab34");
    expect(c.playback).toMatchObject({
      mode: "whole", preset: "future-pulse", enter: "radar-scan", hold: "twinkle",
      exit: "layer-off", enterMs: 1200, holdMs: 2000, exitMs: 500, speed: 1.5,
      loop: false, lowMotion: true, segmentSeparator: "|", scrollDirection: "btt",
    });
    expect(validateShowConfig(c).ok).toBe(true);
  });

  it("stateFromConfig inverts the mapping (incl. canonical camera spelling)", () => {
    const base = classicShowConfig();
    const s0: EditorState = { ...defaultEditorState(), text: "晚安", theme: "winter-letter", textColor: "#ff8800", aspectRatio: "4:5" };
    const r = configFromState(s0, base);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const back = stateFromConfig(r.config);
    expect(back.text).toBe("晚安");
    expect(back.theme).toBe("winter-letter");
    expect(back.textColor).toBe("#ff8800");
    expect(back.aspectRatio).toBe("4:5");
    // pull-out (accepted alias) canonicalizes to slow-zoom-out for the select
    const alias = stateFromConfig({ ...base, camera: { mode: "pull-out" } });
    expect(alias.cameraMode).toBe("slow-zoom-out");
  });

  it("keeps multi-scene share configs intact when only unrelated fields change", () => {
    const base = createTextLikeBase();
    const s = { ...stateFromConfig(base), weatherIntensity: 0.5 };
    const r = configFromState(s, base);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.config.scenes).toEqual(base.scenes);
      expect(r.config.title).toBe(base.title);
    }
  });

  it("regroups single-grapheme scenes when the playback mode changes", () => {
    const base = classicShowConfig(); // per-grapheme scenes, per-char
    const s = { ...stateFromConfig(base), mode: "whole" as const };
    const r = configFromState(s, base);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.config.scenes).toEqual([{ text: "我想你了♡" }]);
  });

  it("rejects empty and overlong text with Chinese messages, without touching the base", () => {
    const base = classicShowConfig();
    const empty = configFromState({ ...defaultEditorState(), text: "   " }, base);
    expect(empty.ok).toBe(false);
    if (!empty.ok) expect(empty.errors[0]).toContain("请输入");
    const long = configFromState({ ...defaultEditorState(), text: "啊".repeat(501) }, base);
    expect(long.ok).toBe(false);
    if (!long.ok) expect(long.errors[0]).toContain("500");
    const unsafe = configFromState({ ...defaultEditorState(), text: "<script>x" }, base);
    expect(unsafe.ok).toBe(false);
  });

  it("clamps out-of-range numerics into the schema ranges", () => {
    const base = classicShowConfig();
    const s: EditorState = {
      ...defaultEditorState(),
      enterMs: 999_999, holdMs: 0, exitMs: -5,
      speed: 99, weatherIntensity: 2, buildingCount: 0,
    };
    const r = configFromState(s, base);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.config.playback.enterMs).toBe(60_000);
    expect(r.config.playback.holdMs).toBe(1);
    expect(r.config.playback.exitMs).toBe(1);
    expect(r.config.playback.speed).toBe(4);
    expect(r.config.weather.intensity).toBe(1);
    expect(r.config.city.buildingCount).toBe(1);
    expect(validateShowConfig(r.config).ok).toBe(true);
  });

  it("null textColor leaves the config field absent; a color sets it", () => {
    const base = classicShowConfig();
    const off = configFromState({ ...defaultEditorState(), textColor: null }, base);
    expect(off.ok).toBe(true);
    if (off.ok) expect("textColor" in off.config).toBe(false);
    const on = configFromState({ ...defaultEditorState(), textColor: "#00ffcc" }, base);
    expect(on.ok).toBe(true);
    if (on.ok) expect(on.config.textColor).toBe("#00ffcc");
    // invalid color is caught by schema validation, surfaced generically
    const bad = configFromState({ ...defaultEditorState(), textColor: "red" }, base);
    expect(bad.ok).toBe(false);
    if (!bad.ok) expect(bad.detail?.join(" ")).toContain("text color");
  });

  it("counts graphemes, not code units", () => {
    const stats = textStats("我🇨🇳👨‍👩‍👧");
    expect(stats.graphemes).toBe(3);
    expect(stats.codeUnits).toBe("我🇨🇳👨‍👩‍👧".length);
    expect(textStats("我想你了")).toEqual({ graphemes: 4, codeUnits: 4 });
  });
});

function createTextLikeBase() {
  const base = classicShowConfig();
  return {
    ...base,
    title: "晚安，世界",
    scenes: [{ text: "晚安" }, { text: "，世界", enter: "ripple" }],
    playback: { ...base.playback, mode: "per-line" as const },
  };
}

describe("draft autosave", () => {
  it("serialize -> parse restores the state", () => {
    const s: EditorState = { ...defaultEditorState(), text: "星河滚烫", theme: "harbor-lights", quality: "low", textColor: "#abcdef", aspectRatio: "1:1" };
    const back = parseDraft(serializeDraft(s));
    expect(back).toEqual(s);
  });

  it("corrupt, version-mismatched or schema-invalid drafts parse to null", () => {
    expect(parseDraft(null)).toBeNull();
    expect(parseDraft("")).toBeNull();
    expect(parseDraft("{not json")).toBeNull();
    expect(parseDraft(JSON.stringify({ version: 99, state: defaultEditorState() }))).toBeNull();
    expect(parseDraft(JSON.stringify({ version: 1, state: null }))).toBeNull();
    expect(parseDraft(JSON.stringify({ version: 1, state: { text: "" } }))).toBeNull();
    expect(parseDraft(JSON.stringify({ version: 1, state: { theme: "nope", text: "好" } }))).not.toBeNull(); // bad theme is dropped to default by sanitize
    expect(parseDraft(JSON.stringify({ version: 1, state: { enter: "bogus-effect" } }))).toBeNull(); // schema-invalid effect id
  });

  it("sanitize drops unknown keys and wrong types, keeps valid edits", () => {
    const out = sanitizeState({ text: "你好", seed: "not-a-number", loop: "yes", extra: 1, textColor: "blue" });
    expect(out).not.toBeNull();
    expect(out!.text).toBe("你好");
    expect(out!.seed).toBe(defaultEditorState().seed);
    expect(out!.loop).toBe(defaultEditorState().loop);
    expect(out!.textColor).toBeNull();
    expect((out as unknown as Record<string, unknown>).extra).toBeUndefined();
    expect(sanitizeState(null)).toBeNull();
    expect(sanitizeState([1, 2])).toBeNull();
  });
});

describe("stage layout + quality mapping", () => {
  it("fits each aspect preset inside the available box", () => {
    expect(stageBox(1280, 720, "16:9")).toEqual({ width: 1280, height: 720 });
    expect(stageBox(1280, 720, "9:16")).toEqual({ width: 405, height: 720 });
    expect(stageBox(1000, 600, "1:1")).toEqual({ width: 600, height: 600 });
    expect(stageBox(500, 500, "4:5")).toEqual({ width: 400, height: 500 });
    expect(stageBox(360, 640, "16:9")).toEqual({ width: 360, height: 202 });
    const tiny = stageBox(10, 10, "9:16");
    expect(tiny.width).toBeGreaterThanOrEqual(1);
    expect(tiny.height).toBeGreaterThanOrEqual(1);
    expect(aspectValue("9:16")).toBeCloseTo(9 / 16);
    expect(aspectValue("bogus")).toBeCloseTo(16 / 9);
  });

  it("maps quality choices to renderer levels", () => {
    expect(qualityLevel("auto")).toBeNull();
    expect(qualityLevel("high")).toBe(0);
    expect(qualityLevel("medium")).toBe(1);
    expect(qualityLevel("low")).toBe(2);
  });
});

describe("portrait 9:16 text-never-cropped guarantee (540x960)", () => {
  const W = 540;
  const H = 960;
  for (const themeId of ["midnight-gold", "winter-letter"] as const) {
    it(`${themeId}: hold text stays inside the portrait frame under every camera`, async () => {
      const theme = getTheme(themeId);
      const canvas = createCanvas(W, H);
      const engine = new CityLightEngineImpl(canvas as never);
      await engine.load({ ...classicShowConfig(), seed: 42, theme: themeId, aspectRatio: "9:16" });
      const { frame } = engine.frameAt(1600);
      const renderer = rendererOf(engine);
      const horizon = Math.round(H * (1 - theme.water.band));
      for (const mode of CAMERA_MODES) {
        for (const p of [0, 0.5, 1]) {
          renderer.renderFrame(engine.city!, frame, {
            timeMs: 1600,
            camera: cameraAt(mode, p, theme.camera.amount),
            theme: themeId,
          });
          const clamp = renderer.lastCameraClamp;
          expect(clamp).not.toBeNull();
          const bounds = renderer.textBounds(frame)!;
          expect(bounds).not.toBeNull();
          const tb = transformBounds(bounds, layerTransform(clamp!.effective, 1, W, H), W / 2, horizon);
          expect(tb.minX).toBeGreaterThanOrEqual(-0.6);
          expect(tb.minY).toBeGreaterThanOrEqual(-0.6);
          expect(tb.maxX).toBeLessThanOrEqual(W + 0.6);
          expect(tb.maxY).toBeLessThanOrEqual(H + 0.6);
        }
      }
      // the untransformed hold composition itself sits inside the frame and
      // occupies a substantial, readable share of the portrait width
      // (measured 91px ≈ 17% after the aspect-aware city reflow; the pre-fix
      // anisotropic composition squeezed the same glyph into 36px ≈ 7%).
      // Later composition passes left it at 81.4px; facade-clarity pixel
      // snapping puts each pane edge on a whole pixel (≤ ½ px each side),
      // giving exactly 81px, so the floor allows that 1px of rounding.
      const bounds = renderer.textBounds(frame)!;
      expect(bounds.minX).toBeGreaterThanOrEqual(0);
      expect(bounds.maxX).toBeLessThanOrEqual(W);
      expect(bounds.maxX - bounds.minX).toBeGreaterThan(W * 0.15 - 1);
      engine.destroy();
    });
  }

  it("all themes resolve a portrait frame without errors", async () => {
    for (const theme of THEMES) {
      const canvas = createCanvas(W, H);
      const engine = new CityLightEngineImpl(canvas as never);
      await engine.load({ ...classicShowConfig(), seed: 42, theme: theme.id, aspectRatio: "9:16" });
      engine.renderAt(1600);
      expect(engine.lastFrame).not.toBeNull();
      expect(engine.lastFrame!.textCount).toBeGreaterThan(0);
      engine.destroy();
    }
  });
});

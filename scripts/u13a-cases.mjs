// U13a fixed visual contract. Data only; shared by baseline and candidate.
export const U12_SHA = "32f7b7b2e407416f9b98d6100bfe4c99f1cbbbff";
export const THEMES = ["midnight-gold", "neon-future", "moonlit-city", "winter-letter", "harbor-lights", "minimal-noir"];
// Frozen 16x16 binary masks from Noto Sans CJK SC Bold (SIL OFL 1.1),
// rasterized once, not a font dependency. Each four hex digits is one row.
// The same explicit glyph snapshots are supplied to both engine versions.
const MASKS = {
  " ": "0000000000000000000000000000000000000000000000000000000000000000",
  A: "0000000000000000018003c003c003400660066007e00ff00c300c3000000000",
  B: "000000000000000007e007f00630066007e007f00630063007f007e000000000",
  C: "000000000000000003e007f006000e000c000c000e00060007f003e000000000",
  E: "000000000000000007e007e00600060007e007c00600060007e007e000000000",
  F: "000000000000000007e007e00600060007e007e0060006000600060000000000",
  H: "00000000000000000c300c300c300c300ff00ff00c300c300c300c3000000000",
  I: "0000000000000000018001800180018001800180018001800180018000000000",
  L: "00000000000000000600060006000600060006000600060007e007e000000000",
  N: "00000000000000000e300e300f300f300db00db00cf00cf00c700c7000000000",
  O: "000000000000000007e00ff00c300c301c301c300c300c300fe007e000000000",
  R: "000000000000000007e007f006300630067007e006c006600670063000000000",
  T: "00000000000000000ff00ff00180018001800180018001800180018000000000",
  V: "00000000000000000c300c300e6006600660066003c003c003c0018000000000",
  "★": "00000000000000000180018001803ffc1ff807e007e007e006600c3000000000",
  "♡": "0000000000000e781188218420042004100818180c3006600240018000000000",
  "我": "0000000002403fd83c4c0c483ffc3ffc0c680f783f783c700cf41dfc1d1c0000",
  "繁": "0000000010203f7c3ffc1ff83f303f7c1f4c0fe00ff01ffc1d801db8338c0000",
};
// Seven shots x six themes = 42. Every theme gets all four supported
// aspects, three seeds, text/word/firework/scroll and ambient-only shots.
const SHOTS = [
  { id: "dense-hold", aspect: "16:9", width: 960, height: 540, seed: 42, text: "繁", phase: "hold", progress: .5, mode: "per-char", weather: "auto", camera: "auto", layout: "single-tower" },
  { id: "short-enter", aspect: "9:16", width: 540, height: 960, seed: 172, text: "HI", phase: "enter", progress: .85, mode: "per-char", latinUnits: "word", weather: "light-rain", camera: "push-in", layout: "auto" },
  { id: "word-hold", aspect: "1:1", width: 720, height: 720, seed: 20261129, text: "FOREVER", phase: "hold", progress: .5, mode: "per-char", latinUnits: "word", weather: "fog", camera: "pan", layout: "auto" },
  { id: "firework-hold", aspect: "4:5", width: 576, height: 720, seed: 42, text: "CELEBRATION", phase: "hold", progress: .5, mode: "per-char", latinUnits: "word", weather: "clear", camera: "fixed", layout: "skyline" },
  { id: "mixed-scroll", aspect: "16:9", width: 960, height: 540, seed: 172, text: "我♡HI", phase: "segment", progress: .5, mode: "scroll", latinUnits: "word", weather: "heavy-rain", camera: "rise", layout: "skyline" },
  { id: "wallpaper", aspect: "9:16", width: 540, height: 960, seed: 20261129, text: "♡", phase: "done", progress: 1, mode: "per-char", weather: "auto", camera: "pull-out", layout: "skyline" },
  { id: "symbol-exit", aspect: "4:5", width: 576, height: 720, seed: 42, text: "★", phase: "exit", progress: .4, mode: "per-char", weather: "snow", camera: "fixed", layout: "twin-towers", lowMotion: true },
];
export const CASES = THEMES.flatMap(theme => SHOTS.map(shot => ({ ...shot, theme, key: theme + "-" + shot.id })));
export function configFor(runtime, shot) {
  const cfg = runtime.createDefaultShowConfig();
  const snapshots = [...new Set(Array.from(shot.text))].map(char => {
    const hex = MASKS[char];
    if (!hex || hex.length !== 64 || !/^[0-9a-f]+$/.test(hex)) throw new Error("Invalid fixed glyph: " + char);
    const data = Array.from({ length: 256 }, (_, i) => (parseInt(hex.slice(Math.floor(i / 16) * 4, Math.floor(i / 16) * 4 + 4), 16) >> (15 - i % 16)) & 1);
    return { char, size: 16, width: 16, height: 16, fontId: "u13a-fixed-mask", glyphVersion: cfg.glyphVersion, data };
  });
  return {
    ...cfg, title: shot.text, seed: shot.seed, theme: shot.theme,
    scenes: [{ text: shot.text }], glyphSnapshots: snapshots,
    aspectRatio: shot.aspect, city: { layout: shot.layout, buildingCount: 18 },
    typography: { ...cfg.typography, matrixSize: 16 },
    weather: { kind: shot.weather, intensity: shot.weather === "auto" ? 0 : .65 },
    camera: { mode: shot.camera },
    playback: { ...cfg.playback, mode: shot.mode, latinUnits: shot.latinUnits ?? "letter", loop: false, speed: 1,
      enter: "fade-in", hold: "static", exit: "fade", enterMs: 900, holdMs: 2200, exitMs: 700,
      lowMotion: shot.lowMotion ?? false },
  };
}
export function timeFor(engine, shot) {
  const s = engine.schedule?.segments[0];
  if (!s) throw new Error("Missing schedule for " + shot.key);
  switch (shot.phase) {
    case "enter": return s.startMs + s.enterMs * shot.progress;
    case "hold": return s.startMs + s.enterMs + s.holdMs * shot.progress;
    case "exit": return s.startMs + s.enterMs + s.holdMs + s.exitMs * shot.progress;
    case "segment": return s.startMs + (s.endMs - s.startMs) * shot.progress;
    case "done": return engine.durationMs + 1;
    default: throw new Error("Unknown phase " + shot.phase);
  }
}
export const PERF_PROFILES = [
  { id: "desktop-1080p", width: 1920, height: 1080 },
  { id: "mobile-portrait", width: 540, height: 960 },
];
export const PERF_SHOTS = THEMES.map((theme, i) => CASES.find(c => c.theme === theme && c.id === (i % 2 ? "firework-hold" : "mixed-scroll")));

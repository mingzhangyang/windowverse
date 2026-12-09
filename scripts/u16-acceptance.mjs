// U16 cumulative acceptance: real bundled-font typography on the real engine.
//
// Compares the U16 entry (main before U16a, renderer 0.4.14) with HEAD over a
// content x mode x aspect x theme matrix, using the shipped Noto Sans SC Bold
// slices (registered with @napi-rs/canvas under the engine's family name), not
// the frozen 16x16 golden masks. Records, per case and version: units and
// fallbacks, whole-glyph completeness, local text separation, seek and
// cross-instance determinism, stage == still export, firework hold
// registration, firework temporal continuity, flash counts (normal and
// reduced motion) and pane size at three stage sizes. Writes JSON plus
// contact sheets. Measurement only: no renderer, threshold or art change.
//
//   node scripts/u16-acceptance.mjs [--baseline <ref>] [--quick]
//   node scripts/u16-acceptance.mjs --sweep-only expanded   # expanded U16a structural sweep only
import { build } from "esbuild";
import { GlobalFonts, createCanvas, loadImage } from "@napi-rs/canvas";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, writeFileSync, rmSync, symlinkSync, readdirSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { THEMES } from "./u13a-cases.mjs";
import { sampleTextSeparation, compareTextSeparation } from "./u14f-text-separation.mjs";
import { SWEEPS, SWEEP_LAYOUTS, sweepSeedCount, expectedSweepConfigs, sweepHasFailures } from "./u16-sweep-spec.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const arg = (name) => { const i = process.argv.indexOf(name); return i < 0 ? undefined : process.argv[i + 1]; };
const U16_ENTRY_SHA = "5adcef4f757febc0b6b88e5c3cbbc2a9d35f08a0"; // #44 / U15, renderer 0.4.14
const git = (...a) => execFileSync("git", a, { cwd: root, encoding: "utf8" }).trim();
const baseSha = git("rev-parse", (arg("--baseline") ?? U16_ENTRY_SHA) + "^{commit}");
const headSha = git("rev-parse", "HEAD");
const quick = process.argv.includes("--quick");
const output = join(root, "test-results", "u16-acceptance");
mkdirSync(join(output, "parts"), { recursive: true });

// --- the shipped font: every 700-weight slice under the engine's family ----
const fontDir = join(root, "node_modules", "@fontsource", "noto-sans-sc", "files");
let fontFiles = 0;
for (const f of readdirSync(fontDir)) {
  if (/^noto-sans-sc-[a-z0-9]+-700-normal\.woff2$/.test(f) && GlobalFonts.registerFromPath(join(fontDir, f), "SkyLetter Sans")) fontFiles++;
}
if (fontFiles < 100) throw Error("bundled font slices not registered: " + fontFiles);

// --- engines -----------------------------------------------------------------
const entry = 'export {CityLightEngineImpl} from "./src/engine/engine.ts";\n' +
  'export {createDefaultShowConfig} from "./src/engine/config/showConfig.ts";\n' +
  'export {setCanvasFactory} from "./src/engine/renderer/canvasFactory.ts";\n' +
  'export {renderFrameExportCanvas} from "./src/app/frameExport.ts";\n' +
  'export {FIREWORK_BUILD_MS} from "./src/engine/renderer/fireworks.ts";';
const tmp = process.argv.includes("--worker") ? null : mkdtempSync(join(tmpdir(), "skyletter-u16-"));
const baseRoot = tmp && join(tmp, "base");
const bundle = (source, outfile) => build({ stdin: { contents: entry, resolveDir: source, sourcefile: "u16-entry.ts", loader: "ts" },
  bundle: true, format: "esm", platform: "node", target: "es2022", outfile, logLevel: "silent" });
const digest = (d) => createHash("sha256").update(d).digest("hex");
const raw = (c) => c.getContext("2d").getImageData(0, 0, c.width, c.height).data;
const seg = new Intl.Segmenter(undefined, { granularity: "grapheme" });
const graphemes = (s) => [...seg.segment(s)].map((x) => x.segment).filter((g) => !/^\s+$/u.test(g));

// --- the matrix --------------------------------------------------------------
const CONTENTS = [
  { id: "cjk-dense", text: "繁鬱龍", mode: "whole" },
  { id: "cjk-letter", text: "我想你了", mode: "per-char" },
  { id: "cjk-whole", text: "我想你了", mode: "whole" },
  { id: "latin-letters", text: "HELLO", mode: "whole" },
  { id: "latin-short", text: "LOVE YOU", mode: "per-word", latin: "word" },
  { id: "latin-long", text: "CELEBRATION", mode: "per-word", latin: "word" },
  { id: "digits", text: "520 1314", mode: "per-word" },
  { id: "symbols", text: "♡ ★ ♥ 🎉", mode: "per-word" },
  { id: "mixed-line", text: "晚安♡\nHI 520", mode: "per-line", latin: "word" },
  { id: "mixed-scroll", text: "我♡U 520", mode: "scroll", latin: "word" },
];
const ASPECTS = [
  { aspect: "16:9", width: 960, height: 540 },
  { aspect: "9:16", width: 540, height: 960 },
  { aspect: "1:1", width: 720, height: 720 },
  { aspect: "4:5", width: 576, height: 720 },
];
const themes = quick ? THEMES.slice(0, 2) : THEMES;
function configFor(rt, theme, content, aspect, lowMotion = false) {
  const cfg = rt.createDefaultShowConfig();
  return {
    ...cfg, title: content.text, seed: 20261129, theme, scenes: [{ text: content.text }], aspectRatio: aspect,
    camera: { mode: "fixed" }, weather: { kind: "auto", intensity: 0 },
    playback: { ...cfg.playback, mode: content.mode, latinUnits: content.latin ?? "letter", loop: false, speed: 1,
      enter: "fade-in", hold: "static", exit: "fade", enterMs: 900, holdMs: 2200, exitMs: 900, lowMotion,
      segmentSeparator: content.mode === "per-word" ? " " : cfg.playback.segmentSeparator },
  };
}
async function engineFor(rt, cfg, w, h) {
  const canvas = createCanvas(w, h);
  const engine = new rt.CityLightEngineImpl(canvas);
  await engine.load(cfg);
  engine.quality.level = 0;
  return { canvas, engine };
}
const holdOf = (s) => s.kind === "scroll" ? s.startMs + (s.endMs - s.startMs) * 0.5 : s.startMs + s.enterMs + s.holdMs * 0.5;

// Ink a unit should show: every cell >0.05 of each drawn glyph (mapper rule).
function inkPerGlyph(engine, unit) {
  return graphemes(unit.text).map((g) => engine.drawnGlyph(g)?.snapshot.data.filter((v) => v > 0.05).length ?? 0);
}
// Mappers emit placements glyph by glyph: a complete unit splits into
// per-glyph runs. A glyph whose run spans two buildings crosses a street.
function glyphsAcrossStreets(unit, inks) {
  let i = 0, split = 0;
  for (const n of inks) {
    if (new Set(unit.map.placements.slice(i, i + n).map((p) => p.buildingId)).size > 1) split++;
    i += n;
  }
  return split;
}
function median(v) { const s = [...v].sort((a, b) => a - b); return s.length ? s[Math.floor(s.length / 2)] : null; }

async function measure(rt, theme, content, a, label) {
  const cfg = configFor(rt, theme, content, a.aspect);
  const { canvas, engine } = await engineFor(rt, cfg, a.width, a.height);
  try {
    const segments = engine.schedule.segments;
    const units = engine.units.map((u, i) => {
      const s = segments[i];
      const t = s ? holdOf(s) : 0;
      const { frame } = engine.frameAt(t);
      const inks = u.kind === "unit" ? inkPerGlyph(engine, u) : null;
      const ink = inks ? inks.reduce((a, b) => a + b, 0) : null;
      const placed = u.kind === "unit" ? u.map.placements.length : null;
      return { text: u.text, kind: u.kind, fallback: u.fallback, t, ink, placed,
        complete: u.kind === "unit" ? placed === ink : null,
        glyphsAcrossStreets: u.kind === "unit" && placed === ink ? glyphsAcrossStreets(u, inks) : null,
        buildings: u.kind === "unit" ? new Set(u.map.placements.map((p) => p.buildingId)).size : null,
        textWindows: frame.textCount, sparks: frame.firework?.sparks.length ?? 0, pages: u.firework?.pages?.length ?? (u.firework ? 1 : 0) };
    });
    // Pixel metrics at the first unit's hold.
    const t = units[0]?.t ?? 0;
    engine.renderAt(t);
    const pixels = raw(canvas);
    const hash = digest(pixels);
    const thumb = createCanvas(canvas.width, canvas.height); thumb.getContext("2d").drawImage(canvas, 0, 0);
    const r = engine.renderer, geom = r.geom, cam = r.lastCameraClamp?.effective ?? engine.cameraAtTime(t);
    const { frame } = engine.frameAt(t);
    const local = sampleTextSeparation(pixels, a.width, a.height, geom, frame.lit, cam);
    const textPanes = [...frame.lit].filter(([, w]) => w.isText).map(([k]) => geom.winGeom.get(k)).filter(Boolean);
    const vals = [...local.values()].filter(Boolean);
    let seekOk = null, instanceOk = null, exportOk = null;
    if (label === "head") {
      engine.renderAt(Math.max(0, t - 311)); engine.renderAt(t);
      seekOk = digest(raw(canvas)) === hash;
      const other = await engineFor(rt, cfg, a.width, a.height);
      try { other.engine.renderAt(t); instanceOk = digest(raw(other.canvas)) === hash; } finally { other.engine.destroy(); }
      const exp = await rt.renderFrameExportCanvas(cfg, t, a.width, a.height, 1, { quality: 0, reducedMotion: false });
      exportOk = digest(raw(exp)) === hash;
    }
    return {
      rendererVersion: engine.config.rendererVersion, notes: engine.autoFallbackNote, units, hash, thumb, local,
      cityHash: digest(JSON.stringify(engine.city)),
      textCenterMean: vals.length ? vals.reduce((s, v) => s + v.center, 0) / vals.length : null,
      backgroundMean: vals.length ? vals.reduce((s, v) => s + v.background, 0) / vals.length : null,
      separationMedian: median(vals.map((v) => v.separation)),
      paneMedianPx: median(textPanes.map((g) => Math.min(g.w, g.h))),
      seekOk, instanceOk, exportOk,
    };
  } finally { engine.destroy(); }
}

// WCAG-style general flash on a downsampled film: per tile, a flash is a pair
// of opposing relative-luminance changes of >=10% where the darker state is
// below 0.8. Reports the maximum flashes in any one-second window, any tile.
const relLum = (v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
function tileSeries(pixels, w, h, n = 6) {
  const out = new Float64Array(n * n), cnt = new Float64Array(n * n);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4, k = Math.min(n - 1, Math.floor(y * n / h)) * n + Math.min(n - 1, Math.floor(x * n / w));
    out[k] += 0.2126 * relLum(pixels[i]) + 0.7152 * relLum(pixels[i + 1]) + 0.0722 * relLum(pixels[i + 2]); cnt[k]++;
  }
  return Array.from(out, (v, k) => v / cnt[k]);
}
function flashesPerSecond(series, fps) {
  let worst = 0;
  for (let k = 0; k < series[0].length; k++) {
    const events = []; let ref = series[0][k], dir = 0;
    for (let f = 1; f < series.length; f++) {
      const v = series[f][k], d = v - ref;
      if (Math.abs(d) >= 0.1 && Math.min(v, ref) < 0.8) { const nd = Math.sign(d); if (nd !== dir) { events.push(f); dir = nd; } ref = v; }
      else if ((dir >= 0 && v > ref) || (dir <= 0 && v < ref)) ref = v;
    }
    for (let i = 0; i < events.length; i++) {
      const inWindow = events.filter((f) => f >= events[i] && f < events[i] + fps).length;
      worst = Math.max(worst, Math.floor(inWindow / 2));
    }
  }
  return worst;
}

// A 60 fps film of one firework unit: explicit flash starts, rockets, tile
// continuity outside flash frames, hold registration and ink.
async function fireworkFilm(rt, theme, content, a, lowMotion) {
  const cfg = configFor(rt, theme, content, a.aspect, lowMotion);
  const w = Math.round(a.width / 3), h = Math.round(a.height / 3);
  const { canvas, engine } = await engineFor(rt, cfg, w, h);
  try {
    const ui = engine.units.findIndex((u) => u.kind === "firework");
    if (ui < 0) return { status: "missing-firework-unit", units: engine.units.map((u) => u.kind) };
    const s = engine.schedule.segments[ui];
    const fps = 60, series = [], flashFrames = [];
    let flashStarts = 0, rocketFrames = 0, prevFlash = false, maxStep = 0, maxStepAt = null;
    let prev = null;
    for (let t = s.startMs; t <= s.endMs; t += 1000 / fps) {
      engine.renderAt(t);
      const { frame } = engine.frameAt(t);
      const fw = frame.firework;
      const flashing = !!fw?.flashes.length;
      if (flashing && !prevFlash) flashStarts++;
      if (fw?.rockets.length) rocketFrames++;
      const tiles = tileSeries(raw(canvas), w, h);
      series.push(tiles);
      if (prev && !flashing && !prevFlash && !fw?.rockets.length) {
        const step = Math.max(...tiles.map((v, k) => Math.abs(v - prev[k])));
        if (step > maxStep) { maxStep = step; maxStepAt = Math.round(t - s.startMs); }
      }
      flashFrames.push(flashing);
      prev = tiles; prevFlash = flashing;
    }
    const hold = holdOf(s);
    const { frame } = engine.frameAt(hold);
    const plan = engine.units[ui].firework, fw = frame.firework;
    // Sky clearance at the hold (untransformed screen px, half a dot pitch
    // around the dot centres): frame top margin and roof clearance.
    const g = engine.renderer.geom, sb = engine.renderer.fireworkScreenBounds(frame);
    const halfDot = frame.firework ? frame.firework.pitchY * g.scaleY / 2 : 0;
    // Only towers the word actually floats above (a taller tower beside the
    // word is not a collision).
    const under = sb ? [...g.buildingRects.values()].filter((x) => x.x < sb.maxX && x.x + x.w > sb.minX) : [];
    const roofs = under.length ? Math.min(...under.map((x) => x.top)) : Infinity;
    const clearance = sb ? { topPx: (sb.minY - halfDot) * 3, roofPx: (roofs - sb.maxY - halfDot) * 3, sidePx: Math.min(sb.minX, w - sb.maxX) * 3 } : null;
    // Every film gets an explicit registration status. Only single-page,
    // sky-planned words have one lattice to register to; paginated and
    // foreground words are "inapplicable" (not measured, never a pass).
    let registration;
    const dots = plan.shells.flatMap((x) => x.dots);
    if ((plan.pages?.length ?? 1) > 1) registration = { status: "inapplicable-paginated", pages: plan.pages.length };
    else if (plan.foreground) registration = { status: "inapplicable-foreground" };
    else if (!fw || !dots.length) registration = { status: "failed-no-frame", dots: dots.length };
    else if (fw.sparks.length !== dots.length) registration = { status: "failed-count-mismatch", dots: dots.length, sparks: fw.sparks.length };
    else {
      const err = dots.map((d, i) => Math.hypot((fw.sparks[i].x - d.x) / plan.pitchX, (fw.sparks[i].y - d.y) / plan.pitchY));
      const ink = dots.map((d, i) => fw.sparks[i].a / d.b);
      registration = { status: "registered", dots: dots.length, maxError: Math.max(...err), minInk: Math.min(...ink), maxInk: Math.max(...ink) };
    }
    return { status: "measured", pages: plan.pages?.length ?? 1, foreground: !!plan.foreground, frames: series.length, flashStarts, rocketFrames,
      flashesPerSecond: flashesPerSecond(series, fps), maxTileStepOutsideFlash: maxStep, maxStepAtMs: maxStepAt, registration, clearance };
  } finally { engine.destroy(); }
}

// Firework film stills for the evidence sheet (base vs head).
async function fireworkStills(rt, theme, a) {
  const cfg = configFor(rt, theme, CONTENTS.find((c) => c.id === "latin-long"), a.aspect);
  const { canvas, engine } = await engineFor(rt, cfg, a.width, a.height);
  try {
    const s = engine.schedule.segments[0];
    const total = s.endMs - s.startMs;
    // Phases from the actual build (fireworks.ts fireworkBuildMs).
    const B = Math.max(s.enterMs, Math.min(rt.FIREWORK_BUILD_MS, s.enterMs + s.holdMs * 0.4));
    const at = [["launch", 0.12 * B], ["burst", 0.38 * B], ["formation", 0.72 * B], ["formed", B + 60],
      ["hold", (B + s.enterMs + s.holdMs) / 2], ["exit 30%", s.enterMs + s.holdMs + s.exitMs * 0.3],
      ["exit 75%", s.enterMs + s.holdMs + s.exitMs * 0.75]].map(([l, ms]) => [l, ms / total]);
    return at.map(([label, u]) => {
      engine.renderAt(s.startMs + total * u);
      const c = createCanvas(a.width, a.height); c.getContext("2d").drawImage(canvas, 0, 0);
      return { label, canvas: c };
    });
  } finally { engine.destroy(); }
}

function sheet(rows, cols, cellW, cellH, draw, header = 0) {
  const c = createCanvas(cols * cellW, rows * cellH + header);
  const ctx = c.getContext("2d");
  ctx.fillStyle = "#0b0d12"; ctx.fillRect(0, 0, c.width, c.height);
  draw(ctx);
  return c;
}
function place(ctx, src, x, y, w, h, label) {
  const s = Math.min(w / src.width, h / src.height);
  ctx.drawImage(src, x + (w - src.width * s) / 2, y + (h - src.height * s) / 2, src.width * s, src.height * s);
  if (label) {
    ctx.font = "bold 13px sans-serif";
    const tw = ctx.measureText(label).width;
    ctx.fillStyle = "rgba(0,0,0,.62)"; ctx.fillRect(x + 4, y + 4, tw + 10, 19);
    ctx.fillStyle = "#fff"; ctx.fillText(label, x + 9, y + 18);
  }
}
const jpg = (path, c) => writeFileSync(path, c.toBuffer("image/jpeg", 82));

const small = (src, max = 320) => {
  const k = Math.min(1, max / Math.max(src.width, src.height));
  const c = createCanvas(Math.round(src.width * k), Math.round(src.height * k));
  c.getContext("2d").drawImage(src, 0, 0, c.width, c.height);
  return c;
};
// --sweep-only keeps its own scratch directory so it can run beside a full run.
const parts = arg("--parts") ?? join(output, arg("--sweep-only") ? "parts-sweep" : "parts");
const thumbPath = (...k) => join(parts, k.join("--").replace(/[^a-z0-9.-]+/gi, "_") + ".png");

// One theme per process: native canvas memory is released at process exit.
async function worker(theme, bundles) {
  const base = await import(pathToFileURL(join(bundles, "base.mjs")).href);
  const head = await import(pathToFileURL(join(bundles, "head.mjs")).href);
  base.setCanvasFactory(createCanvas); head.setCanvasFactory(createCanvas);
  const rows = [];
  for (const content of CONTENTS) for (const a of ASPECTS) {
    const b = await measure(base, theme, content, a, "base");
    const h = await measure(head, theme, content, a, "head");
    const sameLit = [...b.local.keys()].sort().join() === [...h.local.keys()].sort().join();
    const separation = sameLit ? compareTextSeparation(b.local, h.local) : { status: "different-text-panes" };
    writeFileSync(thumbPath(theme, content.id, a.aspect, "base"), small(b.thumb).toBuffer("image/png"));
    writeFileSync(thumbPath(theme, content.id, a.aspect, "head"), small(h.thumb).toBuffer("image/png"));
    const strip = (m) => { const { thumb, local, ...rest } = m; return rest; };
    rows.push({ theme, content: content.id, text: content.text, mode: content.mode, aspect: a.aspect,
      pixelsChanged: b.hash !== h.hash, sameCity: b.cityHash === h.cityHash, separation, base: strip(b), head: strip(h) });
  }
  // Pane size at three 16:9 stage sizes (dense CJK, whole mode).
  const sizes = [];
  for (const [w, h] of [[480, 270], [960, 540], [1920, 1080]]) {
    const m = await measure(head, theme, CONTENTS[0], { aspect: "16:9", width: w, height: h }, "size");
    sizes.push({ theme, width: w, height: h, paneMedianPx: m.paneMedianPx, separationMedian: m.separationMedian, units: m.units.map((u) => u.kind + ":" + u.fallback) });
  }
  // Firework films: every aspect, normal and reduced motion, both versions.
  const films = [];
  const content = CONTENTS.find((c) => c.id === "latin-long");
  for (const a of ASPECTS) for (const lowMotion of [false, true]) {
    films.push({ theme, aspect: a.aspect, lowMotion,
      base: await fireworkFilm(base, theme, content, a, lowMotion), head: await fireworkFilm(head, theme, content, a, lowMotion) });
  }
  const stills = {};
  for (const [side, rt] of [["base", base], ["head", head]]) {
    stills[side] = (await fireworkStills(rt, theme, ASPECTS[0])).map((st, i) => {
      writeFileSync(thumbPath(theme, "film", side, i), small(st.canvas).toBuffer("image/png"));
      return st.label;
    });
  }
  writeFileSync(join(parts, theme + ".json"), JSON.stringify({ rows, sizes, films, stills }));
}

// U16a structural sweep (no pixels). Compares the canonical mapping of
// every unit (text, kind, fallback, reason and the sorted placement records)
// plus the generated city, entry vs HEAD, and counts glyphs the entry mapper
// split across a street. "default": 40 seeds x 4 layouts x 4 aspects x
// 4 texts at the shipped 16x16 / spacing 2. "expanded": 5 matrix sizes x
// 4 letter spacings x 12 seeds x 4 layouts x 4 aspects x 4 texts of 4-7
// glyphs (multi-building runs, where a bridging path could be reached).
// Matrix sizes must be ones ShowConfig accepts (8/16/24/32/48); an invalid size is a load error and fails the run.
const canonicalUnits = (engine) => engine.units.map((u) => ({ text: u.text, kind: u.kind, fallback: u.fallback, reason: u.map.reason,
  placements: u.map.placements.map((p) => `${p.buildingId}:${p.row}:${p.col}:${p.brightness}`).sort() }));
async function sweep(bundles, name, only) {
  const spec = SWEEPS[name];
  if (!spec) throw Error("unknown sweep " + name);
  const base = await import(pathToFileURL(join(bundles, "base.mjs")).href);
  const head = await import(pathToFileURL(join(bundles, "head.mjs")).href);
  base.setCanvasFactory(createCanvas); head.setCanvasFactory(createCanvas);
  const rows = [];
  const tally = { expected: expectedSweepConfigs(spec, ASPECTS.length, quick, only), attempted: 0, configs: 0, loadErrors: 0, changedMapping: 0, changedCity: 0, changedUnits: 0, baseSplitConfigs: 0, baseSplitGlyphs: 0,
    headSplitGlyphs: 0, incompleteBase: 0, incompleteHead: 0, baseWholeHeadPerChar: 0, basePerCharHeadWhole: 0 };
  for (const size of spec.sizes) for (const spacing of spec.spacings) {
    if (only && only !== `${size}x${spacing}`) continue;
    for (let seed = 1; seed <= sweepSeedCount(spec, quick); seed++) for (const layout of SWEEP_LAYOUTS)
      for (const a of ASPECTS) for (const text of spec.texts) {
        tally.attempted++;
        const side = async (rt) => {
          const c = configFor(rt, "midnight-gold", { text, mode: "whole" }, a.aspect);
          const cfg = { ...c, seed, city: { layout, buildingCount: 18 }, typography: { ...c.typography, matrixSize: size, letterSpacing: spacing } };
          const e = new rt.CityLightEngineImpl();
          try {
            await e.load(cfg);
            const units = e.units.map((u) => { const inks = inkPerGlyph(e, u); const complete = u.map.placements.length === inks.reduce((x, y) => x + y, 0);
              return { text: u.text, complete, split: complete ? glyphsAcrossStreets(u, inks) : null }; });
            return { units, mapping: digest(JSON.stringify(canonicalUnits(e))), city: digest(JSON.stringify(e.city)) };
          } finally { e.destroy(); }
        };
        let b, h;
        try { b = await side(base); h = await side(head); } catch (err) { tally.loadErrors++; rows.push({ size, spacing, seed, layout, aspect: a.aspect, text, error: String(err) }); continue; }
        tally.configs++;
        const bs = b.units.reduce((m, u) => m + (u.split ?? 0), 0), hs = h.units.reduce((m, u) => m + (u.split ?? 0), 0);
        tally.baseSplitGlyphs += bs; tally.headSplitGlyphs += hs; if (bs) tally.baseSplitConfigs++;
        if (b.units.some((u) => !u.complete)) tally.incompleteBase++;
        if (h.units.some((u) => !u.complete)) tally.incompleteHead++;
        if (b.mapping !== h.mapping) tally.changedMapping++;
        if (b.city !== h.city) tally.changedCity++;
        if (JSON.stringify(b.units.map((u) => u.text)) !== JSON.stringify(h.units.map((u) => u.text))) tally.changedUnits++;
        if (b.units.length === 1 && h.units.length > 1) tally.baseWholeHeadPerChar++;
        if (b.units.length > 1 && h.units.length === 1) tally.basePerCharHeadWhole++;
        rows.push({ size, spacing, seed, layout, aspect: a.aspect, text,
          base: { mapping: b.mapping, city: b.city, splitGlyphs: bs, units: b.units.length },
          head: { mapping: h.mapping, city: h.city, splitGlyphs: hs, units: h.units.length } });
      }
  }
  writeFileSync(join(parts, `sweep-${name}-${only}.json`), JSON.stringify({ name, spec, summary: tally, rows }));
}

// Firework evidence with explicit denominators. A missing film or a target
// spark count mismatch is a failure, never a zero that looks like a pass.
function fireworkSummary(films) {
  const out = { expected: films.length, perSide: {}, failures: [] };
  const name = (f) => `${f.theme}|${f.aspect}|${f.lowMotion ? "reduced" : "normal"}`;
  for (const side of ["base", "head"]) {
    const measured = films.filter((f) => f[side]?.status === "measured");
    for (const f of films) if (f[side]?.status !== "measured") out.failures.push({ side, film: name(f), status: f[side]?.status ?? "absent" });
    const normal = measured.filter((f) => !f.lowMotion), reduced = measured.filter((f) => f.lowMotion);
    const regs = measured.map((f) => f[side].registration);
    const byStatus = regs.reduce((o, r) => (o[r.status] = (o[r.status] ?? 0) + 1, o), {});
    for (const f of measured) if (f[side].registration.status.startsWith("failed")) out.failures.push({ side, film: name(f), status: f[side].registration.status, detail: f[side].registration });
    const ok = regs.filter((r) => r.status === "registered");
    const max = (v) => (v.length ? Math.max(...v) : null), min = (v) => (v.length ? Math.min(...v) : null);
    const clear = normal.map((f) => f[side].clearance).filter(Boolean);
    out.perSide[side] = {
      measured: { normal: normal.length, reduced: reduced.length, of: films.length },
      maxFlashesPerSecond: { value: max(measured.map((f) => f[side].flashesPerSecond)), films: measured.length },
      normalFlashStarts: { value: normal.reduce((n, f) => n + f[side].flashStarts, 0), films: normal.length },
      reducedMotionFlashStarts: { value: reduced.reduce((n, f) => n + f[side].flashStarts, 0), films: reduced.length },
      reducedMotionRocketFrames: { value: reduced.reduce((n, f) => n + f[side].rocketFrames, 0), films: reduced.length },
      maxTileStepOutsideFlash: { value: max(normal.map((f) => f[side].maxTileStepOutsideFlash)), films: normal.length },
      registration: { byStatus, registeredFilms: ok.length, of: measured.length, dots: ok.reduce((n, r) => n + r.dots, 0),
        maxError: max(ok.map((r) => r.maxError)), minInk: min(ok.map((r) => r.minInk)), maxInk: max(ok.map((r) => r.maxInk)) },
      clearance: { films: clear.length, minTopPx: min(clear.map((c) => c.topPx)), minRoofPx: min(clear.map((c) => c.roofPx)), minSidePx: min(clear.map((c) => c.sidePx)) },
    };
  }
  return out;
}

const workerTheme = arg("--worker");
if (workerTheme === "sweep") {
  await sweep(arg("--bundles"), arg("--sweep-name"), arg("--sweep-cell"));
} else if (workerTheme) {
  await worker(workerTheme, arg("--bundles"));
} else try {
  rmSync(parts, { recursive: true, force: true });
  mkdirSync(parts, { recursive: true });
  git("worktree", "add", "--detach", baseRoot, baseSha);
  symlinkSync(join(root, "node_modules"), join(baseRoot, "node_modules"), "dir");
  await bundle(baseRoot, join(tmp, "base.mjs"));
  await bundle(root, join(tmp, "head.mjs"));
  // One process per (matrix size, letter spacing) cell: native canvas memory
  // is released late, and the whole expanded sweep in one process is killed.
  const runSweep = (name) => {
    const spec = SWEEPS[name];
    if (!spec) throw Error("unknown sweep " + name);
    const merged = { name, spec, summary: null, rows: [] };
    const failedCells = [];
    for (const size of spec.sizes) for (const spacing of spec.spacings) {
      const cell = `${size}x${spacing}`;
      execFileSync(process.execPath, [fileURLToPath(import.meta.url), "--worker", "sweep", "--sweep-name", name, "--sweep-cell", cell, "--parts", parts, "--bundles", tmp, ...(quick ? ["--quick"] : [])], { stdio: "inherit" });
      const r = JSON.parse(readFileSync(join(parts, `sweep-${name}-${cell}.json`), "utf8"));
      if (sweepHasFailures(r.summary, expectedSweepConfigs(spec, ASPECTS.length, quick, cell), r.rows.length)) failedCells.push(cell);
      merged.summary = merged.summary ? Object.fromEntries(Object.entries(merged.summary).map(([k, v]) => [k, v + r.summary[k]])) : r.summary;
      merged.rows.push(...r.rows);
    }
    merged.summary.failedCells = failedCells;
    console.log(`done: sweep ${name}`, JSON.stringify(merged.summary));
    return merged;
  };
  if (arg("--sweep-only")) {
    // Structural sweep only, e.g. --sweep-only expanded.
    const r = runSweep(arg("--sweep-only"));
    writeFileSync(join(output, `u16-sweep-${arg("--sweep-only")}.json`), JSON.stringify({ baseSha, headSha, ...r }, null, 2) + "\n");
    if (r.summary.failedCells.length || sweepHasFailures(r.summary, expectedSweepConfigs(r.spec, ASPECTS.length, quick), r.rows.length)) process.exitCode = 1;
  } else {
  for (const theme of themes) {
    execFileSync(process.execPath, [fileURLToPath(import.meta.url), "--worker", theme, "--bundles", tmp, ...(quick ? ["--quick"] : [])], { stdio: "inherit" });
    console.log("done:", theme);
  }
  const sweepResult = runSweep("default");
  const loaded = themes.map((t) => JSON.parse(readFileSync(join(parts, t + ".json"), "utf8")));
  const rows = loaded.flatMap((p) => p.rows), sizes = loaded.flatMap((p) => p.sizes), films = loaded.flatMap((p) => p.films);
  const img = (...k) => loadImage(readFileSync(thumbPath(...k)));

  // ---- evidence sheets ----
  const TW = 320, TH = 180;
  const cells1 = [];
  for (const [r, c] of CONTENTS.entries()) for (const [i, theme] of themes.entries()) {
    cells1.push([await img(theme, c.id, "16:9", "base"), i * 2 * TW, r * TH, i === 0 ? `${c.id} · entry` : "entry"]);
    cells1.push([await img(theme, c.id, "16:9", "head"), (i * 2 + 1) * TW, r * TH, r === 0 ? `${theme} · U16` : "U16"]);
  }
  jpg(join(output, "u16-acceptance-typography.jpg"), sheet(CONTENTS.length, themes.length * 2, TW, TH, (ctx) => cells1.forEach(([im, x, y, l]) => place(ctx, im, x, y, TW, TH, l))));
  const AW = 200, AH = 250, cells2 = [];
  for (const [r, c] of CONTENTS.entries()) {
    const theme = themes[r % themes.length];
    for (const [i, a] of ASPECTS.entries()) {
      cells2.push([await img(theme, c.id, a.aspect, "base"), i * 2 * AW, r * AH, `${a.aspect} entry`]);
      cells2.push([await img(theme, c.id, a.aspect, "head"), (i * 2 + 1) * AW, r * AH, `${a.aspect} U16${i === 0 ? " · " + c.id : ""}`]);
    }
  }
  jpg(join(output, "u16-acceptance-aspects.jpg"), sheet(CONTENTS.length, ASPECTS.length * 2, AW, AH, (ctx) => cells2.forEach(([im, x, y, l]) => place(ctx, im, x, y, AW, AH, l))));
  const filmThemes = quick ? themes : ["midnight-gold", "neon-future", "winter-letter"];
  const cells3 = [];
  let fr = 0;
  for (const theme of filmThemes) for (const side of ["base", "head"]) {
    const labels = loaded[themes.indexOf(theme)].stills[side];
    for (const [i, label] of labels.entries()) cells3.push([await img(theme, "film", side, i), i * TW, fr * TH, i === 0 ? `${theme} · ${side === "base" ? "entry" : "U16"} · ${label}` : label]);
    fr++;
  }
  jpg(join(output, "u16-acceptance-fireworks.jpg"), sheet(fr, 7, TW, TH, (ctx) => cells3.forEach(([im, x, y, l]) => place(ctx, im, x, y, TW, TH, l))));

  // ---- summary ----
  const H = rows.map((r) => r.head), B = rows.map((r) => r.base);
  const unitRows = (side) => side.flatMap((m) => m.units.filter((u) => u.kind === "unit"));
  const summary = {
    cases: rows.length,
    pixelsChanged: rows.filter((r) => r.pixelsChanged).length,
    cityChanged: rows.filter((r) => !r.sameCity).map((r) => `${r.theme}|${r.content}|${r.aspect}`),
    staticUnits: { base: unitRows(B).length, head: unitRows(H).length,
      incompleteBase: unitRows(B).filter((u) => !u.complete).length, incompleteHead: unitRows(H).filter((u) => !u.complete).length,
      glyphsAcrossStreetsBase: unitRows(B).reduce((s, u) => s + (u.glyphsAcrossStreets ?? 0), 0),
      glyphsAcrossStreetsHead: unitRows(H).reduce((s, u) => s + (u.glyphsAcrossStreets ?? 0), 0) },
    unitsChanged: rows.filter((r) => JSON.stringify(r.base.units.map((u) => [u.text, u.kind, u.fallback])) !== JSON.stringify(r.head.units.map((u) => [u.text, u.kind, u.fallback]))).map((r) => `${r.theme}|${r.content}|${r.aspect}`),
    fallbackNotes: { base: B.filter((m) => m.notes).length, head: H.filter((m) => m.notes).length },
    unitKinds: Object.fromEntries(["base", "head"].map((k) => [k, (k === "base" ? B : H).flatMap((m) => m.units.map((u) => u.kind + ":" + u.fallback)).reduce((o, x) => (o[x] = (o[x] ?? 0) + 1, o), {})])),
    determinism: { seek: H.filter((m) => m.seekOk).length, instance: H.filter((m) => m.instanceOk).length, export: H.filter((m) => m.exportOk).length, of: H.length },
    separation: {
      compared: rows.filter((r) => r.separation.status === "compared").length,
      failed: rows.filter((r) => r.separation.status === "compared" && !r.separation.ok).map((r) => ({ key: `${r.theme}|${r.content}|${r.aspect}`, p90Loss: r.separation.p90Loss, severe: r.separation.severe.length })),
      differentPanes: rows.filter((r) => r.separation.status === "different-text-panes").length,
      meanBackgroundDelta: (() => { const d = rows.filter((r) => r.separation.status === "compared" && r.base.backgroundMean != null).map((r) => r.head.backgroundMean - r.base.backgroundMean); return d.length ? d.reduce((s, v) => s + v, 0) / d.length : null; })(),
      meanCenterRatio: (() => { const d = rows.filter((r) => r.separation.status === "compared" && r.base.textCenterMean).map((r) => r.head.textCenterMean / r.base.textCenterMean); return d.length ? { mean: d.reduce((s, v) => s + v, 0) / d.length, min: Math.min(...d) } : null; })(),
    },
    sizes,
    fireworks: fireworkSummary(films),
  };
  summary.wholeGlyphSweep = sweepResult.summary;
  writeFileSync(join(output, "u16-acceptance.json"), JSON.stringify({ baseSha, headSha, fontFiles, summary, rows, films, sweep: sweepResult.rows }, null, 2) + "\n");
  console.log(JSON.stringify({ baseSha, headSha, summary }, null, 2));
  const fail = summary.fireworks.failures.length || summary.staticUnits.incompleteHead || summary.separation.failed.length ||
    summary.determinism.seek < summary.cases || summary.determinism.instance < summary.cases || summary.determinism.export < summary.cases ||
    summary.wholeGlyphSweep.failedCells.length || sweepHasFailures(summary.wholeGlyphSweep, expectedSweepConfigs(sweepResult.spec, ASPECTS.length, quick), sweepResult.rows.length);
  if (fail) { console.error("U16 acceptance: FAILED (see summary.fireworks.failures and the counts above)"); process.exitCode = 1; }
  }
} finally {
  try { git("worktree", "remove", "--force", baseRoot); } catch { /* already gone */ }
  rmSync(tmp, { recursive: true, force: true });
}

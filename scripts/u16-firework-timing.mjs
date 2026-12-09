// U16 acceptance follow-up: interleaved A/B/A' timing of the shots the
// five-repeat protocol flagged. Same U13a cases, profiles, quality and frame
// protocol as scripts/u13a-perf.mjs, but every round measures the U16 entry
// ("entry"), HEAD ("head") and HEAD again ("head-aa", the A/A noise control)
// in a shuffled order inside one process, and export time is split into the
// render of a fresh export engine and the PNG encode. Measurement only.
//
//   node scripts/u16-firework-timing.mjs [--baseline <ref>] [--rounds 8] [--shots a,b] [--profiles p,q]
import { build } from "esbuild";
import { createCanvas } from "@napi-rs/canvas";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, writeFileSync, readFileSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { CASES, PERF_PROFILES, configFor, timeFor } from "./u13a-cases.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const arg = (name) => { const i = process.argv.indexOf(name); return i < 0 ? undefined : process.argv[i + 1]; };
const git = (...a) => execFileSync("git", a, { cwd: root, encoding: "utf8" }).trim();
const baseSha = git("rev-parse", (arg("--baseline") ?? "5adcef4f757febc0b6b88e5c3cbbc2a9d35f08a0") + "^{commit}");
const headSha = git("rev-parse", "HEAD");
const rounds = Number(arg("--rounds") ?? 8);
const output = join(root, "test-results", "u16-firework-timing");
const SHOTS = arg("--shots")?.split(",") ?? ["neon-future-firework-hold", "minimal-noir-firework-hold", "winter-letter-firework-hold", "midnight-gold-mixed-scroll"];
const PROFILES = PERF_PROFILES.filter((p) => !arg("--profiles") || arg("--profiles").split(",").includes(p.id));
const q = (v, p) => { const s = [...v].sort((a, b) => a - b); return s[Math.max(0, Math.ceil(s.length * p) - 1)]; };

async function measure(rt, shot, profile, cfg, time) {
  const canvas = createCanvas(profile.width, profile.height);
  const engine = new rt.CityLightEngineImpl(canvas);
  const frames = [], exportRender = [], encode = [];
  try {
    await engine.load(cfg);
    engine.quality.level = 0;
    const paint = (t) => { engine.renderAt(t); canvas.getContext("2d").getImageData(0, 0, 1, 1); };
    for (let i = 0; i < 5; i++) paint(time + i * 16);
    for (let i = 0; i < 30; i++) { const s = performance.now(); paint(time + i * 16); frames.push(performance.now() - s); }
    for (let i = 0; i < 4; i++) {
      const s = performance.now();
      const c = await rt.renderFrameExportCanvas(cfg, time, profile.width, profile.height, 1, { quality: 0, reducedMotion: !!shot.lowMotion });
      const m = performance.now();
      c.toBuffer("image/png");
      const e = performance.now();
      if (i) { exportRender.push(m - s); encode.push(e - m); }
    }
  } finally { engine.destroy(); }
  return { frames, exportRender, encode };
}

if (arg("--worker")) {
  const [key, profileId] = arg("--worker").split("@");
  const tmp = arg("--tmp");
  const entry = await import(pathToFileURL(join(tmp, "base.mjs")).href);
  const head = await import(pathToFileURL(join(tmp, "head.mjs")).href);
  entry.setCanvasFactory(createCanvas); head.setCanvasFactory(createCanvas);
  const shot = CASES.find((c) => c.key === key), profile = PERF_PROFILES.find((p) => p.id === profileId);
  const cfg = configFor(entry, { ...shot, aspect: profile.width + ":" + profile.height });
  const te = new entry.CityLightEngineImpl();
  let time;
  try { await te.load(cfg); time = timeFor(te, shot); } finally { te.destroy(); }
  const variants = { entry, head, "head-aa": head };
  const acc = Object.fromEntries(Object.keys(variants).map((k) => [k, { frames: [], exportRender: [], encode: [] }]));
  let seed = 7;
  const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
  for (let r = 0; r < rounds; r++) {
    const order = Object.keys(variants).sort(() => rnd() - 0.5);
    for (const v of order) {
      const m = await measure(variants[v], shot, profile, cfg, time);
      for (const k of Object.keys(m)) acc[v][k].push(...m[k]);
      globalThis.gc?.();
    }
  }
  writeFileSync(arg("--out"), JSON.stringify({ key, profile: profileId, time, acc }));
} else {
  mkdirSync(output, { recursive: true });
  const tmp = mkdtempSync(join(tmpdir(), "skyletter-u16-timing-"));
  const baseRoot = join(tmp, "base");
  const entrySrc = 'export {CityLightEngineImpl} from "./src/engine/engine.ts";\n' +
    'export {createDefaultShowConfig} from "./src/engine/config/showConfig.ts";\n' +
    'export {setCanvasFactory} from "./src/engine/renderer/canvasFactory.ts";\n' +
    'export {renderFrameExportCanvas} from "./src/app/frameExport.ts";';
  const bundle = (source, outfile) => build({ stdin: { contents: entrySrc, resolveDir: source, sourcefile: "e.ts", loader: "ts" },
    bundle: true, format: "esm", platform: "node", target: "es2022", outfile, logLevel: "silent" });
  try {
    git("worktree", "add", "--detach", baseRoot, baseSha);
    symlinkSync(join(root, "node_modules"), join(baseRoot, "node_modules"), "dir");
    await bundle(baseRoot, join(tmp, "base.mjs"));
    await bundle(root, join(tmp, "head.mjs"));
    const rows = [];
    for (const profile of PROFILES) for (const key of SHOTS) {
      const out = join(tmp, `${key}@${profile.id}.json`);
      execFileSync(process.execPath, ["--expose-gc", fileURLToPath(import.meta.url), "--worker", `${key}@${profile.id}`, "--tmp", tmp, "--out", out, "--rounds", String(rounds), "--baseline", baseSha], { stdio: "inherit" });
      const r = JSON.parse(readFileSync(out, "utf8"));
      const stat = (v) => ({ n: v.length, p50: q(v, 0.5), p95: q(v, 0.95) });
      const s = Object.fromEntries(Object.entries(r.acc).map(([k, v]) => [k, { frame: stat(v.frames), exportRender: stat(v.exportRender), encode: stat(v.encode) }]));
      const pct = (a, b) => (b / a - 1) * 100;
      rows.push({ profile: profile.id, key, stats: s,
        headVsEntry: { frameP50: pct(s.entry.frame.p50, s.head.frame.p50), frameP95: pct(s.entry.frame.p95, s.head.frame.p95),
          exportRenderP50: pct(s.entry.exportRender.p50, s.head.exportRender.p50), encodeP50: pct(s.entry.encode.p50, s.head.encode.p50) },
        aa: { frameP50: pct(s.head.frame.p50, s["head-aa"].frame.p50), frameP95: pct(s.head.frame.p95, s["head-aa"].frame.p95),
          exportRenderP50: pct(s.head.exportRender.p50, s["head-aa"].exportRender.p50), encodeP50: pct(s.head.encode.p50, s["head-aa"].encode.p50) } });
      const f = (x) => (x >= 0 ? "+" : "") + x.toFixed(1) + "%";
      const h = rows.at(-1);
      console.log(`${profile.id} ${key}: head vs entry frame p50 ${f(h.headVsEntry.frameP50)} p95 ${f(h.headVsEntry.frameP95)} export-render p50 ${f(h.headVsEntry.exportRenderP50)} encode p50 ${f(h.headVsEntry.encodeP50)} | A/A frame p50 ${f(h.aa.frameP50)} p95 ${f(h.aa.frameP95)} export-render ${f(h.aa.exportRenderP50)} encode ${f(h.aa.encodeP50)}`);
    }
    writeFileSync(join(output, arg("--shots") || arg("--profiles") ? `u16-firework-timing-${headSha.slice(0, 7)}-focused.json` : "u16-firework-timing.json"), JSON.stringify({ baseSha, headSha, rounds, rows }, null, 2) + "\n");
  } finally {
    try { git("worktree", "remove", "--force", baseRoot); } catch { /* gone */ }
    rmSync(tmp, { recursive: true, force: true });
  }
}

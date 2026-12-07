// U14 acceptance: deterministic work comparison for the U13a perf shots.
// Counts every Canvas2D method call (by name) and pixel area of drawImage/
// fillRect per rendered frame and per export, for baseline vs HEAD, on the
// exact perf fixtures/times. Timing noise cannot affect this; identical
// counts mean a candidate adds no rendering work to those frames.
// Usage: node scripts/u14-canvas-ops.mjs --baseline <ref>
import { build } from "esbuild";
import { createCanvas } from "@napi-rs/canvas";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, writeFileSync, symlinkSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { configFor, timeFor, PERF_PROFILES, PERF_SHOTS } from "./u13a-cases.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const arg = n => { const i = process.argv.indexOf(n); return i < 0 ? undefined : process.argv[i + 1]; };
const git = (...a) => execFileSync("git", a, { cwd: root, encoding: "utf8" }).trim();
const baseSha = git("rev-parse", (arg("--baseline") ?? "origin/main") + "^{commit}"), headSha = git("rev-parse", "HEAD");
const tmp = mkdtempSync(join(tmpdir(), "skyletter-u14-ops-"));
const entry = 'export {CityLightEngineImpl} from "./src/engine/engine.ts";\nexport {setCanvasFactory} from "./src/engine/renderer/canvasFactory.ts";\nexport {createDefaultShowConfig} from "./src/engine/config/showConfig.ts";\nexport {renderFrameExportCanvas} from "./src/app/frameExport.ts";';
const bundle = (src, out) => build({ stdin: { contents: entry, resolveDir: src, sourcefile: "e.ts", loader: "ts" }, bundle: true, format: "esm", platform: "node", target: "es2022", outfile: out, logLevel: "silent" });

let counts = null;
const counted = (w, h) => {
  const c = createCanvas(w, h), get = c.getContext.bind(c);
  c.getContext = type => {
    const ctx = get(type);
    return new Proxy(ctx, { get(t, p) {
      const v = Reflect.get(t, p, t);
      if (typeof v !== "function") return v;
      return (...a) => {
        if (counts) { counts[p] = (counts[p] ?? 0) + 1;
          if (p === "drawImage") counts.drawImagePx = (counts.drawImagePx ?? 0) + Math.round((a.length >= 5 ? a[a.length - 2] * a[a.length - 1] : a[0].width * a[0].height));
          if (p === "fillRect") counts.fillRectPx = (counts.fillRectPx ?? 0) + Math.round(Math.abs(a[2] * a[3])); }
        return v.apply(t, a);
      };
    }, set(t, p, v) { return Reflect.set(t, p, v, t); } });
  };
  return c;
};
async function load(dir, name) { await bundle(dir, join(tmp, name + ".mjs")); const rt = await import(pathToFileURL(join(tmp, name + ".mjs")).href); rt.setCanvasFactory(counted); return rt; }
async function work(rt, shot, profile, cfgRt) {
  // Like the perf protocol, both sides use the baseline runtime's config.
  const cfg = configFor(cfgRt, { ...shot, aspect: profile.width + ":" + profile.height });
  const canvas = counted(profile.width, profile.height), e = new rt.CityLightEngineImpl(canvas);
  try {
    await e.load(cfg); e.quality.level = 0; const t = timeFor(e, shot);
    for (let i = 0; i < 5; i++) e.renderAt(t + i * 16);          // same warmup as the perf protocol
    counts = {}; for (let i = 0; i < 30; i++) e.renderAt(t + (i + 5) * 16); const frames = counts;
    counts = {}; await rt.renderFrameExportCanvas(cfg, t, profile.width, profile.height, 1, { quality: 0, reducedMotion: !!shot.lowMotion }); const exp = counts;
    counts = null; return { frames, export: exp };
  } finally { counts = null; e.destroy(); }
}
const dir = join(tmp, "base"); let rows = [];
try {
  git("worktree", "add", "--detach", dir, baseSha); symlinkSync(join(root, "node_modules"), join(dir, "node_modules"), "dir");
  const base = await load(dir, "base"), head = await load(root, "head");
  for (const profile of PERF_PROFILES) for (const shot of PERF_SHOTS) {
    const a = await work(base, shot, profile, base), b = await work(head, shot, profile, base);
    const same = JSON.stringify(a) === JSON.stringify(b);
    const diff = {}; for (const k of new Set([...Object.keys(a.frames), ...Object.keys(b.frames)])) if (a.frames[k] !== b.frames[k]) diff[k] = [a.frames[k] ?? 0, b.frames[k] ?? 0];
    const calls = o => Object.entries(o).filter(([k]) => !k.endsWith("Px")).reduce((s, [, v]) => s + v, 0);
    rows.push({ profile: profile.id, key: shot.key, identical: same, frameCalls: [calls(a.frames), calls(b.frames)], exportCalls: [calls(a.export), calls(b.export)], frameDiff: diff });
    console.log(profile.id, shot.key.padEnd(30), same ? "IDENTICAL work" : "DIFF " + JSON.stringify(diff), "frame calls/30", calls(a.frames), "->", calls(b.frames), "export calls", calls(a.export), "->", calls(b.export));
  }
  const out = join(root, "test-results", "u14-canvas-ops"); mkdirSync(out, { recursive: true });
  writeFileSync(join(out, "u14-canvas-ops.json"), JSON.stringify({ baseSha, headSha, rows }, null, 2) + "\n");
} finally { if (existsSync(dir)) git("worktree", "remove", "--force", dir); }

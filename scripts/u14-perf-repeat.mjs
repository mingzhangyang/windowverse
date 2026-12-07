// U14 acceptance: controlled repeats of the unchanged U13a measurement
// protocols. One hosted run takes 30 frame and 10 export samples per side, so
// a single p95 is dominated by scheduler noise (sign flips between runs are
// common). This harness changes no threshold, fixture or measurement helper:
// it runs the adjacent protocol (current scripts/u13a-perf.mjs) and the frozen
// U13a reference protocol (loaded from the pinned reference worktree) N times
// on the same host and backend, alternating order as the helpers already do,
// then adjudicates each row from all repeats together.
//
// A row is a CONFIRMED regression when BOTH
//   - the pooled p95 (all repeats' raw samples combined) is > +10%, and
//   - the median of the per-repeat p95 changes is > +10%.
// A row that alerts in some repeats but not by that rule is reported as
// "noise" together with how many repeats alerted, never silently dropped.
//
// Each repeat runs in a fresh Node process (native canvas memory from one
// full pass is otherwise retained and the host can OOM-kill a long run).
//
// Usage: node scripts/u14-perf-repeat.mjs --baseline <ref> [--repeats 5]
import { build } from "esbuild";
import { createCanvas } from "@napi-rs/canvas";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, writeFileSync, readFileSync, symlinkSync, existsSync } from "node:fs";
import { tmpdir, cpus, platform, arch, totalmem } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { benchmarkPair, percentiles } from "./u13a-perf.mjs";
import { U13A_REFERENCE_SHA, REVIEW_THRESHOLD_PCT } from "./u13a-reference.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const output = join(root, "test-results", "u14-perf-repeat");
const arg = name => { const i = process.argv.indexOf(name); return i < 0 ? undefined : process.argv[i + 1]; };
const repeats = Number(arg("--repeats") ?? 5);
if (!Number.isInteger(repeats) || repeats < 3) throw Error("--repeats must be an integer >= 3");
const git = (...args) => execFileSync("git", args, { cwd: root, encoding: "utf8" }).trim();
const baseSha = git("rev-parse", (arg("--baseline") ?? "origin/main") + "^{commit}");
const headSha = git("rev-parse", "HEAD");
const tmp = arg("--worker") ? arg("--tmp") : mkdtempSync(join(tmpdir(), "skyletter-u14-perf-"));
const entry = 'export {CityLightEngineImpl} from "./src/engine/engine.ts";\n' +
  'export {createDefaultShowConfig} from "./src/engine/config/showConfig.ts";\n' +
  'export {setCanvasFactory} from "./src/engine/renderer/canvasFactory.ts";\n' +
  'export {renderFrameExportCanvas} from "./src/app/frameExport.ts";';
const bundle = (source, outfile) => build({ stdin: { contents: entry, resolveDir: source, sourcefile: "u14-perf-entry.ts", loader: "ts" },
  bundle: true, format: "esm", platform: "node", target: "es2022", outfile, logLevel: "silent" });
const encodePNG = c => c.toBuffer("image/png");
const median = v => { const s = [...v].sort((a, b) => a - b); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const change = (a, b) => (b / a - 1) * 100;

async function load(sha, name) {
  const dir = join(tmp, name);
  try { git("cat-file", "-e", sha + "^{commit}"); } catch { git("fetch", "--no-tags", "origin", sha); }
  git("worktree", "add", "--detach", dir, sha);
  symlinkSync(join(root, "node_modules"), join(dir, "node_modules"), "dir");
  await bundle(dir, join(tmp, name + ".mjs"));
  const runtime = await import(pathToFileURL(join(tmp, name + ".mjs")).href);
  runtime.setCanvasFactory(createCanvas);
  return { dir, runtime };
}

/** Combine repeats of one protocol into per-row adjudication. */
function adjudicate(runs) {
  return runs[0].map((first, i) => {
    const rows = runs.map(r => r[i]);
    for (const r of rows) if (r.before.key !== first.before.key || r.before.profile !== first.before.profile ||
      r.before.timeMs !== first.before.timeMs) throw Error("Incomparable repeat rows: " + first.before.key);
    const pool = side => metric => percentiles(rows.flatMap(r => r[side].samples[metric])).p95;
    const pooledFrame = change(pool("before")("frames"), pool("after")("frames"));
    const pooledExport = change(pool("before")("exports"), pool("after")("exports"));
    const frameChanges = rows.map(r => r.frameP95ChangePct), exportChanges = rows.map(r => r.exportP95ChangePct);
    const medFrame = median(frameChanges), medExport = median(exportChanges);
    const over = v => v > REVIEW_THRESHOLD_PCT + 1e-9;
    const confirmed = [];
    if (over(pooledFrame) && over(medFrame)) confirmed.push("frame");
    if (over(pooledExport) && over(medExport)) confirmed.push("export");
    const alertedRepeats = rows.filter(r => over(r.frameP95ChangePct) || over(r.exportP95ChangePct)).length;
    return {
      profile: first.before.profile, key: first.before.key, timeMs: first.before.timeMs, repeats: rows.length,
      pooledP95: { frameBeforeMs: pool("before")("frames"), frameAfterMs: pool("after")("frames"),
        exportBeforeMs: pool("before")("exports"), exportAfterMs: pool("after")("exports"),
        frameChangePct: pooledFrame, exportChangePct: pooledExport },
      medianRepeatChangePct: { frame: medFrame, export: medExport },
      perRepeatChangePct: { frame: frameChanges, export: exportChanges },
      alertedRepeats, confirmed, verdict: confirmed.length ? "confirmed-regression" : alertedRepeats ? "noise" : "clean",
    };
  });
}

if (arg("--worker")) {
  // Child: one protocol pass, fresh process, results to JSON.
  const which = arg("--worker"), dir = arg("--tmp");
  const importRt = async name => { const rt = await import(pathToFileURL(join(dir, name + ".mjs")).href); rt.setCanvasFactory(createCanvas); return rt; };
  const head = await importRt("head");
  const rows = which === "adjacent"
    ? await benchmarkPair(await importRt("base"), head, createCanvas, encodePNG)
    : await (await import(pathToFileURL(join(arg("--reference-dir"), "scripts", "u13a-perf.mjs")).href))
        .benchmarkPair(await importRt("reference"), head, createCanvas, encodePNG);
  writeFileSync(arg("--out"), JSON.stringify(rows));
  process.exit(0);
}

const worktrees = [];
try {
  const base = await load(baseSha, "base"); worktrees.push(base.dir);
  const reference = await load(U13A_REFERENCE_SHA, "reference"); worktrees.push(reference.dir);
  await bundle(root, join(tmp, "head.mjs"));
  const adjacentRuns = [], fixedRuns = [];
  for (let r = 0; r < repeats; r++) {
    // Alternate which comparison runs first so neither owns the warm/thermal slot.
    const order = r % 2 ? ["fixed", "adjacent"] : ["adjacent", "fixed"];
    for (const which of order) {
      const out = join(tmp, `${which}-${r}.json`);
      execFileSync(process.execPath, ["--expose-gc", fileURLToPath(import.meta.url), "--worker", which,
        "--tmp", tmp, "--reference-dir", reference.dir, "--out", out], { stdio: "inherit" });
      (which === "adjacent" ? adjacentRuns : fixedRuns).push(JSON.parse(readFileSync(out, "utf8")));
      console.log(`repeat ${r + 1}/${repeats} ${which} done`);
    }
  }
  const adjacent = adjudicate(adjacentRuns), fixed = adjudicate(fixedRuns);
  const env = { node: process.version, platform: platform(), arch: arch(), cpu: cpus()[0]?.model, logicalCpus: cpus().length,
    ramBytes: totalmem(), backend: "@napi-rs/canvas", note: "Same host for every repeat and both viewport profiles; not physical mobile data." };
  const confirmed = [...adjacent.map(r => ({ ...r, comparison: "adjacent" })), ...fixed.map(r => ({ ...r, comparison: "fixed-u13a" }))]
    .filter(r => r.confirmed.length).map(({ comparison, profile, key, confirmed, pooledP95, medianRepeatChangePct }) =>
      ({ comparison, profile, key, confirmed, pooledP95, medianRepeatChangePct }));
  const report = { baseSha, headSha, referenceSha: U13A_REFERENCE_SHA, repeats, reviewThresholdPct: REVIEW_THRESHOLD_PCT,
    rule: "confirmed = pooled p95 > threshold AND median per-repeat p95 change > threshold", env,
    reviewRequired: confirmed.length > 0, confirmed, adjacent, fixed,
    raw: { adjacent: adjacentRuns, fixed: fixedRuns } };
  mkdirSync(output, { recursive: true });
  writeFileSync(join(output, "u14-perf-repeat.json"), JSON.stringify(report, null, 2) + "\n");
  const fmt = v => (v >= 0 ? "+" : "") + v.toFixed(1) + "%";
  const lines = ["| Comparison | Profile | Shot | Pooled frame p95 | Pooled export p95 | Median frame | Median export | Alerted repeats | Verdict |",
    "| --- | --- | --- | --- | --- | --- | --- | --- | --- |"];
  for (const [name, rows] of [["adjacent", adjacent], ["fixed U13a", fixed]])
    for (const r of rows) lines.push(`| ${name} | ${r.profile} | ${r.key} | ${fmt(r.pooledP95.frameChangePct)} | ${fmt(r.pooledP95.exportChangePct)} | ` +
      `${fmt(r.medianRepeatChangePct.frame)} | ${fmt(r.medianRepeatChangePct.export)} | ${r.alertedRepeats}/${r.repeats} | ${r.verdict} |`);
  writeFileSync(join(output, "u14-perf-repeat.md"), lines.join("\n") + "\n");
  console.log(lines.join("\n"));
  if (report.reviewRequired) console.warn("::warning::Confirmed p95 regression over repeats: " + JSON.stringify(confirmed.map(c => [c.comparison, c.profile, c.key, c.confirmed])));
  else console.log(`No confirmed >${REVIEW_THRESHOLD_PCT}% p95 regression over ${repeats} controlled repeats.`);
} finally {
  for (const dir of worktrees) if (existsSync(dir)) git("worktree", "remove", "--force", dir);
}

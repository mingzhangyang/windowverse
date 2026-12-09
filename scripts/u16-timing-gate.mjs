// U16 acceptance: re-test of the rows the five-repeat protocol confirmed,
// under the SAME measurement and the SAME p95 adjudication.
//
// Measurement: the unmodified U13a `measure()` of each protocol (30 frames
// with a 1-pixel readback; 10 end-to-end PNG exports = fresh engine, load,
// render and encode). Adjacent uses this checkout's scripts/u13a-perf.mjs and
// configs; the frozen comparison uses the pinned U13a reference checkout's own
// scripts and configs, exactly as scripts/u14-perf-repeat.mjs does.
//
// Difference from u14-perf-repeat: every round measures all five variants
// (adjacent entry, HEAD, HEAD again as an A/A control; frozen U13a reference,
// HEAD) inside one process, in a balanced order: round r rotates the variant
// list by r, odd rounds reverse it, so with 10 rounds every variant takes
// every slot twice. Each round runs in its own process; rounds are kept
// separate in the report.
//
// Adjudication (unchanged rule, 10% threshold from u13a-reference.mjs), per
// comparison and metric: confirmed = pooled p95 change > 10% AND median of the
// per-round p95 changes > 10%. p50 is reported as supplementary only.
//
//   node scripts/u16-timing-gate.mjs [--baseline <ref>] [--rounds 10] [--shots a,b] [--profiles p,q]
import { build } from "esbuild";
import { createCanvas } from "@napi-rs/canvas";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, writeFileSync, readFileSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir, cpus, platform, arch, totalmem } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { CASES, PERF_PROFILES, configFor, timeFor } from "./u13a-cases.mjs";
import { measure } from "./u13a-perf.mjs";
import { U13A_REFERENCE_SHA, REVIEW_THRESHOLD_PCT } from "./u13a-reference.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const arg = (name) => { const i = process.argv.indexOf(name); return i < 0 ? undefined : process.argv[i + 1]; };
const git = (...a) => execFileSync("git", a, { cwd: root, encoding: "utf8" }).trim();
const baseSha = git("rev-parse", (arg("--baseline") ?? "5adcef4f757febc0b6b88e5c3cbbc2a9d35f08a0") + "^{commit}");
const headSha = git("rev-parse", "HEAD");
const rounds = Number(arg("--rounds") ?? 10);
if (!Number.isInteger(rounds) || rounds < 5) throw Error("--rounds must be an integer >= 5");
// Every firework-hold row the repeat protocol confirmed at 5adcef4 -> 3f20f00
// (adjacent: Neon and Noir, both profiles; frozen: desktop Neon, mobile
// Winter), measured for both comparisons and both profiles.
const SHOTS = arg("--shots")?.split(",") ?? ["neon-future-firework-hold", "minimal-noir-firework-hold", "winter-letter-firework-hold"];
const PROFILES = PERF_PROFILES.filter((p) => !arg("--profiles") || arg("--profiles").split(",").includes(p.id));
const VARIANTS = ["adjacent-entry", "adjacent-head", "aa-head", "frozen-reference", "frozen-head"];
const COMPARISONS = [["adjacent", "adjacent-entry", "adjacent-head"], ["frozen-u13a", "frozen-reference", "frozen-head"], ["a/a", "adjacent-head", "aa-head"]];
const output = join(root, "test-results", "u16-timing-gate");
const encodePNG = (c) => c.toBuffer("image/png");
const pct = (v, p) => { const s = [...v].sort((a, b) => a - b); return s[Math.ceil(s.length * p) - 1]; };
const median = (v) => { const s = [...v].sort((a, b) => a - b); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const change = (a, b) => (b / a - 1) * 100;
const over = (v) => v > REVIEW_THRESHOLD_PCT + 1e-9;
// Balanced order: round r rotates the variant list by r; the second block of
// five rounds reverses it, so over 10 rounds each variant takes each slot twice.
const roundOrder = (r) => {
  const k = r % VARIANTS.length;
  const order = [...VARIANTS.slice(k), ...VARIANTS.slice(0, k)];
  return Math.floor(r / VARIANTS.length) % 2 ? order.reverse() : order;
};

if (arg("--worker")) {
  const [key, profileId] = arg("--worker").split("@");
  const tmp = arg("--tmp"), refDir = arg("--reference-dir");
  const load = async (name) => { const rt = await import(pathToFileURL(join(tmp, name + ".mjs")).href); rt.setCanvasFactory(createCanvas); return rt; };
  const entry = await load("base"), head = await load("head"), reference = await load("reference");
  const refCases = await import(pathToFileURL(join(refDir, "scripts", "u13a-cases.mjs")).href);
  const refPerf = await import(pathToFileURL(join(refDir, "scripts", "u13a-perf.mjs")).href);
  const profile = PERF_PROFILES.find((p) => p.id === profileId);
  // Same config/time derivation as each protocol's benchmarkPair.
  const setup = async (cases, rt) => {
    const shot = cases.CASES.find((c) => c.key === key);
    const cfg = cases.configFor(rt, { ...shot, aspect: profile.width + ":" + profile.height });
    const e = new rt.CityLightEngineImpl();
    try { await e.load(cfg); return { shot, cfg, time: cases.timeFor(e, shot) }; } finally { e.destroy(); }
  };
  const adj = await setup({ CASES, configFor, timeFor }, entry);
  const frz = await setup(refCases, reference);
  const run = {
    "adjacent-entry": () => measure(entry, adj.shot, profile, createCanvas, encodePNG, adj.cfg, adj.time),
    "adjacent-head": () => measure(head, adj.shot, profile, createCanvas, encodePNG, adj.cfg, adj.time),
    "aa-head": () => measure(head, adj.shot, profile, createCanvas, encodePNG, adj.cfg, adj.time),
    "frozen-reference": () => refPerf.measure(reference, frz.shot, profile, createCanvas, encodePNG, frz.cfg, frz.time),
    "frozen-head": () => refPerf.measure(head, frz.shot, profile, createCanvas, encodePNG, frz.cfg, frz.time),
  };
  // One round per worker process: native canvas memory is not released
  // promptly, so ten rounds of five variants in one process run out of memory.
  const r = Number(arg("--round"));
  const order = roundOrder(r);
  const round = { order, samples: {} };
  for (const v of order) {
    const m = await run[v]();
    round.samples[v] = m.samples;
    globalThis.gc?.();
  }
  writeFileSync(arg("--out"), JSON.stringify({ key, profile: profileId, adjacentTimeMs: adj.time, frozenTimeMs: frz.time, round }));
  process.exit(0);
}

function adjudicate(perRound, before, after) {
  const res = {};
  for (const metric of ["frames", "exports"]) {
    const pooled = (v) => perRound.flatMap((r) => r.samples[v][metric]);
    const roundP95 = perRound.map((r) => change(pct(r.samples[before][metric], 0.95), pct(r.samples[after][metric], 0.95)));
    const pooledP95 = change(pct(pooled(before), 0.95), pct(pooled(after), 0.95));
    const medianP95 = median(roundP95);
    res[metric] = {
      pooledP95Ms: [pct(pooled(before), 0.95), pct(pooled(after), 0.95)], pooledP95ChangePct: pooledP95,
      perRoundP95ChangePct: roundP95, medianRoundP95ChangePct: medianP95,
      alertedRounds: roundP95.filter(over).length,
      confirmed: over(pooledP95) && over(medianP95),
      supplementaryPooledP50ChangePct: change(pct(pooled(before), 0.5), pct(pooled(after), 0.5)),
    };
  }
  const confirmed = ["frames", "exports"].filter((m) => res[m].confirmed);
  return { ...res, confirmed, verdict: confirmed.length ? "confirmed-regression" : (res.frames.alertedRounds || res.exports.alertedRounds) ? "noise" : "clean" };
}

mkdirSync(output, { recursive: true });
const tmp = mkdtempSync(join(tmpdir(), "skyletter-u16-gate-"));
const entrySrc = 'export {CityLightEngineImpl} from "./src/engine/engine.ts";\n' +
  'export {createDefaultShowConfig} from "./src/engine/config/showConfig.ts";\n' +
  'export {setCanvasFactory} from "./src/engine/renderer/canvasFactory.ts";\n' +
  'export {renderFrameExportCanvas} from "./src/app/frameExport.ts";';
const bundle = (source, outfile) => build({ stdin: { contents: entrySrc, resolveDir: source, sourcefile: "gate.ts", loader: "ts" },
  bundle: true, format: "esm", platform: "node", target: "es2022", outfile, logLevel: "silent" });
const worktrees = [];
const checkout = async (sha, name) => {
  const dir = join(tmp, name);
  try { git("cat-file", "-e", sha + "^{commit}"); } catch { git("fetch", "--no-tags", "origin", sha); }
  git("worktree", "add", "--detach", dir, sha); worktrees.push(dir);
  symlinkSync(join(root, "node_modules"), join(dir, "node_modules"), "dir");
  await bundle(dir, join(tmp, name + ".mjs"));
  return dir;
};
try {
  await checkout(baseSha, "base");
  const refDir = await checkout(U13A_REFERENCE_SHA, "reference");
  await bundle(root, join(tmp, "head.mjs"));
  const rows = [];
  for (const profile of PROFILES) for (const key of SHOTS) {
    if (!CASES.some((c) => c.key === key)) throw Error("unknown shot " + key);
    const perRound = [];
    let adjacentTimeMs, frozenTimeMs;
    for (let r = 0; r < rounds; r++) {
      const out = join(tmp, `${key}@${profile.id}#${r}.json`);
      execFileSync(process.execPath, ["--expose-gc", fileURLToPath(import.meta.url), "--worker", `${key}@${profile.id}`, "--tmp", tmp,
        "--reference-dir", refDir, "--out", out, "--round", String(r), "--rounds", String(rounds), "--baseline", baseSha], { stdio: "inherit" });
      const w = JSON.parse(readFileSync(out, "utf8"));
      perRound.push(w.round); adjacentTimeMs = w.adjacentTimeMs; frozenTimeMs = w.frozenTimeMs;
    }
    const r = { perRound };
    const comparisons = Object.fromEntries(COMPARISONS.map(([name, b, a]) => [name, adjudicate(r.perRound, b, a)]));
    rows.push({ profile: profile.id, key, rounds, adjacentTimeMs, frozenTimeMs, orders: r.perRound.map((x) => x.order), comparisons, perRound: r.perRound });
    const f = (x) => (x >= 0 ? "+" : "") + x.toFixed(1) + "%";
    for (const [name, c] of Object.entries(comparisons))
      console.log(`${profile.id} ${key} ${name}: frame pooled p95 ${f(c.frames.pooledP95ChangePct)} median ${f(c.frames.medianRoundP95ChangePct)} (${c.frames.alertedRounds}/${rounds}) | export pooled p95 ${f(c.exports.pooledP95ChangePct)} median ${f(c.exports.medianRoundP95ChangePct)} (${c.exports.alertedRounds}/${rounds}) | ${c.verdict}`);
  }
  const confirmed = rows.flatMap((r) => Object.entries(r.comparisons).filter(([, c]) => c.confirmed.length).map(([name, c]) => ({ comparison: name, profile: r.profile, key: r.key, confirmed: c.confirmed })));
  const env = { node: process.version, platform: platform(), arch: arch(), cpu: cpus()[0]?.model, logicalCpus: cpus().length, ramBytes: totalmem(), backend: "@napi-rs/canvas" };
  writeFileSync(join(output, "u16-timing-gate.json"), JSON.stringify({ baseSha, headSha, referenceSha: U13A_REFERENCE_SHA, rounds,
    reviewThresholdPct: REVIEW_THRESHOLD_PCT, rule: "confirmed = pooled p95 change > threshold AND median per-round p95 change > threshold; frames and end-to-end PNG export",
    env, confirmed, rows }, null, 2) + "\n");
  const lines = ["| Comparison | Profile | Shot | Frame pooled p95 | Frame median round p95 | Export pooled p95 | Export median round p95 | Alerted rounds (frame/export) | Verdict |",
    "| --- | --- | --- | --- | --- | --- | --- | --- | --- |"];
  const f = (x) => (x >= 0 ? "+" : "") + x.toFixed(1) + "%";
  for (const r of rows) for (const [name, c] of Object.entries(r.comparisons))
    lines.push(`| ${name} | ${r.profile} | ${r.key} | ${f(c.frames.pooledP95ChangePct)} | ${f(c.frames.medianRoundP95ChangePct)} | ${f(c.exports.pooledP95ChangePct)} | ${f(c.exports.medianRoundP95ChangePct)} | ${c.frames.alertedRounds}/${c.exports.alertedRounds} of ${rounds} | ${c.verdict} |`);
  writeFileSync(join(output, "u16-timing-gate.md"), lines.join("\n") + "\n");
  console.log(lines.join("\n"));
  if (confirmed.length) console.warn("::warning::Confirmed p95 regression under the U14 rule: " + JSON.stringify(confirmed));
} finally {
  for (const dir of worktrees) try { git("worktree", "remove", "--force", dir); } catch { /* gone */ }
  rmSync(tmp, { recursive: true, force: true });
}

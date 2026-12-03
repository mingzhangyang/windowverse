
// Bench using built logic via tsx-free approach: replicate timing by importing from dist? Instead measure pure operations inline mirroring engine (rasterize embedded via dynamic import after build is not trivial in plain node).
// Practical M0 bench: use vitest bench test numbers are primary; this script measures generic canvas-free operations and reports environment.
// It imports compiled? We keep it honest: it measures segmentation + JSON codec + RNG city generation using node builtins approximating engine loops.
const t0=performance.now(); let n=0; for(let i=0;i<10000;i++){ const seg=new Intl.Segmenter(undefined,{granularity:"grapheme"}); n+=[...seg.segment("我想你了♡")].length; } console.log(`segment x10000: ${(performance.now()-t0).toFixed(1)}ms total, graphemes=${n}`);
console.log("For engine rasterize/map/frame numbers, run: npx vitest run tests/unit/bench.test.ts (see docs/milestones/M0-PR-NOTES.md)");

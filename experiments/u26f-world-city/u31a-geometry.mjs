import { MIDNIGHT_GOLD_V1 } from "../../src/engine/city/midnightGoldBlueprint.ts";
import { windowMetrics, windowScale, planWindowGrid, MARGIN_X, MARGIN_Y } from "../../src/engine/city/windowGrid.ts";
import { fitTextComposition } from "../../src/engine/city/textComposition.ts";
import { alignedRowStarts } from "../../src/engine/mapping/rows.ts";
import { horizontalScale, paneRect } from "../../src/engine/renderer/world/world.ts";
import { Camera } from "../../src/engine/renderer/world/camera.ts";
import { createTrack } from "../../src/engine/renderer/world/track.ts";
import { messagePanePairs } from "../../tests/e2e/paneContrast.ts";
import { sizes } from "./u31a-core.mjs";

// Conservative 24-row envelope, all adjacent columns, one row per facade.
// No font, selected ink, GL samples or pixel luminance used here.
const bp = MIDNIGHT_GOLD_V1;
const metrics = windowMetrics(windowScale(24));
const { composition, fill } = fitTextComposition(bp.compositions.landscape, {
  metrics, worldHeight: bp.worldHeight, matrixSize: 24, aspect: 16/9,
  runs: [{ kind: "glyph", glyphs: Array.from("我想你了", () =>
    ({ width: 24, height: 24, ink: true, dense: true })) }],
  direction: "rtl", spacing: 3, glow: .8,
});
const K = horizontalScale(composition, bp.worldHeight);
const towers = composition.skyline.filter(p => p.role === "display").map(p => {
  const grid = planWindowGrid(p.width, p.height, true, metrics);
  return { ...p, windowRows: grid.rows, windowCols: grid.cols,
    windowHeight: metrics.winH, windowGapY: metrics.gapY };
});
const starts = alignedRowStarts(towers, 24);
const world = { plane: -16*K, facades: new Map(),
  textWidth: (towers.at(-1).x + towers.at(-1).width - towers[0].x)*K };
const envelope = [], placements = [];
for (const b of towers) {
  world.facades.set(b.id, { left: b.x*K, top: b.height, z: -b.setback*K,
    ox: (MARGIN_X + metrics.winW*(1-fill)/2)*K, oy: MARGIN_Y + metrics.winH*(1-fill)/2,
    pitchX: metrics.pitchX*K, pitchY: metrics.pitchY,
    paneW: metrics.winW*fill*K, paneH: metrics.winH*fill });
  const row = starts.get(b.id);
  envelope.push(b.id+":"+row+":0", b.id+":"+(row+23)+":"+(b.windowCols-1));
  for (let col = 0; col < b.windowCols; col++)
    placements.push({ buildingId: b.id, row, col, brightness: 1 });
}
const track = createTrack(world, { openingMs: 10000, contentMs: 11852, loop: false,
  reduced: false, pane: null, limits: {portrait: bp.compositions.portrait.camera}, text: envelope });
const cam = new Camera();
function sample(width, height, ms) {
  track(cam, width/height, ms+10000);
  const rects = new Map();
  for (const p of placements) {
    const k = [p.buildingId,p.row,p.col].join(":");
    const r = paneRect(world,k);
    const a = cam.project(r.x0,r.y1,r.z,width,height);
    const b = cam.project(r.x1,r.y0,r.z,width,height);
    rects.set(k,{x:a.x,y:a.y,w:b.x-a.x,h:b.y-a.y});
  }
  const pairs = messagePanePairs(placements,rects);
  const [r,s] = rects.values();
  return {gap:s.x-r.x-r.w, pitch:s.x-r.x, count:pairs.length, missing:pairs.filter(p=>!p).length,
    absent:pairs.flatMap((p,i)=>p?[]:[i])};
}
function sweep(w,h) {
  const samples = Array.from({length:713},(_,i)=>sample(w,h,Math.min(i*1000/60,11852)));
  const {gap,pitch,count,missing}=samples[360];
  return {w,h,gap,pitch,count,missing,minGap:Math.min(...samples.map(s=>s.gap)),
    minPitch:Math.min(...samples.map(s=>s.pitch)),maxMissing:Math.max(...samples.map(s=>s.missing)),
    minMissing:Math.min(...samples.map(s=>s.missing)),
    samples:samples.length,samplesMissing:samples.filter(s=>s.missing).length,
    meanMissing:samples.reduce((a,b)=>a+b.missing,0)/samples.length};
}

export function geometry() {
  return sizes.map(size=>sweep(...size.split("x").map(Number)));
}

import { configFor, timeFor, PERF_PROFILES, PERF_SHOTS } from "./u13a-cases.mjs";

export function percentiles(samples) {
  const sorted = [...samples].sort((a,b) => a-b);
  const at = q => sorted[Math.ceil(sorted.length * q) - 1];
  return { n: sorted.length, p50: at(.5), p95: at(.95) };
}

/** End-to-end synchronous rendering plus a one-pixel readback to flush
 * deferred canvas draws. Export includes new engine, load, render and PNG
 * encoding; it deliberately excludes writing to disk/network. */
export async function measure(runtime, shot, profile, makeCanvas, encodePNG) {
  const {width,height} = profile;
  const cfg = configFor(runtime, {...shot, aspect: width + ":" + height});
  const canvas = makeCanvas(width,height);
  const engine = new runtime.CityLightEngineImpl(canvas);
  const frames = [], exports = [];
  try {
    await engine.load(cfg);
    engine.quality.level = 0;
    const time = timeFor(engine, shot);
    const paint = t => { engine.renderAt(t); canvas.getContext("2d").getImageData(0,0,1,1); };
    for (let i=0;i<5;i++) paint(time + i * 16);
    for (let i=0;i<30;i++) {
      const start = performance.now();
      paint(time + i * 16);
      frames.push(performance.now() - start);
    }
    const exportOnce = async () => {
      const result = await runtime.renderFrameExportCanvas(cfg, time, width, height, 1, {quality:0,reducedMotion:!!shot.lowMotion});
      await encodePNG(result);
    };
    await exportOnce();
    for (let i=0;i<10;i++) {
      const start = performance.now();
      await exportOnce();
      exports.push(performance.now() - start);
    }
    return { profile:profile.id, width,height, key:shot.key, seed:shot.seed, timeMs:time, quality:0,
      frameMs:percentiles(frames), exportPngMs:percentiles(exports), samples:{frames,exports} };
  } finally { engine.destroy(); }
}
export async function benchmarkPair(base, head, makeCanvas, encodePNG, profiles=PERF_PROFILES) {
  const rows=[];
  for (const profile of profiles) {
    for (const shot of PERF_SHOTS) {
      // Alternate order to reduce systematic warmup/thermal bias.
      let before, after;
      if (rows.length%2) {
        after=await measure(head,shot,profile,makeCanvas,encodePNG);
        before=await measure(base,shot,profile,makeCanvas,encodePNG);
      } else {
        before=await measure(base,shot,profile,makeCanvas,encodePNG);
        after=await measure(head,shot,profile,makeCanvas,encodePNG);
      }
      const change = (a,b) => (b/a-1)*100;
      rows.push({before,after, frameP95ChangePct:change(before.frameMs.p95,after.frameMs.p95),
        exportP95ChangePct:change(before.exportPngMs.p95,after.exportPngMs.p95)});
    }
  }
  return rows;
}

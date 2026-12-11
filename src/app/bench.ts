// U19e · Device benchmark (`?bench`, `?bench=quick`).
//
// Every WebGL2 frame cost the docs quote so far was measured on SwiftShader
// (a CPU rasterizer), which says nothing about a phone. This page measures
// the real thing: it takes over the window, draws the default show on a
// full-window stage at the device's own density (the same fitCanvasSize
// the player uses), and plays each GPU theme at each quality level with
// the adaptive scaler pinned. Per run it records:
//   - cpu: time spent in renderAt (scene upload, draw submission, the copy
//     onto the 2D stage);
//   - gpu: the GPU's own time when the browser reports it (timer query),
//     otherwise the fence lower bound the scaler sees;
//   - interval: the time between animation frames, i.e. what the viewer
//     actually gets (a slow GPU shows up here even without a timer query).
// The results stay on the page (and in `window.__bench`) with a button that
// copies them as JSON. Nothing is sent anywhere. Lazily loaded: it costs
// the first load nothing.
import { createDefaultShowConfig, type ThemeId } from "../engine/config/showConfig";
import { CityLightEngineImpl } from "../engine/engine";
import { fitCanvasSize, STAGE_DPR_CAP } from "../engine/renderer/renderer";
import { CANVAS_ONLY_THEMES, glDisabledReason, prepareGl } from "../engine/renderer/gl/glSupport";
import { THEMES } from "../engine/themes/themes";

export interface BenchRun {
  theme: string;
  quality: 0 | 1 | 2;
  backend: string;
  frames: number;
  cpu: { p50: number; p95: number };
  gpu: { p50: number; p95: number } | null;
  interval: { p50: number; p95: number };
}
export interface BenchReport {
  userAgent: string;
  gpu: string;
  dpr: number;
  css: [number, number];
  canvas: [number, number];
  glDisabled: string | null;
  runs: BenchRun[];
}

/** Nearest-rank percentile of an unsorted sample (0 for an empty one). */
export function percentile(sample: readonly number[], p: number): number {
  if (!sample.length) return 0;
  const s = [...sample].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.max(0, Math.ceil((p / 100) * s.length) - 1))]!;
}

const round = (v: number): number => Math.round(v * 10) / 10;
const stats = (s: number[]) => ({ p50: round(percentile(s, 50)), p95: round(percentile(s, 95)) });

/** The GPU's name, if the browser shares it. */
function gpuName(): string {
  try {
    const gl = document.createElement("canvas").getContext("webgl2");
    if (!gl) return "no WebGL2";
    const info = gl.getExtension("WEBGL_debug_renderer_info");
    const name = String(info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
    gl.getExtension("WEBGL_lose_context")?.loseContext();
    return name;
  } catch {
    return "unknown";
  }
}

const nextFrame = (): Promise<number> => new Promise((r) => requestAnimationFrame(r));

export async function runBench(mode: string): Promise<BenchReport> {
  const quick = mode === "quick";
  const runMs = quick ? 3000 : 5000;
  const warmMs = 600;
  const levels: (0 | 1 | 2)[] = quick ? [0] : [0, 1, 2];
  const themes = THEMES.map((t) => t.id).filter((id) => !CANVAS_ONLY_THEMES.has(id)) as ThemeId[];

  document.title = "Skyletter · bench";
  document.body.replaceChildren();
  document.body.style.cssText = "margin:0;background:#000;overflow:hidden";
  const canvas = document.createElement("canvas");
  canvas.style.cssText = "position:fixed;inset:0;width:100vw;height:100vh;display:block";
  const panel = document.createElement("pre");
  panel.style.cssText = "position:fixed;left:8px;top:8px;margin:0;padding:8px 10px;max-width:calc(100vw - 32px);max-height:calc(100vh - 32px);overflow:auto;"
    + "background:rgba(0,0,0,.72);color:#e8e8e8;font:12px/1.45 ui-monospace,monospace;border-radius:6px;white-space:pre-wrap;z-index:1";
  document.body.append(canvas, panel);

  const cssW = window.innerWidth, cssH = window.innerHeight, dpr = window.devicePixelRatio || 1;
  const fit = fitCanvasSize(cssW, cssH, dpr, STAGE_DPR_CAP);
  canvas.width = fit.width;
  canvas.height = fit.height;
  const report: BenchReport = {
    userAgent: navigator.userAgent, gpu: gpuName(), dpr, css: [cssW, cssH], canvas: [fit.width, fit.height],
    glDisabled: null, runs: [],
  };
  const head = `${report.gpu}\n${cssW}×${cssH} css · dpr ${dpr} · stage ${fit.width}×${fit.height}\n`;
  const table = () => report.runs.map((r) =>
    `${r.theme.padEnd(14)} q${r.quality} ${r.backend.padEnd(8)} cpu ${r.cpu.p50}/${r.cpu.p95}`
    + ` gpu ${r.gpu ? `${r.gpu.p50}/${r.gpu.p95}` : "–"} frame ${r.interval.p50}/${r.interval.p95} ms (p50/p95)`).join("\n");

  const engine = new CityLightEngineImpl(canvas, true);
  for (const theme of themes) {
    await prepareGl(theme);
    const cfg = { ...createDefaultShowConfig(), theme };
    await engine.load(cfg);
    for (const quality of levels) {
      panel.textContent = `${head}\nrunning ${theme} q${quality}…\n\n${table()}`;
      const cpu: number[] = [], gpu: number[] = [], interval: number[] = [];
      let frames = 0;
      let last = await nextFrame();
      const start = last;
      engine.seek(engine.openingMs + 2000);
      engine.play();
      for (;;) {
        const t = await nextFrame();
        engine.quality.level = quality;
        const t0 = performance.now();
        engine.renderAt(engine.elapsedMs);
        const ms = performance.now() - t0;
        engine.noteFrameDuration(ms);
        engine.quality.level = quality;
        if (t - start > warmMs) {
          cpu.push(ms);
          interval.push(t - last);
          const g = engine.gpuFrameMs;
          if (g > 0) gpu.push(g);
          frames++;
        }
        last = t;
        if (t - start > warmMs + runMs) break;
      }
      engine.pause();
      report.runs.push({
        theme, quality, backend: engine.rendererBackend, frames,
        cpu: stats(cpu), gpu: gpu.length ? stats(gpu) : null, interval: stats(interval),
      });
    }
  }
  engine.destroy();
  report.glDisabled = glDisabledReason();

  const json = JSON.stringify(report, null, 2);
  panel.textContent = `${head}${report.glDisabled ? `WebGL2 off: ${report.glDisabled}\n` : ""}\n${table()}\n\n`;
  const copy = document.createElement("button");
  copy.textContent = "Copy JSON · 复制结果";
  copy.style.cssText = "font:inherit;padding:4px 10px;margin-top:4px";
  copy.onclick = () => {
    void navigator.clipboard?.writeText(json).then(() => { copy.textContent = "Copied · 已复制"; }, () => { copy.textContent = "Copy failed: select the text below"; });
  };
  const raw = document.createElement("pre");
  raw.textContent = json;
  raw.style.cssText = "white-space:pre-wrap;user-select:all;opacity:.75";
  panel.append(copy, raw);
  (window as unknown as { __bench: BenchReport }).__bench = report;
  return report;
}

// U19b · Light-first prototype — browser entry.
//
// ONE engine drives both renderers: the production Canvas 2D renderer draws
// into its own canvas through renderAt(t), and the light-first renderer
// draws the very same FrameResult (same city, same letters, same pixels)
// into a WebGL2 canvas. Used headless by run.mjs and interactively by
// index.html (theme, time, play, wipe between the two).
import { CityLightEngineImpl } from "../../src/engine/engine";
import { createDefaultShowConfig, type ShowConfig, type ThemeId } from "../../src/engine/config/showConfig";
import { THEMES } from "../../src/engine/themes/themes";
import { LightFirstRenderer } from "./lightFirstRenderer";

export function compareConfig(theme: ThemeId, text = "我想你了"): ShowConfig {
  const base = createDefaultShowConfig();
  return {
    ...base,
    theme,
    scenes: [{ text }],
    // A fixed camera: the prototype has no camera moves yet, and both sides
    // must frame the same pixels.
    camera: { mode: "fixed" },
    playback: { ...base.playback, mode: "whole", loop: true, enter: "fade-in", hold: "static", exit: "fade" },
  };
}

interface Pair { engine: CityLightEngineImpl; current: HTMLCanvasElement; proto: HTMLCanvasElement; lf: LightFirstRenderer }

async function makePair(theme: ThemeId, W: number, H: number, text?: string): Promise<Pair> {
  const current = Object.assign(document.createElement("canvas"), { width: W, height: H });
  const proto = Object.assign(document.createElement("canvas"), { width: W, height: H });
  const engine = new CityLightEngineImpl(current as never, true);
  await engine.load(compareConfig(theme, text));
  return { engine, current, proto, lf: new LightFirstRenderer(proto) };
}

function drawBoth(p: Pair, t: number): { currentMs: number; protoMs: number } {
  const t0 = performance.now();
  p.engine.renderAt(t);
  const t1 = performance.now();
  const { frame } = p.engine.frameAt(t);
  p.lf.render(p.engine.city!, frame, p.engine.theme, t);
  // read one pixel back: the only portable way to wait for the GPU
  p.lf.gl.readPixels(0, 0, 1, 1, p.lf.gl.RGBA, p.lf.gl.UNSIGNED_BYTE, new Uint8Array(4));
  const t2 = performance.now();
  return { currentMs: t1 - t0, protoMs: t2 - t1 };
}

declare global {
  interface Window {
    renderPair: (theme: ThemeId, t: number, W: number, H: number) => Promise<unknown>;
    composeSheet: (rows: { label: string; current: string; proto: string }[], crops: { label: string; current: string; proto: string; x: number; y: number; w: number; h: number }[], cell: { w: number; h: number }) => Promise<string>;
  }
}

window.renderPair = async (theme, t, W, H) => {
  const p = await makePair(theme, W, H);
  drawBoth(p, t); // warm caches and shader compilation
  const times = drawBoth(p, t);
  const out = { current: p.current.toDataURL("image/png"), proto: p.proto.toDataURL("image/png"), ...times, stats: p.lf.stats };
  p.engine.destroy();
  return out;
};

async function img(src: string): Promise<HTMLImageElement> {
  const i = new Image();
  i.src = src;
  await i.decode();
  return i;
}

window.composeSheet = async (rows, crops, cell) => {
  const pad = 8, head = 34, n = rows.length + crops.length;
  const c = Object.assign(document.createElement("canvas"), { width: pad + 2 * (cell.w + pad), height: head + n * (cell.h + pad) + pad });
  const g = c.getContext("2d")!;
  g.fillStyle = "#0e0e12"; g.fillRect(0, 0, c.width, c.height);
  g.font = "18px sans-serif"; g.fillStyle = "#dcdcdc";
  g.fillText("现有渲染器 · current (Canvas 2D)", pad + 6, 24);
  g.fillText("从头设计 · light-first prototype (WebGL2 HDR)", 2 * pad + cell.w + 6, 24);
  let y = head;
  for (const r of rows) {
    g.drawImage(await img(r.current), pad, y, cell.w, cell.h);
    g.drawImage(await img(r.proto), 2 * pad + cell.w, y, cell.w, cell.h);
    g.fillStyle = "rgba(0,0,0,0.45)"; g.fillRect(pad, y + cell.h - 30, 190, 30);
    g.fillStyle = "#d0d0d0"; g.fillText(r.label, pad + 8, y + cell.h - 9);
    y += cell.h + pad;
  }
  for (const crop of crops) {
    for (const [k, src] of [[0, crop.current], [1, crop.proto]] as const) {
      g.drawImage(await img(src), crop.x, crop.y, crop.w, crop.h, pad + k * (cell.w + pad), y, cell.w, cell.h);
    }
    g.fillStyle = "rgba(0,0,0,0.45)"; g.fillRect(pad, y + cell.h - 30, 330, 30);
    g.fillStyle = "#d0d0d0"; g.fillText(crop.label, pad + 8, y + cell.h - 9);
    y += cell.h + pad;
  }
  return c.toDataURL("image/jpeg", 0.86);
};

// ------------------------------------------------------------ viewer
async function viewer(root: HTMLElement): Promise<void> {
  const W = 1600, H = 900;
  root.innerHTML = `
    <div class="bar">
      <select id="theme">${THEMES.filter((t) => t.id !== "painted-night" && t.id !== "starry-night")
        .map((t) => `<option value="${t.id}">${t.nameZh} · ${t.nameEn}</option>`).join("")}</select>
      <button id="play">▶ 播放</button>
      <label>时间 <input id="time" type="range" min="0" max="12000" step="10" value="4000"></label>
      <label>对比 <input id="wipe" type="range" min="0" max="100" value="50"></label>
      <span id="info"></span>
    </div>
    <div class="stage" id="stage"></div>`;
  const stage = root.querySelector<HTMLElement>("#stage")!;
  const sel = root.querySelector<HTMLSelectElement>("#theme")!;
  const time = root.querySelector<HTMLInputElement>("#time")!;
  const wipe = root.querySelector<HTMLInputElement>("#wipe")!;
  const play = root.querySelector<HTMLButtonElement>("#play")!;
  const info = root.querySelector<HTMLElement>("#info")!;
  let pair: Pair | null = null;
  let playing = false, startAt = 0, startT = 0;
  const show = () => {
    if (!pair) return;
    const r = drawBoth(pair, Number(time.value));
    info.textContent = `2D ${r.currentMs.toFixed(1)} ms · WebGL2 ${r.protoMs.toFixed(1)} ms`;
    pair.proto.style.clipPath = `inset(0 0 0 ${wipe.value}%)`;
  };
  const load = async () => {
    pair?.engine.destroy();
    pair = await makePair(sel.value as ThemeId, W, H);
    stage.replaceChildren(pair.current, pair.proto);
    show();
  };
  sel.onchange = load;
  time.oninput = show;
  wipe.oninput = show;
  play.onclick = () => {
    playing = !playing;
    play.textContent = playing ? "❚❚ 暂停" : "▶ 播放";
    startAt = performance.now(); startT = Number(time.value);
    const tick = () => {
      if (!playing) return;
      time.value = String((startT + performance.now() - startAt) % 12000);
      show();
      requestAnimationFrame(tick);
    };
    tick();
  };
  await load();
}

const root = document.getElementById("viewer");
if (root) void viewer(root);

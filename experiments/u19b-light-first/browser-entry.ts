// U19b/U19c · Light-first renderer — comparison harness (browser entry).
//
// Two engines load the same show; one draws with Canvas 2D, the other with
// the light-first WebGL2 backend (src/engine/renderer/gl), switched by the
// page-level renderer preference around each call. Same city, same
// letters, same pixels. Used headless by run.mjs and interactively by
// index.html (theme, time, play, wipe between the two).
import { CityLightEngineImpl } from "../../src/engine/engine";
import { createDefaultShowConfig, type ShowConfig, type ThemeId } from "../../src/engine/config/showConfig";
import { THEMES } from "../../src/engine/themes/themes";
import { setRendererPreference, glDisabledReason } from "../../src/engine/renderer/gl/glSupport";

import { computeSceneGeometry } from "../../src/engine/renderer/sceneGeometry";
import { messagePanePairs } from "../../tests/e2e/paneContrast";

export interface CompareOptions {
  /** Opt in to geometry samples for the fixed whole-letter visual gate. */
  sampleMessagePanes?: boolean;
  text?: string;
  camera?: string;
  weather?: { kind: string; intensity: number };
  mode?: ShowConfig["playback"]["mode"];
  /** "word": Latin words lit whole; past 8 letters they become fireworks */
  latinUnits?: "word" | "letter";
}

export function compareConfig(theme: ThemeId, o: CompareOptions = {}): ShowConfig {
  const base = createDefaultShowConfig();
  return {
    ...base,
    theme,
    scenes: [{ text: o.text ?? "我想你了" }],
    camera: { mode: o.camera ?? "fixed" },
    weather: o.weather ?? base.weather,
    playback: { ...base.playback, mode: o.mode ?? "whole", loop: true, enter: "fade-in", hold: "static", exit: "fade", ...(o.latinUnits ? { latinUnits: o.latinUnits } : {}) },
  };
}

interface Pair { a: CityLightEngineImpl; b: CityLightEngineImpl; current: HTMLCanvasElement; proto: HTMLCanvasElement }

async function makePair(theme: ThemeId, W: number, H: number, o: CompareOptions = {}): Promise<Pair> {
  const current = Object.assign(document.createElement("canvas"), { width: W, height: H });
  const proto = Object.assign(document.createElement("canvas"), { width: W, height: H });
  const a = new CityLightEngineImpl(current as never, true);
  const b = new CityLightEngineImpl(proto as never, true);
  setRendererPreference("canvas2d");
  await a.load(compareConfig(theme, o));
  // "webgl" insists on the GPU path even on SwiftShader (headless).
  setRendererPreference("webgl");
  await b.load(compareConfig(theme, o));
  return { a, b, current, proto };
}

function drawBoth(p: Pair, t: number): { currentMs: number; protoMs: number } {
  const sync = (c: HTMLCanvasElement) => c.getContext("2d")!.getImageData(0, 0, 1, 1);
  setRendererPreference("canvas2d");
  const t0 = performance.now();
  p.a.renderAt(t);
  sync(p.current);
  const t1 = performance.now();
  setRendererPreference("webgl");
  p.b.renderAt(t);
  sync(p.proto);
  const t2 = performance.now();
  return { currentMs: t1 - t0, protoMs: t2 - t1 };
}

declare global {
  interface Window {
    renderPair: (theme: ThemeId, t: number, W: number, H: number, o?: CompareOptions) => Promise<unknown>;
    composeSheet: (rows: { label: string; current: string; proto: string }[], crops: { label: string; current: string; proto: string; x: number; y: number; w: number; h: number }[], cell: { w: number; h: number }) => Promise<string>;
  }
}

window.renderPair = async (theme, t, W, H, o) => {
  const p = await makePair(theme, W, H, o);
  drawBoth(p, t); // warm caches
  const times = drawBoth(p, t);
  // Select samples from the authored mapping and facade geometry of the
  // reference engine, not the GPU image or its lit-window state.
  const unit = o?.sampleMessagePanes ? p.a.frameAt(t).unit : undefined;
  const cameraClamped = (p.b as any).renderer?.lastCameraClamp?.clamped;
  const messagePairs = o?.sampleMessagePanes
    ? p.a.city && unit?.kind === "unit" && (o.camera ?? "fixed") === "fixed" && !cameraClamped
      ? messagePanePairs(unit.map.placements, computeSceneGeometry(p.a.city, W, H, p.a.theme).winGeom)
      : []
    : null;
  const out = {
    messagePairs,
    current: p.current.toDataURL("image/png"), proto: p.proto.toDataURL("image/png"), ...times,
    backends: [p.a.rendererBackend, p.b.rendererBackend], disabled: glDisabledReason(),
    glStats: (p.b as any).renderer?.glScene?.stats ?? null,
  };
  p.a.destroy(); p.b.destroy();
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
  g.fillText("光优先渲染器 · light-first (WebGL2 HDR)", 2 * pad + cell.w + 6, 24);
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
    pair?.a.destroy(); pair?.b.destroy();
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

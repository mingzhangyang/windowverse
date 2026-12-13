import { CityLightEngineImpl, messageClearance } from "../../src/engine/engine";
import { createDefaultShowConfig } from "../../src/engine/config/showConfig";
import { CanvasRenderer, PARALLAX } from "../../src/engine/renderer/renderer";
import { layerTransform } from "../../src/engine/renderer/camera";
import { glDisabledReason, prepareGl, setRendererPreference } from "../../src/engine/renderer/gl/glSupport";
import { computeSceneGeometry } from "../../src/engine/renderer/sceneGeometry";
import { messagePanePairs } from "../../tests/e2e/paneContrast";
import { createCity, defaults, type Effects } from "./city";

const status = document.querySelector("small")!;
const params = new URLSearchParams(location.search);
const height = params.get("hd") === "1" ? 1080 : 720;
const width = height * 16 / 9;
const engine = new CityLightEngineImpl(undefined, true);
const config = createDefaultShowConfig();
config.scenes = [{ text: "我想你了" }];
config.camera.mode = params.get("camera") === "pan" ? "pan" : "fixed";
Object.assign(config.playback, { mode: "whole", enter: "fade-in", hold: "static", exit: "fade" });
const fx = { ...defaults };
const view = document.querySelector("select")!;
const slider = document.querySelector<HTMLInputElement>("#time")!;
const play = document.querySelector("button")!;
document.querySelector<HTMLButtonElement>("#full")!.onclick = () => document.querySelector("main")!.requestFullscreen();
const labels = ["Canvas 2D", "生产 WebGL2", "U26"];
const stages = labels.map(label => {
  const figure = document.createElement("figure");
  const canvas = Object.assign(document.createElement("canvas"), { width, height });
  figure.append(label, canvas);
  document.querySelector("main")!.append(figure);
  return canvas;
});

async function init() {
  setRendererPreference("webgl");
  await Promise.all([engine.load(config), prepareGl(config.theme)]);
  const city = engine.city!;
  const geom = computeSceneGeometry(city, width, height, engine.theme);
  const clearTopRows = messageClearance(city, engine.units);
  const references = stages.slice(0,2).map(c => new CanvasRenderer(c));
  const canvas = stages[2]!;
  const gl = canvas.getContext("webgl2", { alpha:false, antialias:false, preserveDrawingBuffer:true });
  const debug = gl?.getExtension("WEBGL_debug_renderer_info");
  const gpu = debug ? gl!.getParameter(debug.UNMASKED_RENDERER_WEBGL) : "unknown";
  const prototype = () => gl && !gl.isContextLost() ? createCity(gl, city, geom, clearTopRows) : null;
  let scene = prototype();
  const backends = ["", "", ""];
  let playing = false;

  // Standalone seven-second take. The letter follows its own show clock
  // while water, traffic and clouds keep real time. The reference run
  // always uses the engine clock and production camera without retiming.
  const shotLength = 7000;
  function render(ms: number, selection = view.value) {
    const film = selection === "film";
    const t = Math.min(1, Math.max(0, ms / shotLength));
    const travel = t*t*(3-2*t);
    const showTime = film ? 1500 + 3840*t : ms;
    const { frame, unit } = engine.frameAt(showTime);
    const camera = engine.cameraAtTime(ms);
    const opts = { camera, timeMs: ms, theme: config.theme, quality: 0 as const, clearTopRows,
      weather: engine.effectiveWeather, bloom: engine.theme.post.bloom * (.35 + .65 * config.lighting.glow) };
    const show = (i: number) => selection === "all" || selection === String(i) || (film && i===2);
    references.forEach((ref, i) => {
      if (!show(i)) return;
      setRendererPreference(i ? "webgl" : "canvas2d");
      ref.renderFrame(city, frame, opts);
      backends[i] = ref.backend;
    });
    const clamp = selection === "all" ? references[0]!.lastCameraClamp : null;
    if (show(2)) {
      const lens = film
        ? { s: 1.083-.066*travel, tx: width*(.036-.05*travel), ty: 0 }
        : layerTransform(clamp?.effective ?? camera, PARALLAX.display, width, height);
      scene?.draw(frame, lens, ms, fx);
      backends[2] = scene ? "webgl2" : "不可用";
    }
    stages.forEach((c,i) => c.parentElement!.hidden = !show(i));
    status.textContent = [film ? "短片" : config.camera.mode, ...labels.map((l,i) => show(i) ? l+" · "+backends[i] : ""),
      glDisabledReason(), gpu].filter(Boolean).join("　/　");
    document.querySelector("output")!.value = ms+" ms";
    return { frame, unit, clamp };
  }

  function redraw() { render(+slider.value); }
  canvas.addEventListener("webglcontextlost", e => {
    e.preventDefault();
    playing = false;
    play.textContent = "播放";
    scene = null;
    status.textContent = "U26 WebGL2 上下文丢失";
  });
  canvas.addEventListener("webglcontextrestored", () => { scene = prototype(); redraw(); });
  const names: Record<keyof Effects, string> = {
    interior:"室内层次", glass:"玻璃反射", spill:"墙面溢光", waves:"水波",
    exposure:"曝光", focus:"景深", bloom:"多尺度光晕",
  };
  for (const key of Object.keys(names) as (keyof Effects)[]) {
    const label = document.createElement("label");
    const input = Object.assign(document.createElement("input"), { type:"checkbox", checked:fx[key], id:key });
    input.onchange = () => { fx[key] = input.checked; redraw(); };
    label.append(input, names[key]);
    document.querySelector("section")!.append(label);
  }
  const duration = () => view.value === "film" ? shotLength : Math.max(4000, engine.durationMs);
  slider.max = String(duration());
  slider.oninput = redraw;
  view.onchange = () => {
    slider.max = String(duration());
    slider.value = view.value === "film" ? "0" : "4000";
    redraw();
  };
  let last = 0, animation = 0;
  function tick(now: number) {
    if (!playing) return;
    slider.value = String(Math.round((+slider.value + now - last) % +slider.max));
    last = now;
    redraw();
    animation = requestAnimationFrame(tick);
  }
  play.onclick = () => {
    playing = !playing;
    play.textContent = playing ? "暂停" : "播放";
    cancelAnimationFrame(animation);
    if (playing) { last = performance.now(); animation = requestAnimationFrame(tick); }
  };
  redraw();
  Object.assign(window, { u26: {
    config, gpu, fx, backends, render, font: engine.fontStatus,
    stats: () => ({ windows: scene?.windows, bytes: scene?.bufferBytes, error: gl?.getError() }),
    async switchScenes() {
      if (!gl || !scene) throw Error("U26 unavailable");
      const alt = new CityLightEngineImpl(undefined, true);
      await alt.load({ ...config, seed: config.seed + 1 });
      const other = alt.city!;
      const geometry = computeSceneGeometry(other, width, height, alt.theme);
      const stats = [];
      for (let i = 0; i < 5; i++) {
        scene.destroy();
        const temp = createCity(gl, other, geometry, messageClearance(other, alt.units));
        temp.draw(alt.frameAt(4000).frame, layerTransform(alt.cameraAtTime(4000), PARALLAX.display, width, height), 4000, fx);
        temp.destroy();
        scene = createCity(gl, city, geom, clearTopRows);
        render(4000, "2");
        stats.push([temp.bufferBytes, scene.bufferBytes]);
      }
      alt.destroy();
      return stats;
    },
    sample() {
      const { unit, frame, clamp } = render(4000,"all");
      if (config.camera.mode !== "fixed" || clamp?.clamped || unit?.kind !== "unit" || !frame.textCount) {
        throw Error("Expected unclamped fixed letter at 4000 ms");
      }
      return { pairs: messagePanePairs(unit.map.placements, geom.winGeom), images: stages.map(c => c.toDataURL()) };
    },
  } });
}
init().catch(e => { status.textContent = String(e); console.error(e); });

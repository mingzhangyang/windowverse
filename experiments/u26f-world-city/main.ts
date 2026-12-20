import { CityLightEngineImpl } from "../../src/engine/engine";
import { prepareGl, setRendererPreference } from "../../src/engine/renderer/gl/glSupport";
import { FILM_MS, type View } from "./camera";
import { createRenderer, type WorldRenderer } from "./renderer";
import { ASPECTS, canvasSize, quayShow, type AspectId } from "./show";
import { worldConfig } from "./world";

type Mode = View | "reference";
const main = document.querySelector("main")!;
const canvas = document.querySelector<HTMLCanvasElement>("#city")!;
const status = document.querySelector("p")!;
const slider = document.querySelector("input")!;
const output = document.querySelector("output")!;
const play = document.querySelector<HTMLButtonElement>("#play")!;
const params = new URLSearchParams(location.search);
const short = Math.min(1440, Math.max(360, Math.round(Number(params.get("height")) || 720)));

async function init() {
  // One world city for every frame shape: built once, at 16:9.
  const engine = new CityLightEngineImpl(undefined, true);
  await engine.load(worldConfig(quayShow()));
  const city = engine.city!;
  /** Production WebGL2 on the same blueprint, one engine per frame shape. */
  const references = new Map<AspectId, { engine: CityLightEngineImpl; canvas: HTMLCanvasElement }>();
  async function reference(aspect: AspectId) {
    let ref = references.get(aspect);
    if (!ref) {
      const [w, h] = canvasSize(aspect, short);
      const c = Object.assign(document.createElement("canvas"), { width: w, height: h, id: "ref" });
      const e = new CityLightEngineImpl(c, true);
      await e.load(quayShow(aspect));
      references.set(aspect, ref = { engine: e, canvas: c });
    }
    return ref;
  }
  let aspect: AspectId = ASPECTS[params.get("aspect") as AspectId] ? params.get("aspect") as AspectId : "16:9";
  let mode: Mode = params.get("view") === "fixed" ? "fixed" : "film";
  let world: WorldRenderer | null = null;
  let lost = false, clock = 0, request = 0;
  function build() {
    world?.destroy();
    const [w, h] = canvasSize(aspect, short);
    canvas.width = w; canvas.height = h;
    canvas.style.aspectRatio = `${w}/${h}`;
    world = createRenderer(canvas);
    world.setCity(city);
  }
  build();

  function draw(ms: number, view: Mode = mode) {
    if (lost) throw Error("上下文丢失");
    const sample = engine.frameAt(ms);
    if (view === "reference") {
      const ref = references.get(aspect);
      if (!ref) throw Error("参照未就绪");
      ref.engine.quality.level = 0;
      ref.engine.renderAt(ms);
      return ref.engine.frameAt(ms);
    }
    world!.draw(sample.frame, ms, view);
    return sample;
  }
  function refresh() {
    if (lost) return;
    const ms = +slider.value;
    draw(ms);
    output.value = (ms / 1000).toFixed(2) + " s";
    const ref = references.get(aspect);
    const { instances, panes, draws } = world!.stats;
    status.textContent = mode === "reference"
      ? `${aspect} · ${ref?.engine.rendererBackend === "webgl2" ? "生产 WebGL2" : "生产路径已回退 Canvas 2D"}（该画幅的蓝图构图）`
      : `${aspect} · ${canvas.width} × ${canvas.height}　·　${instances} 个实体　·　${panes} 扇窗　·　${draws} 次绘制`;
  }
  function stop() { cancelAnimationFrame(clock); clock = 0; play.textContent = "播放"; }
  play.onclick = () => {
    if (lost || clock) { stop(); return; }
    if (+slider.value >= FILM_MS) slider.value = "0";
    const start = performance.now() - Number(slider.value);
    play.textContent = "暂停";
    const step = (now: number) => {
      slider.value = String(Math.min(FILM_MS, now - start)); refresh();
      if (+slider.value >= FILM_MS) stop();
      else clock = requestAnimationFrame(step);
    };
    clock = requestAnimationFrame(step);
  };
  slider.oninput = () => { stop(); refresh(); };

  function press(attr: string, value: string) {
    for (const b of document.querySelectorAll<HTMLButtonElement>(`[${attr}]`)) b.setAttribute("aria-pressed", String(b.getAttribute(attr) === value));
  }
  async function show(nextAspect: AspectId, nextMode: Mode) {
    stop();
    const id = ++request;
    if (nextMode === "reference") {
      setRendererPreference("webgl");
      await prepareGl("midnight-gold");
      await reference(nextAspect);
      if (id !== request || lost) return;
    }
    if (nextAspect !== aspect) { aspect = nextAspect; build(); }
    mode = nextMode;
    press("data-view", mode); press("data-aspect", aspect);
    const ref = references.get(aspect);
    main.replaceChildren(mode === "reference" && ref ? ref.canvas : canvas);
    if (ref) ref.canvas.style.aspectRatio = canvas.style.aspectRatio;
    refresh();
  }
  for (const b of document.querySelectorAll<HTMLButtonElement>("[data-view]")) b.onclick = () => void show(aspect, b.dataset.view as Mode);
  for (const b of document.querySelectorAll<HTMLButtonElement>("[data-aspect]")) b.onclick = () => void show(b.dataset.aspect as AspectId, mode);
  document.querySelector<HTMLButtonElement>("#full")!.onclick = () => void main.requestFullscreen();
  canvas.addEventListener("webglcontextlost", (e) => {
    e.preventDefault(); ++request; stop(); lost = true; world?.destroy(); world = null;
    status.textContent = "上下文丢失，等待恢复…";
  });
  canvas.addEventListener("webglcontextrestored", () => {
    world = createRenderer(canvas); world.setCity(city); lost = false; refresh();
  });
  await show(aspect, mode);
  Object.assign(window, {
    u26f: {
      draw, show, reference, canvas, city, engine,
      get aspect() { return aspect; }, get world() { return world; }, get lost() { return lost; },
    },
  });
}
init().catch((e) => { status.textContent = String(e); console.error(e); });

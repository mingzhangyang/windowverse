import { CityLightEngineImpl } from "../../src/engine/engine";
import { prepareGl, setRendererPreference } from "../../src/engine/renderer/gl/glSupport";
import type { City } from "../../src/engine/city/city";
import { FILM_MS, type View } from "../../src/engine/renderer/world/camera";
import { createRenderer, type Shot, type WorldRenderer } from "../../src/engine/renderer/world/renderer";
import { BLUEPRINT_THEMES } from "../../src/engine/city/city";
import { blueprintFor } from "../../src/engine/city/blueprints";
import { ASPECTS, LAYOUTS, canvasSize, letterShow, quayShow, type AspectId, type LayoutKey } from "./show";
import { createTrack, scriptFrom, type Track } from "../../src/engine/renderer/world/track";
import { slidePage } from "../../src/engine/renderer/world/slide";
import { buildWorld, worldConfig } from "../../src/engine/renderer/world/world";

/** film / fixed / reference: the 15 s comparison shot (U26f phase 1).
 *  show / show-reference: the U28b letter on its camera track (phase 2). */
type Mode = View | "reference" | "show" | "show-reference";
const main = document.querySelector("main")!;
const canvas = document.querySelector<HTMLCanvasElement>("#city")!;
const status = document.querySelector("p")!;
const slider = document.querySelector("input")!;
const output = document.querySelector("output")!;
const play = document.querySelector<HTMLButtonElement>("#play")!;
const calm = document.querySelector<HTMLButtonElement>("#calm")!;
const params = new URLSearchParams(location.search);
const short = Math.min(1440, Math.max(360, Math.round(Number(params.get("height")) || 720)));
/** `?layout=gold|winter|harbor|neon|noir|moon`: which blueprint city to show. */
const layoutKey: LayoutKey = Object.hasOwn(LAYOUTS, params.get("layout") ?? "") ? params.get("layout") as LayoutKey : "gold";
const layout = LAYOUTS[layoutKey];
const MODES: readonly Mode[] = ["film", "fixed", "reference", "show", "show-reference"];
const isLetter = (m: Mode) => m === "show" || m === "show-reference";
const isReference = (m: Mode) => m === "reference" || m === "show-reference";

async function init() {
  // One world city for every frame shape: built once, at 16:9.
  const engine = new CityLightEngineImpl(undefined, true);
  await engine.load(worldConfig(quayShow("16:9", 0, layout)));
  const city = engine.city!;
  let reduced = params.get("calm") === "1";
  /** The letter on the presentation clock, in the same world city. */
  const letters = new Map<string, { engine: CityLightEngineImpl; track: Track }>();
  async function letter(low = reduced, shape = aspect) {
    const key = `${shape}:${low}`;
    let entry = letters.get(key);
    if (!entry) {
      const e = new CityLightEngineImpl(undefined, true);
      await e.load(worldConfig(letterShow(shape, low, layout)));
      entry = { engine: e, track: createTrack(buildWorld(e.city!), scriptFrom(e, blueprintFor(layout))) };
      letters.set(key, entry);
    }
    return entry;
  }
  /** Production WebGL2 on the same blueprint, one engine per frame shape. */
  const references = new Map<string, { engine: CityLightEngineImpl; canvas: HTMLCanvasElement }>();
  async function reference(aspect: AspectId, program: "quay" | "letter" = "quay", low = reduced) {
    const id = `${program}:${aspect}:${program === "letter" && low}`;
    let ref = references.get(id);
    if (!ref) {
      const [w, h] = canvasSize(aspect, short);
      const c = Object.assign(document.createElement("canvas"), { width: w, height: h, id: "ref" });
      const e = new CityLightEngineImpl(c, true);
      await e.load(program === "letter" ? letterShow(aspect, low, layout) : quayShow(aspect, 0, layout));
      references.set(id, ref = { engine: e, canvas: c });
    }
    return ref;
  }
  let aspect: AspectId = ASPECTS[params.get("aspect") as AspectId] ? params.get("aspect") as AspectId : "16:9";
  let mode: Mode = MODES.includes(params.get("view") as Mode) ? params.get("view") as Mode : "film";
  let world: WorldRenderer | null = null;
  let scene: City = city;
  let lost = false, clock = 0, request = 0;
  function build() {
    world?.destroy();
    const [w, h] = canvasSize(aspect, short);
    canvas.width = w; canvas.height = h;
    canvas.style.aspectRatio = `${w}/${h}`;
    world = createRenderer(canvas);
    world.setCity(scene);
  }
  /** The text fit may adjust the letter's city: load the one being shown. */
  function useCity(next: City) {
    if (next === scene) return;
    scene = next;
    world?.setCity(scene);
  }
  const current = (view: Mode = mode) => isReference(view)
    ? references.get(`${isLetter(view) ? "letter" : "quay"}:${aspect}:${isLetter(view) && reduced}`)
    : undefined;
  const length = () => isLetter(mode) ? letters.get(`${aspect}:${reduced}`)?.engine.durationMs ?? FILM_MS : FILM_MS;
  build();

  function draw(ms: number, view: Mode = mode) {
    if (lost) throw Error("上下文丢失");
    if (isReference(view)) {
      const ref = current(view);
      if (!ref) throw Error("参照未就绪");
      ref.engine.quality.level = 0;
      ref.engine.renderAt(ms);
      return ref.engine.frameAt(ms);
    }
    let source = engine, shot: Shot = view as View;
    if (view === "show") {
      const entry = letters.get(`${aspect}:${reduced}`);
      if (!entry) throw Error("演出未就绪");
      source = entry.engine; shot = entry.track;
    }
    useCity(source.city!);
    const sample = source.frameAt(ms, view === "show" && ASPECTS[aspect] < 1 ? slidePage : undefined);
    world!.draw(sample.frame, ms, shot, reduced, source.effectiveWeather);
    return sample;
  }
  function refresh() {
    if (lost) return;
    const ms = Math.min(+slider.value, length());
    draw(ms);
    output.value = (ms / 1000).toFixed(2) + " s";
    const ref = current();
    const { instances, panes, draws } = world!.stats;
    const phase = mode === "show" ? `　·　${letters.get(`${aspect}:${reduced}`)!.track.poseAt(canvas.width / canvas.height, ms).phase}` : "";
    status.textContent = isReference(mode)
      ? `${aspect} · ${ref?.engine.rendererBackend === "webgl2" ? "生产 WebGL2" : "生产路径已回退 Canvas 2D"}（该画幅的蓝图构图）`
      : `${aspect} · ${canvas.width} × ${canvas.height}　·　${instances} 个实体　·　${panes} 扇窗　·　${draws} 次绘制${phase}`;
  }
  function stop() { cancelAnimationFrame(clock); clock = 0; play.textContent = "播放"; }
  play.onclick = () => {
    if (lost || clock) { stop(); return; }
    if (+slider.value >= length()) slider.value = "0";
    const start = performance.now() - Number(slider.value);
    play.textContent = "暂停";
    const step = (now: number) => {
      slider.value = String(Math.min(length(), now - start)); refresh();
      if (+slider.value >= length()) stop();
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
    if (isLetter(nextMode)) await letter(reduced, nextAspect);
    if (isReference(nextMode)) {
      setRendererPreference("webgl");
      await prepareGl(BLUEPRINT_THEMES[layout]);
      await reference(nextAspect, isLetter(nextMode) ? "letter" : "quay");
    }
    if (id !== request || lost) return;
    if (nextAspect !== aspect) { aspect = nextAspect; build(); }
    if (isLetter(nextMode) !== isLetter(mode)) slider.value = isLetter(nextMode) ? "0" : "4200";
    mode = nextMode;
    slider.max = String(length());
    press("data-view", mode); press("data-aspect", aspect);
    calm.setAttribute("aria-pressed", String(reduced));
    const ref = current();
    main.replaceChildren(isReference(mode) && ref ? ref.canvas : canvas);
    if (ref) ref.canvas.style.aspectRatio = canvas.style.aspectRatio;
    refresh();
  }
  for (const b of document.querySelectorAll<HTMLButtonElement>("[data-view]")) b.onclick = () => void show(aspect, b.dataset.view as Mode);
  for (const b of document.querySelectorAll<HTMLButtonElement>("[data-aspect]")) b.onclick = () => void show(b.dataset.aspect as AspectId, mode);
  calm.onclick = () => { reduced = !reduced; void show(aspect, mode); };
  press("data-layout", layoutKey);
  for (const b of document.querySelectorAll<HTMLButtonElement>("[data-layout]")) b.onclick = () => {
    const next = new URLSearchParams(location.search);
    next.set("layout", b.dataset.layout!);
    location.search = next.toString();
  };
  document.querySelector<HTMLButtonElement>("#full")!.onclick = () => void main.requestFullscreen();
  canvas.addEventListener("webglcontextlost", (e) => {
    e.preventDefault(); ++request; stop(); lost = true; world?.destroy(); world = null;
    status.textContent = "上下文丢失，等待恢复…";
  });
  canvas.addEventListener("webglcontextrestored", () => {
    world = createRenderer(canvas); world.setCity(scene); lost = false; refresh();
  });
  await show(aspect, mode);
  Object.assign(window, {
    u26f: {
      draw, show, reference, letter, canvas, city, engine, layout, layoutKey,
      get aspect() { return aspect; }, get world() { return world; }, get lost() { return lost; },
      get reduced() { return reduced; }, set reduced(v: boolean) { reduced = v; },
    },
  });
}
init().catch((e) => { status.textContent = String(e); console.error(e); });

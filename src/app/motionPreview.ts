// U2: one opt-in sample canvas, never a second continuously running Player.
// All playback is bounded to a single sample. No user content or draft writes.
import { CityLightEngineImpl } from "../engine/engine";
import type { ThemeId } from "../engine/config/showConfig";
import { sampleConfig, sampleStillTime, type SampleChoice } from "./creativeSamples";
import { t } from "./i18n";
import type { MessageKey } from "./strings";

type Phase = "idle" | "loading" | "playing" | "static" | "finished" | "error";
const STATUS: Record<Phase, MessageKey> = {
  idle: "sampleIdle", loading: "sampleLoading", playing: "samplePlaying",
  static: "sampleStatic", finished: "sampleFinished", error: "sampleError",
};

export function wireMotionPreview(covers: Record<ThemeId, string>): { sync(choice: SampleChoice): void } {
  const $ = (id: string) => document.getElementById(id)!;
  const root = $("motionPreview");
  const poster = $("motionPreviewPoster") as HTMLImageElement;
  const canvas = $("motionPreviewCanvas") as HTMLCanvasElement;
  const button = $("previewMotion") as HTMLButtonElement;
  const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
  let selected: SampleChoice | null = null;
  let key = "";
  let phase: Phase = "idle";
  let engine: CityLightEngineImpl | null = null;
  let raf: number | null = null;
  let revision = 0;
  function renderStatus(): void {
    root.dataset.previewState = phase;
    const status = $("motionPreviewStatus");
    const message = t(STATUS[phase]);
    const action = t(phase === "loading" || phase === "playing" ? "sampleStop" : "samplePlay");
    if (status.textContent !== message) status.textContent = message;
    if (button.textContent !== action) button.textContent = action;
  }
  function busy(): boolean { return phase === "loading" || phase === "playing"; }
  function visible(): boolean {
    return !document.hidden && !root.closest("[hidden]") &&
      !document.body.classList.contains("immersive") && !document.fullscreenElement && $("shareSheet").hidden;
  }
  function release(): void {
    if (raf !== null) cancelAnimationFrame(raf);
    raf = null;
    engine?.destroy();
    engine = null;
  }
  function reset(next: Phase = "idle"): void {
    ++revision;
    release();
    canvas.hidden = true;
    poster.hidden = false;
    phase = next;
    renderStatus();
  }
  function stopIfHidden(): void { if (busy() && !visible()) reset(); }
  function fail(job: number): void { if (job === revision) reset("error"); }
  async function preview(): Promise<void> {
    if (!selected || !visible()) return;
    if (busy()) { reset(); return; }
    reset("loading");
    const job = revision;
    const choice = { ...selected, lowMotion: selected.lowMotion || mq.matches };
    try {
      const cfg = sampleConfig(choice);
      const sample = new CityLightEngineImpl(canvas);
      engine = sample;
      await sample.load(cfg);
      if (job !== revision) return;
      if (!visible()) { reset(); return; }
      sample.quality.level = 1;
      if (choice.lowMotion) {
        sample.renderAt(sampleStillTime(cfg));
        canvas.hidden = false;
        poster.hidden = true;
        release();
        phase = "static";
        renderStatus();
        return;
      }
      sample.renderAt(0);
      canvas.hidden = false;
      poster.hidden = true;
      phase = "playing";
      renderStatus();
      const started = performance.now();
      let last = started;
      const tick = (now: number): void => {
        raf = null;
        if (job !== revision) return;
        if (!visible()) { reset(); return; }
        try {
          const time = now - started;
          if (time >= sample.durationMs) {
            sample.renderAt(sampleStillTime(cfg));
            release();
            phase = "finished";
            renderStatus();
            return;
          }
          // Sample at most 15 frames/sec, independent of the main stage.
          if (now - last >= 1000 / 15) {
            sample.renderAt(time);
            last = now;
          }
          raf = requestAnimationFrame(tick);
        } catch { fail(job); }
      };
      raf = requestAnimationFrame(tick);
    } catch { fail(job); }
  }
  poster.addEventListener("error", () => poster.classList.add("cover-unavailable"));
  poster.addEventListener("load", () => poster.classList.remove("cover-unavailable"));
  button.addEventListener("click", () => { void preview(); });
  document.addEventListener("visibilitychange", stopIfHidden);
  document.addEventListener("fullscreenchange", stopIfHidden);
  mq.addEventListener("change", () => reset());
  const observer = new MutationObserver(stopIfHidden);
  for (const id of ["pane-motion", "panelScroll", "shareSheet"]) {
    observer.observe($(id), { attributes: true, attributeFilter: ["hidden"] });
  }
  observer.observe(document.body, { attributes: true, attributeFilter: ["class"] });
  if (typeof IntersectionObserver !== "undefined") {
    const inView = new IntersectionObserver((entries) => {
      if (busy() && entries.some((entry) => !entry.isIntersecting)) reset();
    });
    inView.observe(root);
  }
  return {
    sync(choice) {
      // The preview identity excludes live text, speed, timings, camera,
      // and seed; it's explicitly a standard sample for comparison.
      const next = { theme: choice.theme, preset: choice.preset, enter: choice.enter,
        hold: choice.hold, exit: choice.exit, lowMotion: choice.lowMotion };
      const nextKey = JSON.stringify(next);
      selected = next;
      if (nextKey !== key) {
        key = nextKey;
        // Avoid an unnecessary request on repeated editor syncs.
        if (poster.getAttribute("src") !== covers[next.theme]) {
          poster.classList.remove("cover-unavailable");
          poster.src = covers[next.theme];
        }
        reset();
      } else renderStatus(); // refresh translated status after locale change
    },
  };
}

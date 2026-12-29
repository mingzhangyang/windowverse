// U15: both backdrop treatments sample the existing artwork; neither changes
// its pixels, framing, ShowConfig, player quality, or the export canvas.
import { StageBleed, type StageRect } from "./fullBleed";
import type { Painting } from "../engine/renderer/painting/kit";

const SAMPLE_W = 32;
const REFRESH_MS = 160;
const DOCK = "(max-width:760px) and (orientation:portrait), (max-width:599px)";

export interface StageAmbient {
  sync(): void;
  destroy(): void;
}

export function mountStageAmbient(stage: HTMLCanvasElement, wrap: HTMLElement, hasFrame: () => boolean, painting: () => Painting | null = () => null): StageAmbient {
  const glow = document.createElement("canvas");
  glow.id = "stageAmbient";
  glow.setAttribute("aria-hidden", "true");
  glow.width = SAMPLE_W;
  glow.height = Math.round((SAMPLE_W * 9) / 16);
  wrap.insertBefore(glow, stage);
  let ctx: CanvasRenderingContext2D | null = null;
  try { ctx = glow.getContext("2d"); } catch { /* optional glow */ }
  // Reuse the recipient's edge transport, but not its zoom/crop layout or
  // star field. The editor backdrop is outside the fitted canvas only.
  const environment = document.createElement("canvas");
  environment.id = "editorEnvironment";
  environment.setAttribute("aria-hidden", "true");
  environment.width = environment.height = 1;
  wrap.insertBefore(environment, stage);
  let bleed: StageBleed | null = null;
  let failed = false;
  let rect: StageRect | null = null;
  let viewW = 1;
  let viewH = 1;
  const dock = window.matchMedia(DOCK);

  const disableEnvironment = (): void => {
    // A decorative allocation failure must not be retried every 160ms or
    // interrupt the editor. Keep the inexpensive glow for this mount.
    failed = true;
    bleed = null;
    wrap.classList.remove("editor-environment");
    try { environment.width = environment.height = 1; } catch { /* optional */ }
  };

  const sample = (): void => {
    if (document.hidden) return;
    if (!hasFrame() || stage.width < 2 || stage.height < 2 || !stage.offsetWidth) {
      wrap.classList.remove("editor-environment");
      return;
    }
    const visible = rect && !document.body.matches(".play-mode, .immersive, .keyboard-editing") &&
      !wrap.matches(":fullscreen");
    if (visible && rect && !failed) {
      try {
        // StageBleed allocates seven sampling strips in its constructor;
        // its painter also returns silently if the destination is absent.
        // Guard both before suppressing the original glow.
        const destination = environment.getContext("2d");
        if (!destination || destination.isContextLost?.()) throw new Error("Backdrop context unavailable");
        bleed ??= new StageBleed(environment, { seed: 0, starCount: 0, starAlpha: 0 }, painting);
        bleed.layout(viewW, viewH, rect);
        bleed.paint(stage);
        if (destination.isContextLost?.()) throw new Error("Backdrop context lost");
        wrap.classList.add("editor-environment");
        return;
      } catch {
        disableEnvironment();
      }
    }
    wrap.classList.remove("editor-environment");
    if (bleed && !rect) {
      try { bleed.layout(1, 1, null); } catch { disableEnvironment(); }
    }
    try {
      if (ctx && glow.offsetParent !== null) ctx.drawImage(stage, 0, 0, glow.width, glow.height);
    } catch { /* a lost decorative context must not affect playback */ }
  };

  const sync = (): void => {
    const width = stage.offsetWidth;
    const height = stage.offsetHeight;
    glow.style.left = `${stage.offsetLeft}px`;
    glow.style.top = `${stage.offsetTop}px`;
    glow.style.width = `${width}px`;
    glow.style.height = `${height}px`;
    const h = Math.max(1, Math.round((SAMPLE_W * height) / Math.max(1, width)));
    if (glow.height !== h) glow.height = h;
    viewW = wrap.clientWidth;
    viewH = wrap.clientHeight;
    rect = dock.matches && width > height && height > 0 && viewH - height >= 24
      ? { x: stage.offsetLeft, y: stage.offsetTop, width, height } : null;
    // Canvas resizing clears its backing store. Layout and repaint in the
    // same task, after player.fit() has rendered the resized stage, rather
    // than displaying a transparent extension until the next timer tick.
    sample();
  };

  sync();
  const timer = window.setInterval(sample, REFRESH_MS);
  return {
    sync,
    destroy(): void {
      window.clearInterval(timer);
      wrap.classList.remove("editor-environment");
      glow.remove();
      environment.remove();
      bleed = null;
    },
  };
}

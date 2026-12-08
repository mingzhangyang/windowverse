// U15: both backdrop treatments sample the existing artwork; neither changes
// its pixels, framing, ShowConfig, player quality, or the export canvas.
import { StageBleed } from "./fullBleed";

const SAMPLE_W = 32;
const REFRESH_MS = 160;
const DOCK = "(max-width:760px) and (orientation:portrait), (max-width:599px)";

export interface StageAmbient {
  sync(): void;
  destroy(): void;
}

export function mountStageAmbient(stage: HTMLCanvasElement, wrap: HTMLElement): StageAmbient {
  const glow = document.createElement("canvas");
  glow.id = "stageAmbient";
  glow.setAttribute("aria-hidden", "true");
  glow.width = SAMPLE_W;
  glow.height = Math.round((SAMPLE_W * 9) / 16);
  wrap.insertBefore(glow, stage);
  const ctx = glow.getContext("2d");
  // Reuse the recipient's edge transport, but not its zoom/crop layout or
  // star field. The editor backdrop is outside the fitted canvas only.
  const environment = document.createElement("canvas");
  environment.id = "editorEnvironment";
  environment.setAttribute("aria-hidden", "true");
  environment.width = environment.height = 1;
  wrap.insertBefore(environment, stage);
  let bleed: StageBleed | null = null;
  const dock = window.matchMedia(DOCK);

  const sync = (): void => {
    const width = stage.offsetWidth;
    const height = stage.offsetHeight;
    glow.style.left = `${stage.offsetLeft}px`;
    glow.style.top = `${stage.offsetTop}px`;
    glow.style.width = `${width}px`;
    glow.style.height = `${height}px`;
    const h = Math.max(1, Math.round((SAMPLE_W * height) / Math.max(1, width)));
    if (glow.height !== h) glow.height = h;
    const active = dock.matches && width > height && height > 0 && wrap.clientHeight - height >= 24;
    wrap.classList.toggle("editor-environment", active);
    if (active) {
      // Allocate lazily and retain only one extension canvas. 1x CSS-pixel
      // backing store, shared 160ms timer, no getImageData/readback.
      bleed ??= new StageBleed(environment, { seed: 0, starCount: 0, starAlpha: 0 });
      bleed.layout(wrap.clientWidth, wrap.clientHeight, {
        x: stage.offsetLeft, y: stage.offsetTop, width, height,
      });
    } else if (bleed) bleed.layout(1, 1, null);
  };

  const sample = (): void => {
    if (document.hidden || !stage.width || !stage.height || !stage.offsetWidth) return;
    try {
      if (bleed && environment.offsetParent !== null) bleed.paint(stage);
      else if (ctx && glow.offsetParent !== null) ctx.drawImage(stage, 0, 0, glow.width, glow.height);
    } catch {
      /* A lost/zero-size decorative context must not affect playback. */
    }
  };

  sync();
  sample();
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

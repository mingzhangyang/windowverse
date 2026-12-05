// Stage ambient light: the show's own light spills past the frame onto the
// page, like a screen glowing in a dark room. A tiny copy of the stage
// (32×18 texels, refreshed a few times a second) sits behind the canvas,
// blown up and heavily blurred by CSS. Decorative only: aria-hidden, no
// pointer events, paused while the tab is hidden, never part of exports.

const SAMPLE_W = 32;
const REFRESH_MS = 160;

export interface StageAmbient {
  /** re-align with the stage after a layout change */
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

  const sync = (): void => {
    // offsetLeft/Top are relative to the wrap (its position is relative)
    glow.style.left = `${stage.offsetLeft}px`;
    glow.style.top = `${stage.offsetTop}px`;
    glow.style.width = `${stage.offsetWidth}px`;
    glow.style.height = `${stage.offsetHeight}px`;
    const h = Math.max(1, Math.round((SAMPLE_W * stage.offsetHeight) / Math.max(1, stage.offsetWidth)));
    if (glow.height !== h) glow.height = h;
  };

  const sample = (): void => {
    // Hidden by CSS (play view, immersive, fullscreen) → offsetParent is
    // null: skip the copy entirely rather than paint an invisible glow.
    if (document.hidden || !ctx || glow.offsetParent === null) return;
    if (!stage.width || !stage.height || !stage.offsetWidth) return;
    try {
      ctx.drawImage(stage, 0, 0, glow.width, glow.height);
    } catch {
      /* a lost/zero-size context just skips one refresh */
    }
  };

  sync();
  sample();
  const timer = window.setInterval(sample, REFRESH_MS);
  return {
    sync,
    destroy(): void {
      window.clearInterval(timer);
      glow.remove();
    },
  };
}

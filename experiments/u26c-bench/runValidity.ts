interface GuardedSubject {
  canvas: EventTarget;
  gl?: Pick<WebGL2RenderingContext, "isContextLost">;
  backend(): string;
  gpuEpoch?(): number;
  pollGpuTiming?(): void;
  contextLost?(): boolean;
}

/** One guard per measured cell, from warm-up through the optional still.
 * A loss event stays fatal even if the context has since been restored. */
export function guardRun(subject: GuardedSubject, expected: string | null) {
  let lost = false;
  const epoch = subject.gpuEpoch?.();
  const onLoss = (): void => { lost = true; };
  subject.canvas.addEventListener("webglcontextlost", onLoss);
  const check = (): void => {
    if (lost || subject.gl?.isContextLost() || subject.contextLost?.()) {
      throw Error("WebGL context lost; run discarded");
    }
    if (subject.gpuEpoch?.() !== epoch) throw Error("GPU timer disjoint; run discarded");
  };
  return {
    check,
    /** Must run after the last draw/readback, before publishing any result. */
    finish(): void {
      check();
      subject.pollGpuTiming?.();
      check();
    },
    draw(draw: () => void): void {
      check();
      draw();
      check();
      if (expected !== null && subject.backend() !== expected) {
        throw Error(`Renderer fallback: expected ${expected}, drew ${subject.backend()}; run discarded`);
      }
    },
    dispose(): void { subject.canvas.removeEventListener("webglcontextlost", onLoss); },
  };
}

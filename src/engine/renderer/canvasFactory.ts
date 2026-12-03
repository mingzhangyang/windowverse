// Canvas factory injection: the engine never touches the DOM directly.
// Browsers get document.createElement('canvas') by default; headless hosts
// (e.g. scripts/render-frame.mjs with @napi-rs/canvas) inject their own
// factory via setCanvasFactory(). Any object with width/height/getContext
// satisfies CanvasLike — this keeps src/engine SDK-extractable (spec §13).
export interface CanvasLike {
  width: number;
  height: number;
  getContext: (type: "2d", options?: { willReadFrequently?: boolean }) => any;
}
export type CanvasFactory = (width: number, height: number) => CanvasLike;

let injected: CanvasFactory | null = null;
export function setCanvasFactory(factory: CanvasFactory | null): void {
  injected = factory;
}
export function getCanvasFactory(): CanvasFactory | null {
  return injected;
}
export function createCanvas(width: number, height: number): CanvasLike {
  if (injected) return injected(width, height);
  const doc = (globalThis as any).document;
  if (doc?.createElement) {
    const c = doc.createElement("canvas");
    c.width = width;
    c.height = height;
    return c as CanvasLike;
  }
  if (typeof (globalThis as any).OffscreenCanvas !== "undefined") {
    return new (globalThis as any).OffscreenCanvas(width, height) as CanvasLike;
  }
  throw new Error(
    "no canvas implementation available: inject one via setCanvasFactory()",
  );
}
export function hasCanvasSupport(): boolean {
  if (injected) return true;
  const g = globalThis as any;
  return Boolean(g.document?.createElement) || typeof g.OffscreenCanvas !== "undefined";
}

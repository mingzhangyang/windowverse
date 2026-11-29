import { expect, it } from "vitest";
import { CityGenerator, LAYOUT_MODES } from "../../src/engine/city/city";
import { FacadeMapper } from "../../src/engine/mapping/mapper";
import { getCanvasFactory, setCanvasFactory } from "../../src/engine/renderer/canvasFactory";
import { CanvasRenderer, computeFrame } from "../../src/engine/renderer/renderer";

const TEXT_COLOR = "#abcdef";

// Record the actual destination rectangles of the text-window fill calls,
// including the renderer's camera transform, rather than inspecting mapping IDs.
function recordingCanvas(width: number, height: number) {
  const rectangles: { left: number; top: number; right: number; bottom: number }[] = [];
  let transform = { sx: 1, sy: 1, tx: 0, ty: 0 };
  const stack: (typeof transform)[] = [];
  const gradient = () => ({ addColorStop() {} });
  const ctx = {
    fillStyle: "" as unknown,
    globalAlpha: 1,
    createLinearGradient: gradient, createRadialGradient: gradient,
    beginPath() {}, moveTo() {}, lineTo() {}, closePath() {}, arc() {}, fill() {}, drawImage() {},
    save() { stack.push({ ...transform }); },
    restore() { transform = stack.pop()!; },
    translate(x: number, y: number) {
      transform.tx += x * transform.sx;
      transform.ty += y * transform.sy;
    },
    scale(x: number, y: number) { transform.sx *= x; transform.sy *= y; },
    fillRect(x: number, y: number, w: number, h: number) {
      if (this.fillStyle !== TEXT_COLOR) return;
      rectangles.push({
        left: x * transform.sx + transform.tx,
        top: y * transform.sy + transform.ty,
        right: (x + w) * transform.sx + transform.tx,
        bottom: (y + h) * transform.sy + transform.ty,
      });
    },
  };
  return { canvas: { width, height, getContext: () => ctx }, rectangles };
}

it.each(LAYOUT_MODES)("keeps every 48x48 text window in bounds in %s", (layout) => {
  const city = new CityGenerator().generate(99, 18, layout, 48);
  // Fill even the outermost glyph rows/columns so clipping cannot be masked by
  // blank margins in a particular font or rasterizer.
  const matrix = Array.from({ length: 48 }, () => Array<number>(48).fill(1));
  const mapped = new FacadeMapper().map(city, [matrix]);
  expect(mapped.fallback).toBe("none");
  expect(mapped.placements).toHaveLength(48 * 48);
  const frame = computeFrame(city, mapped, 1, 0, { textColor: TEXT_COLOR });
  const previousFactory = getCanvasFactory();
  setCanvasFactory((w, h) => recordingCanvas(w, h).canvas);
  try {
    for (const [width, height] of [[1280, 720], [360, 640]] as const) {
      const { canvas, rectangles } = recordingCanvas(width, height);
      const renderer = new CanvasRenderer(canvas);
      // Low quality isolates the facade fill from mirrored windows and glow.
      // Exercise both endpoints of the supported slow-zoom-out camera.
      for (const zoom of [1, 1.06]) {
        rectangles.length = 0;
        renderer.renderFrame(city, frame, { quality: 2, zoom });
        expect(rectangles).toHaveLength(48 * 48);
        expect(Math.min(...rectangles.map(r => r.left))).toBeGreaterThanOrEqual(0);
        expect(Math.min(...rectangles.map(r => r.top))).toBeGreaterThanOrEqual(0);
        expect(Math.max(...rectangles.map(r => r.right))).toBeLessThanOrEqual(width);
        expect(Math.max(...rectangles.map(r => r.bottom))).toBeLessThanOrEqual(height);
      }
      renderer.destroy();
    }
  } finally {
    setCanvasFactory(previousFactory);
  }
});

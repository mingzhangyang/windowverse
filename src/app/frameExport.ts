// Frame image export (§14, M6). The exported image is rendered OFFSCREEN
// by a fresh deterministic engine at (stage pixels × scale) — never a
// screenshot of the DOM canvas — so exports are resolution-independent
// and deterministic for a given (config, timeMs, runtime settings): the same pure renderAt
// path the stage uses, at a bigger canvas. A share config's embedded
// glyph snapshots (§11) make the export match the sender's rasterization
// on any machine, exactly like the recipient play view.

import { CityLightEngineImpl } from "../engine/engine";
import type { ShowConfig } from "../engine/config/showConfig";
import { createCanvas, type CanvasLike } from "../engine/renderer/canvasFactory";
import { CANVAS_AREA_LIMIT } from "../engine/renderer/renderer";
import { segmentGraphemes } from "../engine/glyph/glyph";

export type FrameExportFormat = "png" | "jpeg";
export type FrameExportScale = 1 | 2;

export interface FrameRenderSettings {
  quality: 0 | 1 | 2;
  reducedMotion: boolean;
  presentation?: boolean;
  singlePass?: boolean;
}

export const FRAME_EXPORT_SCALES: readonly FrameExportScale[] = [1, 2];

/** `skyletter-<first graphemes of text>-<theme>.<ext>`, filesystem-safe:
 *  only letters/numbers (any script) survive; anything else collapses to
 *  a dash. Falls back to "show" when the text has no safe characters. */
export function exportFileName(text: string, theme: string, format: FrameExportFormat): string {
  const slug = segmentGraphemes(text)
    .slice(0, 6)
    .join("")
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-+|-+$/g, "");
  const ext = format === "jpeg" ? "jpg" : "png";
  return `skyletter-${slug || "show"}-${theme}.${ext}`;
}

/**
 * Render one frame of `config` at `timeMs` onto a fresh offscreen canvas
 * of baseWidth×baseHeight stage pixels scaled by `scale`. The temporary
 * engine is destroyed afterwards; the canvas keeps its pixels.
 */
export async function renderFrameExportCanvas(
  config: ShowConfig,
  timeMs: number,
  baseWidth: number,
  baseHeight: number,
  scale: FrameExportScale,
  settings?: FrameRenderSettings,
): Promise<CanvasLike> {
  // ×2 of a large stage can exceed iOS Safari's per-canvas area limit:
  // keep the export within it (the largest image the browser will make).
  const limit = Math.min(1, Math.sqrt(CANVAS_AREA_LIMIT / Math.max(1, baseWidth * scale * baseHeight * scale)));
  const width = Math.max(1, Math.round(baseWidth * scale * limit));
  const height = Math.max(1, Math.round(baseHeight * scale * limit));
  const canvas = createCanvas(width, height);
  const engine = new CityLightEngineImpl(canvas, settings?.presentation ?? false);
  engine.singlePass = settings?.singlePass ?? false;
  try {
    // Before loading: the world city prepares the show for this preference.
    if (settings) engine.lowMotion = settings.reducedMotion;
    await engine.load(config);
    if (settings) engine.quality.level = settings.quality;
    // Draw this frame in world space if the page does, however long the
    // stage takes to be ready; otherwise this resolves at once.
    await engine.prepareWorld();
    engine.renderAt(timeMs);
  } finally {
    engine.destroy();
  }
  return canvas;
}

/** Blob export for a DOM canvas (browser path). Rejects on failure so the
 *  UI can report honestly instead of downloading nothing. */
export function canvasToBlob(
  canvas: HTMLCanvasElement,
  format: FrameExportFormat,
  quality = 0.92,
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error("画布导出失败"))),
      format === "jpeg" ? "image/jpeg" : "image/png",
      quality,
    );
  });
}

/** Shared download helper: object-URL anchor click, revoked shortly after. */
export function downloadBlob(blob: Blob, fileName: string): void {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = fileName;
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}

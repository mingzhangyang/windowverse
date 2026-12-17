import type { Schedule } from "../engine/animation/schedule";
import { presentationFor, openingFor, OPENING_MS } from "../engine/animation/presentation";
import type { ShowConfig } from "../engine/config/showConfig";
import { getTheme } from "../engine/themes/themes";
import { drawPoster, posterHeadline, POSTER_SIZES } from "../sharing/poster";
import { encodeQr } from "../sharing/qr/qr";
import { aspectValue } from "./editorState";
import { renderFrameExportCanvas, canvasToBlob, downloadBlob } from "./frameExport";
import { loadLetterFont } from "./letterFont";

// All cues use the existing presentation clock. A scrolling strip has no
// enter/exit events, so use its travel through the facade for these cues.
export function revealCues({ segments }: Schedule) {
  const first = segments[0]!;
  const last = segments[segments.length - 1]!;
  const travel = last.endMs - last.startMs;
  const reading = first.kind === "scroll"
    ? Math.min(1000, first.endMs * 0.2) : first.enterMs;
  const peak = last.startMs + (last.kind === "scroll" ? travel / 2 : last.enterMs + last.holdMs / 2);
  const afterglow = last.endMs - (last.kind === "scroll" ? Math.min(1000, travel * 0.2) : last.exitMs);
  return { reading, peak, afterglow };
}

export function letterChapter(elapsed: number, duration: number, cues: ReturnType<typeof revealCues>, opening = OPENING_MS) {
  if (elapsed >= duration) return "signed";
  const content = elapsed - opening;
  if (content < 0) return "waking";
  if (content < cues.reading) return "lightingUp";
  if (content < cues.peak) return "reading";
  if (content < cues.afterglow) return "climax";
  return "afterglow";
}

/** The final city has gone dark. Render the peak offscreen, so a late
 * download or a running loop never substitutes a blank or unrelated frame. */
export async function saveLetterPoster(cfg: ShowConfig, peak: number, reducedMotion: boolean, url: string) {
  const size = POSTER_SIZES["4:5"];
  const ratio = aspectValue(cfg.aspectRatio);
  const theme = getTheme(cfg.theme);
  const text = posterHeadline(cfg.scenes.map(s => s.text).join(""));
  const frame = await renderFrameExportCanvas(cfg, openingFor(presentationFor(cfg)) + peak,
    size.width, Math.round(size.width / ratio), 1,
    { quality: 0, presentation: true, reducedMotion });
  await loadLetterFont(text + (cfg.sender ?? ""));
  const poster = document.createElement("canvas");
  poster.width = size.width;
  poster.height = size.height;
  const ctx = poster.getContext("2d");
  if (!ctx) throw new Error("Canvas unavailable");
  let qr = null;
  try { qr = encodeQr(url); } catch { /* oversized links still get a keepsake */ }
  drawPoster(ctx, {
    ...size, frame, text, qr, sender: cfg.sender, siteLabel: location.host,
    bgTop: theme.sky.top, bgBottom: theme.sky.bottom, accent: cfg.textColor ?? theme.textColor,
  });
  downloadBlob(await canvasToBlob(poster, "png"), "skyletter-letter.png");
}

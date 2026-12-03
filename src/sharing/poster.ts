// Poster composition (M5, spec §11 截图分享): the current stage frame,
// cover-cropped over a theme-dark background, with the show's text, the
// tagline, the brand and a QR code for the play link. Layout is a pure
// function (unit-tested for overlaps/bounds); drawing targets any
// Canvas2D-like context so the same code runs in the browser (download)
// and headlessly (visual verification).

import { t } from "../app/i18n";
import type { CanvasLike } from "../engine/renderer/canvasFactory";
import { segmentGraphemes } from "../engine/glyph/glyph";
import { drawQr, type QrCode } from "./qr/qr";

export const POSTER_SIZES = {
  "4:5": { width: 1080, height: 1350 },
  "1:1": { width: 1080, height: 1080 },
} as const;
export type PosterSizeId = keyof typeof POSTER_SIZES;

export interface Rect { x: number; y: number; w: number; h: number }
export interface PosterLayout {
  image: Rect;
  text: Rect;
  tagline: Rect;
  brand: Rect;
  qrCard: Rect;
  /** QR module area inside the card (quiet zone included by drawQr) */
  qr: Rect;
  qrCaption: Rect;
}

const MARGIN = 72;
const QR_CARD_W = 248;
const QR_CARD_H = 292;

export function posterLayout(width: number, height: number): PosterLayout {
  const image: Rect = { x: 0, y: 0, w: width, h: Math.round(height * 0.62) };
  const qrCard: Rect = { x: width - MARGIN - QR_CARD_W, y: height - MARGIN - QR_CARD_H, w: QR_CARD_W, h: QR_CARD_H };
  const textW = qrCard.x - MARGIN - 48;
  const text: Rect = { x: MARGIN, y: image.h + 58, w: textW, h: 96 };
  const tagline: Rect = { x: MARGIN, y: text.y + 128, w: textW, h: 48 };
  const brand: Rect = { x: MARGIN, y: height - MARGIN - 44, w: textW, h: 44 };
  const qr: Rect = { x: qrCard.x + 16, y: qrCard.y + 16, w: QR_CARD_W - 32, h: QR_CARD_W - 32 };
  const qrCaption: Rect = { x: qrCard.x, y: qr.y + qr.h + 8, w: QR_CARD_W, h: 30 };
  return { image, text, tagline, brand, qrCard, qr, qrCaption };
}

/** First line of the show text, truncated to `max` graphemes with an ellipsis. */
export function posterHeadline(text: string, max = 14): string {
  const firstLine = text.split(/\r?\n/)[0] ?? "";
  const parts = segmentGraphemes(firstLine);
  return parts.length > max ? parts.slice(0, max).join("") + "…" : firstLine;
}

export interface PosterOptions {
  frame: CanvasLike;
  width: number;
  height: number;
  /** headline text (already first-lined/truncated via posterHeadline) */
  text: string;
  /** theme sky colors for the poster background */
  bgTop: string;
  bgBottom: string;
  accent: string;
  qr: QrCode | null;
}

/** Cover-crop source rect for drawing `src` into `dst` (exported for tests). */
export function coverCrop(srcW: number, srcH: number, dst: Rect): Rect {
  const srcAspect = srcW / srcH;
  const dstAspect = dst.w / dst.h;
  if (srcAspect > dstAspect) {
    const w = Math.round(srcH * dstAspect);
    return { x: Math.round((srcW - w) / 2), y: 0, w, h: srcH };
  }
  const h = Math.round(srcW / dstAspect);
  return { x: 0, y: Math.round((srcH - h) / 2), w: srcW, h };
}

const SERIF = `"Noto Serif SC","Songti SC","STSong","SimSun",serif`;
const SANS = `"Noto Sans SC","PingFang SC","Microsoft YaHei",sans-serif`;

/** Draw the poster into a 2D context sized (width × height). */
export function drawPoster(ctx: any, opts: PosterOptions): void {
  const { width: W, height: H } = opts;
  const layout = posterLayout(W, H);
  const grad = ctx.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, opts.bgTop);
  grad.addColorStop(1, opts.bgBottom);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);

  // show frame, cover-cropped into the image area
  const src = coverCrop(opts.frame.width, opts.frame.height, layout.image);
  ctx.drawImage(opts.frame as never, src.x, src.y, src.w, src.h, layout.image.x, layout.image.y, layout.image.w, layout.image.h);
  // accent hairline under the frame
  ctx.fillStyle = opts.accent;
  ctx.globalAlpha = 0.55;
  ctx.fillRect(0, layout.image.h, W, 3);
  ctx.globalAlpha = 1;

  // headline
  ctx.fillStyle = "#f5efdd";
  ctx.textBaseline = "middle";
  ctx.textAlign = "left";
  ctx.font = `600 68px ${SERIF}`;
  ctx.fillText(opts.text, layout.text.x, layout.text.y + layout.text.h / 2, layout.text.w);
  // tagline, letterspaced by hand
  ctx.font = `30px ${SANS}`;
  ctx.fillStyle = "rgba(245,239,221,0.72)";
  ctx.fillText(t("posterTagline"), layout.tagline.x, layout.tagline.y + layout.tagline.h / 2, layout.tagline.w);
  // brand
  ctx.font = `600 34px ${SANS}`;
  ctx.fillStyle = "rgba(245,239,221,0.9)";
  ctx.fillText(t("brand"), layout.brand.x, layout.brand.y + layout.brand.h / 2, layout.brand.w);

  if (opts.qr) {
    // white card + QR + caption
    ctx.fillStyle = "#ffffff";
    const { x, y, w, h } = layout.qrCard;
    if (typeof ctx.roundRect === "function") {
      ctx.beginPath();
      ctx.roundRect(x, y, w, h, 18);
      ctx.fill();
    } else {
      ctx.fillRect(x, y, w, h);
    }
    const moduleSize = Math.max(1, Math.floor(layout.qr.w / (opts.qr.size + 8)));
    const drawn = (opts.qr.size + 8) * moduleSize;
    drawQr(ctx, opts.qr, layout.qr.x + Math.round((layout.qr.w - drawn) / 2), layout.qr.y + Math.round((layout.qr.h - drawn) / 2), moduleSize);
    ctx.fillStyle = "#1a2334";
    ctx.font = `26px ${SANS}`;
    ctx.textAlign = "center";
    ctx.fillText(t("posterQrCaption"), layout.qrCaption.x + layout.qrCaption.w / 2, layout.qrCaption.y + layout.qrCaption.h / 2, layout.qrCaption.w);
    ctx.textAlign = "left";
  }
}

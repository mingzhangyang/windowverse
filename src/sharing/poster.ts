// Poster composition (M5, spec §11 截图分享): the current stage frame,
// contained intact in a theme-dark gallery, with the show's text, the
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
  kicker: Rect;
  text: Rect;
  tagline: Rect;
  brand: Rect;
  site: Rect;
  qrCard: Rect;
  /** QR module area inside the card (quiet zone included by drawQr) */
  qr: Rect;
  qrCaption: Rect;
}

const MARGIN = 56;
const QR_CARD_W = 396;
const QR_CARD_H = 426;

export function posterLayout(width: number, height: number, hasQr = true): PosterLayout {
  const qrCard: Rect = { x: width - MARGIN - QR_CARD_W, y: height - MARGIN - QR_CARD_H, w: QR_CARD_W, h: QR_CARD_H };
  const image: Rect = { x: 0, y: 0, w: width, h: Math.min(Math.round(height * 0.60), qrCard.y - 38) };
  const textW = hasQr ? qrCard.x - MARGIN - 32 : width - MARGIN * 2;
  const kicker: Rect = { x: MARGIN, y: image.h + 34, w: textW, h: 28 };
  const text: Rect = { x: MARGIN, y: image.h + 72, w: textW, h: 92 };
  const tagline: Rect = { x: MARGIN, y: text.y + 106, w: textW, h: 54 };
  const brand: Rect = { x: MARGIN, y: height - MARGIN - 68, w: textW, h: 38 };
  const site: Rect = { x: MARGIN, y: brand.y + 40, w: textW, h: 28 };
  const qr: Rect = { x: qrCard.x + 12, y: qrCard.y + 12, w: QR_CARD_W - 24, h: QR_CARD_W - 24 };
  const qrCaption: Rect = { x: qrCard.x + 12, y: qr.y + qr.h + 5, w: qrCard.w - 24, h: 28 };
  return { image, kicker, text, tagline, brand, site, qrCard, qr, qrCaption };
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
  /** Public site host, never the encoded letter payload. */
  siteLabel?: string;
  sender?: string;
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

/** Fit the complete source without crop or stretch. */
export function containFrame(srcW: number, srcH: number, dst: Rect): Rect {
  const scale = Math.min(dst.w / Math.max(1, srcW), dst.h / Math.max(1, srcH));
  const w = srcW * scale, h = srcH * scale;
  return { x: dst.x + (dst.w - w) / 2, y: dst.y + (dst.h - h) / 2, w, h };
}

// U10: the shipped letter serif first (main.ts loads its slices before drawing).
const SERIF = `"SkyLetter Serif","Noto Serif SC","Songti SC","STSong","SimSun",serif`;
const SANS = `"Noto Sans SC","PingFang SC","Microsoft YaHei",sans-serif`;

/** Draw the poster into a 2D context sized (width × height). */
export function drawPoster(ctx: any, opts: PosterOptions): void {
  const { width: W, height: H } = opts;
  const layout = posterLayout(W, H, !!opts.qr);
  const grad = ctx.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, opts.bgTop);
  grad.addColorStop(1, opts.bgBottom);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);

  // Contained picture in a quiet gallery. No source pixel is cropped.
  const inner: Rect = { x: MARGIN, y: 34, w: W - MARGIN * 2, h: layout.image.h - 60 };
  const artwork = containFrame(opts.frame.width, opts.frame.height, inner);
  ctx.fillStyle = "rgba(0,0,0,0.16)";
  ctx.fillRect(inner.x - 2, inner.y - 2, inner.w + 4, inner.h + 4);
  ctx.drawImage(opts.frame as never, artwork.x, artwork.y, artwork.w, artwork.h);
  ctx.fillStyle = opts.accent;
  ctx.globalAlpha = 0.55;
  ctx.fillRect(MARGIN, layout.image.h, W - MARGIN * 2, 2);
  ctx.globalAlpha = 1;

  ctx.textBaseline = "middle";
  ctx.textAlign = "left";
  ctx.fillStyle = opts.accent;
  ctx.font = `500 24px ${SANS}`;
  ctx.fillText(t("posterKicker"), layout.kicker.x, layout.kicker.y + layout.kicker.h / 2, layout.kicker.w);
  ctx.fillStyle = "#f5efdd";
  ctx.font = `500 60px ${SERIF}`;
  ctx.fillText(opts.text, layout.text.x, layout.text.y + layout.text.h / 2, layout.text.w);
  ctx.font = opts.sender ? `500 30px ${SERIF}` : `27px ${SANS}`;
  ctx.fillStyle = "rgba(245,239,221,0.78)";
  ctx.fillText(opts.sender ? `— ${opts.sender}` : t("posterTagline"), layout.tagline.x, layout.tagline.y + layout.tagline.h / 2, layout.tagline.w);
  ctx.font = `600 30px ${SANS}`;
  ctx.fillStyle = "rgba(245,239,221,0.95)";
  ctx.fillText(t("brand"), layout.brand.x, layout.brand.y + layout.brand.h / 2, layout.brand.w);
  if (opts.siteLabel) {
    ctx.fillStyle = "rgba(245,239,221,0.72)";
    ctx.font = `22px ${SANS}`;
    ctx.fillText(opts.siteLabel, layout.site.x, layout.site.y + layout.site.h / 2, layout.site.w);
  }

  if (opts.qr) {
    // white card + QR + caption
    ctx.fillStyle = "#ffffff";
    const { x, y, w, h } = layout.qrCard;
    if (typeof ctx.roundRect === "function") {
      ctx.beginPath();
      ctx.roundRect(x, y, w, h, 10);
      ctx.fill();
    } else {
      ctx.fillRect(x, y, w, h);
    }
    const moduleSize = Math.max(1, Math.floor(layout.qr.w / (opts.qr.size + 8)));
    const drawn = (opts.qr.size + 8) * moduleSize;
    drawQr(ctx, opts.qr, layout.qr.x + Math.round((layout.qr.w - drawn) / 2), layout.qr.y + Math.round((layout.qr.h - drawn) / 2), moduleSize);
    ctx.fillStyle = "#1a2334";
    ctx.font = `24px ${SANS}`;
    ctx.textAlign = "center";
    ctx.fillText(t("posterQrCaption"), layout.qrCaption.x + layout.qrCaption.w / 2, layout.qrCaption.y + layout.qrCaption.h / 2, layout.qrCaption.w);
    ctx.textAlign = "left";
  }
}

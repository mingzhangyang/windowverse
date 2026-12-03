// Share-link construction + route parsing (M5, spec §11). DOM-free: the
// editor's share sheet and the recipient play view both consume this.
//
// Link format (documented in docs/SHARING.md):
//   editor link:  <origin><path>#c=<codec>
//   play link:    <origin><path>#p=<codec>
// Older forms are still accepted on read: #c=<codec>&play=1 (play) and the
// legacy #s= fragment. The codec payload may
// carry serialized glyph snapshots so recipients render identical glyphs
// on any device; when the play URL would exceed SHARE_URL_LIMIT the
// snapshot is omitted instead and the caller MUST surface that (the share
// sheet shows a notice) — the fallback is never silent.

import type { ShowConfig } from "../engine/config/showConfig";
import {
  createGlyphSnapshot,
  segmentGraphemes,
  DEFAULT_FONT_ID,
  PATTERNS,
  type GlyphSnapshot,
} from "../engine/glyph/glyph";
import { encodeShowConfig } from "./codec/codec";

/** Full play URLs longer than this drop their glyph snapshot (see header). */
export const SHARE_URL_LIMIT = 2000;

export interface ShareRoute {
  /** encoded codec payload from #c= / #p= (or legacy #s=), still URI-escaped */
  encoded: string | null;
  /** true when the link asks for the recipient play view (#p= or &play=1) */
  play: boolean;
  /** true when the payload came from the legacy #s= key */
  legacy: boolean;
}

/** Parse a location.hash into a share route. Pure; tolerant of ordering. */
export function parseShareRoute(hash: string): ShareRoute {
  const out: ShareRoute = { encoded: null, play: false, legacy: false };
  const frag = hash.startsWith("#") ? hash.slice(1) : hash;
  if (!frag) return out;
  for (const part of frag.split("&")) {
    const eq = part.indexOf("=");
    if (eq < 0) continue;
    const key = part.slice(0, eq);
    const value = part.slice(eq + 1);
    if (key === "c" && value) out.encoded = value;
    else if (key === "p" && value) { out.encoded = value; out.play = true; }
    else if (key === "s" && value && !out.encoded) { out.encoded = value; out.legacy = true; }
    else if (key === "play" && value === "1") out.play = true;
  }
  return out;
}

/** Build the two URL variants for an encoded payload. */
export function shareUrls(origin: string, pathname: string, encoded: string): { editorUrl: string; playUrl: string } {
  const payload = encodeURIComponent(encoded);
  return { editorUrl: `${origin}${pathname}#c=${payload}`, playUrl: `${origin}${pathname}#p=${payload}` };
}

/**
 * Collect one glyph snapshot per distinct grapheme in the show's text
 * (whitespace excluded — every source rasterizes it to zeros anyway).
 * The source decides whose rasterization is frozen: the editor passes the
 * same CanvasGlyphSource the engine prefers, tests pass the embedded one.
 * `needsSnapshot` lets the editor skip glyphs every device draws the same
 * way (the loaded bundled font, see engine/glyph/bundledFont.ts); snapshots
 * the config already carries (from an incoming link) are always kept.
 */
export function collectSnapshots(
  cfg: ShowConfig,
  source: { rasterize(g: string, size: number): number[][] },
  needsSnapshot: (g: string) => boolean = () => true,
): GlyphSnapshot[] {
  // Match the engine's first size-compatible snapshot for each grapheme.
  const provided = new Map<string, GlyphSnapshot>();
  for (const snap of cfg.glyphSnapshots ?? []) {
    if (snap.size === cfg.typography.matrixSize && !provided.has(snap.char)) provided.set(snap.char, snap);
  }
  const seen = new Set<string>();
  const out: GlyphSnapshot[] = [];
  for (const scene of cfg.scenes) {
    for (const g of segmentGraphemes(scene.text)) {
      const existing = provided.get(g);
      if (seen.has(g) || (!existing && (/^\s+$/u.test(g) || !needsSnapshot(PATTERNS[g] ?? g)))) continue;
      seen.add(g);
      out.push(existing ?? createGlyphSnapshot(source, g, cfg.typography.matrixSize, DEFAULT_FONT_ID, cfg.glyphVersion));
    }
  }
  return out;
}

export interface ShareLinks {
  editorUrl: string;
  playUrl: string;
  /** the config actually encoded (with snapshots unless omitted) */
  config: ShowConfig;
  snapshotIncluded: boolean;
  /** true when the length guard dropped the snapshot — must be surfaced */
  snapshotOmitted: boolean;
}

/**
 * Build share links for a config: try with glyph snapshots first; if the
 * resulting play URL exceeds SHARE_URL_LIMIT (or encoding fails, e.g. the
 * decoded-size cap), fall back to the plain config and report the omission.
 */
export async function buildShareLinks(
  cfg: ShowConfig,
  origin: string,
  pathname: string,
  source: { rasterize(g: string, size: number): number[][] },
  needsSnapshot?: (g: string) => boolean,
): Promise<ShareLinks> {
  const snapshots = collectSnapshots(cfg, source, needsSnapshot);
  if (snapshots.length) {
    try {
      const withSnap: ShowConfig = { ...cfg, glyphSnapshots: snapshots };
      const encoded = await encodeShowConfig(withSnap);
      const urls = shareUrls(origin, pathname, encoded);
      if (urls.playUrl.length <= SHARE_URL_LIMIT) {
        return { ...urls, config: withSnap, snapshotIncluded: true, snapshotOmitted: false };
      }
    } catch {
      /* fall through to the plain link */
    }
  }
  const plain: ShowConfig = { ...cfg };
  delete plain.glyphSnapshots;
  const encoded = await encodeShowConfig(plain);
  const urls = shareUrls(origin, pathname, encoded);
  const hadSnapshots = snapshots.length > 0 || !!cfg.glyphSnapshots?.length;
  return { ...urls, config: plain, snapshotIncluded: false, snapshotOmitted: hadSnapshots };
}

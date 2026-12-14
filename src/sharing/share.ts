// Share-link construction + route parsing (M5, spec §11). DOM-free: the
// editor's share sheet and the recipient play view both consume this.
//
// Link format (documented in docs/SHARING.md):
//   editor link:  <origin><path>#c=<codec>
//   letter link:  <origin><path>#l=<codec> (wait for the recipient)
//   play link:    <origin><path>#p=<codec>
// Older forms are still accepted on read: #p=<codec>&letter=1 (letters
// before share-link v4), #c=<codec>&play=1 (play) and the legacy #s=
// fragment. The codec payload may carry serialized glyph snapshots so
// recipients render identical glyphs on any device; when the letter URL
// would exceed SHARE_URL_LIMIT the snapshot is omitted instead and the
// caller MUST surface that (the share sheet shows a notice) — the fallback
// is never silent.

import type { ShowConfig } from "../engine/config/showConfig";
import {
  createGlyphSnapshot,
  segmentGraphemes,
  DEFAULT_FONT_ID,
  type GlyphSnapshot,
} from "../engine/glyph/glyph";
import { encodeShowConfig } from "./codec/codec";

/** Full letter URLs longer than this drop their glyph snapshot (see header). */
export const SHARE_URL_LIMIT = 2000;

export interface ShareRoute {
  /** encoded codec payload from #c= / #p= / #l= (or legacy #s=), still URI-escaped */
  encoded: string | null;
  /** true when the link asks for the recipient play view (#p=, #l= or &play=1) */
  play: boolean;
  /** Only a letter waits for an explicit opening gesture. */
  letter?: boolean;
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
    // U22 letters were #p=…&letter=1: older clients ignored the flag and played.
    if (key === "letter" && value === "1") { out.letter = true; out.play = true; }
    else if (key === "c" && value) out.encoded = value;
    else if ((key === "p" || key === "l") && value) { out.encoded = value; out.play = true; if (key === "l") out.letter = true; }
    else if (key === "s" && value && !out.encoded) { out.encoded = value; out.legacy = true; }
    else if (key === "play" && value === "1") out.play = true;
  }
  return out;
}

/** Build the URL variants for an encoded payload. */
export function shareUrls(origin: string, pathname: string, encoded: string) {
  const payload = encodeURIComponent(encoded);
  const base = origin + pathname;
  return {
    editorUrl: `${base}#c=${payload}`,
    letterUrl: `${base}#l=${payload}`,
    playUrl: `${base}#p=${payload}`,
  };
}

/** A glyph the loaded show actually drew, and whether every device draws
 *  the same one (the loaded bundled font). See engine.drawnGlyph. */
export type DrawnGlyph = (g: string) => { snapshot: GlyphSnapshot; portable: boolean } | undefined;

/**
 * Collect one glyph snapshot per distinct grapheme in the show's text
 * (whitespace excluded — every source rasterizes it to zeros anyway).
 * Snapshots the config already carries (from an incoming link) are always
 * kept. With `drawn` (the editor passes the stage engine's record), the
 * link freezes exactly what the stage drew and leaves out glyphs drawn
 * from the loaded bundled font; anything the stage did not draw, and
 * every glyph without `drawn` (tests), is rasterized with `source`.
 */
export function collectSnapshots(
  cfg: ShowConfig,
  source: { rasterize(g: string, size: number): number[][] },
  drawn?: DrawnGlyph,
): GlyphSnapshot[] {
  // Match the engine's first size-compatible snapshot for each grapheme.
  const provided = new Map<string, GlyphSnapshot>();
  for (const snap of cfg.glyphSnapshots ?? []) {
    if (snap.size === cfg.typography.matrixSize && !provided.has(snap.char)) provided.set(snap.char, snap);
  }
  const size = cfg.typography.matrixSize;
  const seen = new Set<string>();
  const out: GlyphSnapshot[] = [];
  for (const scene of cfg.scenes) {
    for (const g of segmentGraphemes(scene.text)) {
      if (seen.has(g)) continue;
      seen.add(g);
      const existing = provided.get(g);
      if (existing) { out.push(existing); continue; }
      if (/^\s+$/u.test(g)) continue;
      const d = drawn?.(g);
      if (d?.portable) continue;
      if (d && d.snapshot.size === size) {
        out.push({ ...d.snapshot, char: g, fontId: DEFAULT_FONT_ID, glyphVersion: cfg.glyphVersion });
        continue;
      }
      out.push(createGlyphSnapshot(source, g, size, DEFAULT_FONT_ID, cfg.glyphVersion));
    }
  }
  return out;
}

export interface ShareLinks extends ReturnType<typeof shareUrls> {
  /** the config actually encoded (with snapshots unless omitted) */
  config: ShowConfig;
  snapshotIncluded: boolean;
  /** true when the length guard dropped the snapshot — must be surfaced */
  snapshotOmitted: boolean;
}

/**
 * Build share links for a config: try with glyph snapshots first; if the
 * resulting letter URL exceeds SHARE_URL_LIMIT (or encoding fails, e.g. the
 * decoded-size cap), fall back to the plain config and report the omission.
 */
export async function buildShareLinks(
  cfg: ShowConfig,
  origin: string,
  pathname: string,
  source: { rasterize(g: string, size: number): number[][] },
  drawn?: DrawnGlyph,
): Promise<ShareLinks> {
  const snapshots = collectSnapshots(cfg, source, drawn);
  if (snapshots.length) {
    try {
      const withSnap: ShowConfig = { ...cfg, glyphSnapshots: snapshots };
      const encoded = await encodeShowConfig(withSnap);
      const urls = shareUrls(origin, pathname, encoded);
      if (urls.letterUrl.length <= SHARE_URL_LIMIT) {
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

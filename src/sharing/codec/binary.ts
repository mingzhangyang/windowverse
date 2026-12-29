// Share-link v3 wire format: every setting as numbers (spec §11).
//
// JSON spells settings out ("theme":"neon-future"...), which dominates a
// customized show's link. v3 writes a byte stream instead:
//
//   varint presentMask   bit i set = FIELDS[i] differs from the frozen base
//   varint removedMask   bit i set = FIELDS[i] is absent (base has it)
//   field payloads       in FIELDS order, only for present fields
//   glyph cells          last, so the compressor sees them contiguously
//
// Enumerated settings are a varint index into a FROZEN list (index+1; 0 is
// followed by the literal string, so unknown values still round-trip).
// Numbers are varints, unit values in thousandths, speed in hundredths.
// The encoder proves its own output: it decodes what it wrote and compares
// with the expected config; anything it cannot represent exactly makes it
// return null and the caller falls back to the "gz." JSON form.
//
// NEVER reorder or remove entries of FIELDS or the enum lists — old links
// would change meaning. Append only.
//
// v4 ("n." / "m.") is the same stream read against another frozen base, the
// letter a new author starts from, with the fields in V4_ORDER (most
// often changed first, so typical masks are one byte). New string fields and
// paragraph text pick UTF-8 or UTF-16 per string (Writer.t): CJK costs two
// bytes per character instead of three.

import type { ShowConfig } from "../../engine/config/showConfig";
import type { GlyphSnapshot } from "../../engine/glyph/glyph";

export const BASE: Readonly<Record<string, any>> = Object.freeze({schemaVersion:1,rendererVersion:"0.4.0",glyphVersion:"embedded-16-v1",seed:20261129,title:"我想你了",scenes:[{text:"我"},{text:"想"},{text:"你"},{text:"了"},{text:"♡"}],theme:"midnight-gold",city:{layout:"skyline",buildingCount:18},typography:{matrixSize:16,letterSpacing:2,lineSpacing:2},lighting:{brightness:1,glow:0.8,ambient:0.35},weather:{kind:"auto",intensity:0},camera:{mode:"auto"},playback:{mode:"per-char",loop:true,enterMs:900,holdMs:1400,exitMs:700,speed:1,preset:"romantic-letter",enter:"random-converge",hold:"breathe",exit:"fade",segmentSeparator:"",scrollDirection:"rtl",lowMotion:false},aspectRatio:"16:9"});
export const FONT_ID = "wv-sans-v1";
export const LEVELS = 15;
export const quantize = (v: number) => (v <= 0.05 ? 0 : Math.max(1, Math.min(LEVELS, Math.round(v * LEVELS))));
export const dequantize = (q: number) => Math.round((q / LEVELS) * 1000) / 1000;

const THEMES = ["midnight-gold", "neon-future", "moonlit-city", "winter-letter", "harbor-lights", "minimal-noir", "painted-night", "starry-night"];
// From the fifth on, the blueprint cities: midnight-gold-v1 … minimal-noir-v1.
const LAYOUTS = ["skyline", "single-tower", "twin-towers", "continuous-group", ...THEMES.slice(0, 6).map((theme) => theme + "-v1")];
const WEATHER = ["auto", "clear", "light-rain", "heavy-rain", "snow", "fog"];
const CAMERA = ["auto", "fixed", "push-in", "pull-out", "slow-zoom-out", "pan", "rise"];
const MODES = ["per-char", "whole", "per-word", "per-line", "scroll"];
const PRESETS = ["romantic-letter", "city-awakens", "future-pulse", "midnight-confession", "starlight-blessing", "festival", "silent-memorial", "poetic-night"];
const ENTERS = ["fade-in", "city-awakens", "sunrise", "radar-scan", "random-converge", "domino", "ripple", "starfall", "current", "city-relay"];
const HOLDS = ["static", "breathe", "gradient-flow", "twinkle", "heartbeat", "color-cycle", "stroke-flow", "building-wave"];
const EXITS = ["fade", "random-dissolve", "reverse-scan", "gravity-fall", "ripple-contract", "particle-disintegrate", "layer-off", "morph"];
const SCROLL = ["rtl", "ltr", "btt", "ttb"];
const ASPECTS = ["16:9", "9:16", "1:1", "4:5"];
const VERSIONS = ["0.4.0", "embedded-16-v1", "0.4.1", "0.4.2", "0.4.3", "0.4.4", "0.4.5", "0.4.6", "0.4.7", "0.4.8", "0.4.9", "0.4.10", "0.4.11", "0.4.12", "0.4.13", "0.4.14", "0.4.15", "0.4.16", "0.4.17", "0.4.18", "0.4.19", "0.4.20", "0.4.21", "0.4.22", "0.4.23", "0.4.24", "0.5.0", "0.5.1"];
const LATIN = ["letter", "word"];

class Writer {
  bytes: number[] = [];
  constructor(public v4 = false) {}
  u(n: number) { // unsigned varint for any safe integer
    if (!Number.isSafeInteger(n) || n < 0) throw new Unrepresentable();
    while (n >= 128) { this.bytes.push((n % 128) + 128); n = Math.floor(n / 128); }
    this.bytes.push(n);
  }
  s(str: string, k = 1) { const b = new TextEncoder().encode(str); this.u(b.length * k); for (const x of b) this.bytes.push(x); }
  // Text: varint 2n, then n UTF-8 bytes; or 2n + 1, then n UTF-16BE code units.
  t(str: unknown) {
    if (typeof str !== "string") throw new Unrepresentable();
    const n = str.length;
    if (new TextEncoder().encode(str).length <= 2 * n) return this.s(str, 2);
    this.u(2 * n + 1);
    for (let i = 0; i < n; i++) { const c = str.charCodeAt(i); this.bytes.push(c >> 8, c & 255); }
  }
  e(list: string[], v: unknown) { if (typeof v !== "string") throw new Unrepresentable(); const i = list.indexOf(v); if (i >= 0) this.u(i + 1); else { this.u(0); this.s(v); } }
  scaled(v: unknown, k: number) { if (typeof v !== "number") throw new Unrepresentable(); const n = Math.round(v * k); if (n / k !== v) throw new Unrepresentable(); this.u(n); }
  int(v: unknown) { if (typeof v !== "number" || !Number.isInteger(v)) throw new Unrepresentable(); this.u(v < 0 ? -2 * v - 1 : 2 * v); }
}
class Reader {
  i = 0;
  constructor(private b: Uint8Array, readonly v4 = false) {}
  u(): number { let n = 0, m = 1; for (;;) { if (this.i >= this.b.length || m > 2 ** 49) throw new Error("invalid payload"); const x = this.b[this.i++]!; n += (x & 127) * m; if (x < 128) return n; m *= 128; } }
  take(n: number) { if (this.i + n > this.b.length) throw new Error("invalid payload"); return this.b.subarray(this.i, this.i += n); }
  s(n = this.u()): string { return new TextDecoder("utf-8", { fatal: true }).decode(this.take(n)); }
  t(): string {
    const n = this.u();
    if (n % 2 === 0) return this.s(n / 2);
    const b = this.take(n - 1);
    let out = "";
    for (let i = 0; i < b.length; i += 2) out += String.fromCharCode(b[i]! * 256 + b[i + 1]!);
    return out;
  }
  e(list: string[]): string { const k = this.u(); if (k === 0) return this.s(); const v = list[k - 1]; if (v === undefined) throw new Error("invalid payload"); return v; }
  scaled(k: number) { return this.u() / k; }
  int() { const n = this.u(); return n % 2 ? -(n + 1) / 2 : n / 2; }
  rest() { const r = this.b.subarray(this.i); this.i = this.b.length; return r; }
}
class Unrepresentable extends Error {}

type Cfg = Record<string, any>;
interface Field { get(c: Cfg): unknown; set(c: Cfg, v: unknown): void; del(c: Cfg): void; w(w: Writer, v: unknown, c: Cfg): void; r(r: Reader, c: Cfg): unknown }
const path = (a: string, b?: string, w?: Field["w"], r?: Field["r"]): Field => ({
  get: (c) => (b ? c[a]?.[b] : c[a]),
  set: (c, v) => { if (b) { if (typeof c[a] !== "object" || !c[a]) c[a] = {}; c[a][b] = v; } else c[a] = v; },
  del: (c) => { if (b) delete c[a]?.[b]; else delete c[a]; },
  w: w!, r: r!,
});
const en = (list: string[]) => [(w: Writer, v: unknown) => w.e(list, v), (r: Reader) => r.e(list)] as const;
const milli = [(w: Writer, v: unknown) => w.scaled(v, 1000), (r: Reader) => r.scaled(1000)] as const;
const uint = [(w: Writer, v: unknown) => w.scaled(v, 1), (r: Reader) => r.u()] as const;
const bool = [(w: Writer, v: unknown) => { if (typeof v !== "boolean") throw new Unrepresentable(); w.u(v ? 1 : 0); }, (r: Reader) => { const n = r.u(); if (n > 1) throw new Error("invalid payload"); return n === 1; }] as const;
const str = [(w: Writer, v: unknown) => { if (typeof v !== "string") throw new Unrepresentable(); w.s(v); }, (r: Reader) => r.s()] as const;

const sceneText = (c: Cfg) => (Array.isArray(c.scenes) ? c.scenes.map((s: any) => (s && typeof s.text === "string" ? s.text : "")).join("") : "");
const SCENE_KEYS = ["text", "durationMs", "enter", "hold", "exit"];
const PARA_KEYS = [...SCENE_KEYS, "id", "emphasis"];

// Scenes. Form 1: every scene is a single code point — one string, split by
// code point (deterministic on every engine, unlike grapheme segmentation).
// Form 2: plain {text} scenes, each a string. Form 3: full scenes.
// Appended: form 4 = U23 paragraphs (form 3 plus id and emphasis, text via
// Writer.t; the n-th paragraph's id "p<n>" costs nothing). v4 streams only.
function writeScenes(w: Writer, v: unknown) {
  if (!Array.isArray(v)) throw new Unrepresentable();
  const para = w.v4 && v.some((s) => s?.id !== undefined);
  for (const s of v) if (!s || typeof s !== "object" || typeof s.text !== "string" || (para && typeof s.id !== "string") || Object.keys(s).some((k) => !(para ? PARA_KEYS : SCENE_KEYS).includes(k))) throw new Unrepresentable();
  const plain = !para && v.every((s) => Object.keys(s).length === 1);
  if (plain && v.every((s) => Array.from(s.text as string).length === 1)) { w.u(1); w.s(v.map((s) => s.text).join("")); return; }
  w.u(para ? 4 : plain ? 2 : 3); w.u(v.length);
  v.forEach((s, i) => {
    if (para) w.t(s.text); else w.s(s.text);
    if (plain) return;
    const id = para && s.id !== "p" + (i + 1);
    w.u((s.durationMs !== undefined ? 1 : 0) | (s.enter !== undefined ? 2 : 0) | (s.hold !== undefined ? 4 : 0) | (s.exit !== undefined ? 8 : 0) |
      (s.emphasis === true ? 16 : s.emphasis === false ? 32 : 0) | (id ? 64 : 0));
    if (s.durationMs !== undefined) w.scaled(s.durationMs, 1);
    if (s.enter !== undefined) w.e(ENTERS, s.enter);
    if (s.hold !== undefined) w.e(HOLDS, s.hold);
    if (s.exit !== undefined) w.e(EXITS, s.exit);
    if (id) w.s(s.id);
  });
}
function readScenes(r: Reader) {
  const form = r.u();
  if (form === 1) return Array.from(r.s(), (ch) => ({ text: ch }));
  if (form !== 2 && form !== 3 && !(r.v4 && form === 4)) throw new Error("invalid payload");
  const n = r.u(); if (n > 64) throw new Error("invalid payload");
  return Array.from({ length: n }, (_, i) => {
    const s: Cfg = form === 4 ? { id: "", text: r.t() } : { text: r.s() };
    if (form === 2) return s;
    const f = r.u();
    if (form === 4 && f & 48) s.emphasis = (f & 16) > 0;
    if (f & 1) s.durationMs = r.u();
    if (f & 2) s.enter = r.e(ENTERS);
    if (f & 4) s.hold = r.e(HOLDS);
    if (f & 8) s.exit = r.e(EXITS);
    if (form === 4) s.id = f & 64 ? r.s() : "p" + (i + 1);
    return s;
  });
}

// Title: 0 = same as the joined scene text (what the editor produces),
// 1 = literal. Appended, v4 only: 2 = the first n code units of the joined
// scene text (a letter's title is its first paragraph, capped).
const titleField = path("title", undefined,
  (w, v, c) => {
    if (typeof v !== "string") throw new Unrepresentable();
    const text = sceneText(c);
    if (v === text) w.u(0);
    else if (w.v4 && v && text.startsWith(v)) { w.u(2); w.u(v.length); }
    else { w.u(1); w.s(v); }
  },
  (r, c) => { const m = r.u(); return m === 0 ? sceneText(c) : r.v4 && m === 2 ? sceneText(c).slice(0, r.u()) : r.s(); });

// Glyph snapshots: metadata here, cells in the trailing section. A char is
// a reference (code-unit offset+length) into the joined scene text when it
// occurs there, else a literal. Default metadata costs one flag byte.
const PLAIN = Symbol("default snapshot metadata");
const snapField: Field = {
  get: (c) => c.glyphSnapshots, set: (c, v) => { c.glyphSnapshots = v; }, del: (c) => { delete c.glyphSnapshots; },
  w(w, v, c) {
    if (!Array.isArray(v) || !v.length) throw new Unrepresentable();
    const text = sceneText(c), size = c.typography?.matrixSize;
    const plainMeta = v.every((s: GlyphSnapshot) => s.size === size && s.width === size && s.height === size && s.fontId === FONT_ID && s.glyphVersion === c.glyphVersion);
    w.u(v.length); w.u(plainMeta ? 0 : 1);
    for (const s of v as GlyphSnapshot[]) {
      if (typeof s.char !== "string") throw new Unrepresentable();
      const at = text.indexOf(s.char);
      if (at >= 0) { w.u(at * 2); w.u(s.char.length); } else { w.u(1); w.s(s.char); }
      if (!plainMeta) { w.u(s.size); w.u(s.width); w.u(s.height); w.s(s.fontId); w.e(VERSIONS, s.glyphVersion); }
    }
  },
  r(r, c) {
    const n = r.u(); if (n > 64) throw new Error("invalid payload");
    // Default metadata depends on fields read later (matrixSize,
    // glyphVersion); unpackBinary fills it in once every field is read.
    const plainMeta = r.u() === 0, text = sceneText(c);
    return Array.from({ length: n }, () => {
      const ref = r.u();
      let char: string;
      if (ref % 2 === 0) { const len = r.u(); char = text.slice(ref / 2, ref / 2 + len); if (char.length !== len || !len) throw new Error("invalid payload"); }
      else char = r.s();
      if (plainMeta) return { char, size: 0, fontId: FONT_ID, glyphVersion: "", width: 0, height: 0, data: [] as number[], [PLAIN]: true };
      return { char, size: r.u(), width: r.u(), height: r.u(), fontId: r.s(), glyphVersion: r.e(VERSIONS), data: [] as number[] };
    });
  },
};

// U23 letter direction. A recipient equal to the title costs one flag bit.
const MOODS = ["longing", "love", "birthday", "goodnight", "gratitude", "memorial"];
// A later director is written as a string after the 0 escape, not as a new
// list entry: a client that does not know it then reads the version and says
// the letter needs a newer app, instead of failing on an unknown index.
const ONE = ["1"], DIRECTORS = ["1", "2", "3"];
const TIMING = ["enterMs", "holdMs", "exitMs"];
const skyField = path("skyLetter", undefined,
  (w, v, c) => {
    if (!v || typeof v !== "object") throw new Unrepresentable();
    const { version, directorVersion, cityVersion, mood, recipient, overrides: o } = v as Cfg;
    w.u(version); w.e(DIRECTORS, directorVersion); w.e(ONE, cityVersion); w.e(MOODS, mood);
    let f = recipient === undefined ? 0 : recipient === c.title ? 1 : 2;
    if (o !== undefined) {
      if (!o || typeof o !== "object") throw new Unrepresentable();
      f += 4;
      TIMING.forEach((k, i) => { if (o[k] !== undefined) f += 8 << i; });
    }
    w.u(f);
    if (f & 2) w.t(recipient);
    TIMING.forEach((k, i) => { if (f & (8 << i)) w.scaled(o[k], 1); });
  },
  (r, c) => {
    const v: Cfg = { version: r.u(), directorVersion: r.e(DIRECTORS), cityVersion: r.e(ONE), mood: r.e(MOODS) };
    const f = r.u();
    if (f & 3) v.recipient = f & 1 ? c.title : r.t();
    if (f & 4) { const o: Cfg = (v.overrides = {}); TIMING.forEach((k, i) => { if (f & (8 << i)) o[k] = r.u(); }); }
    return v;
  });

// Ordered roughly by how often the editor changes them, so typical masks
// stay one or two varint bytes.
const FIELDS: Field[] = [
  path("scenes", undefined, writeScenes, readScenes),
  titleField,
  snapField,
  path("theme", undefined, ...en(THEMES)),
  path("seed", undefined, (w, v) => w.int(v), (r) => r.int()),
  path("playback", "preset", ...en(PRESETS)),
  path("playback", "enter", ...en(ENTERS)),
  path("playback", "hold", ...en(HOLDS)),
  path("playback", "exit", ...en(EXITS)),
  path("playback", "mode", ...en(MODES)),
  path("playback", "speed", (w, v) => w.scaled(v, 100), (r) => r.scaled(100)),
  path("textColor", undefined, (w, v) => { if (typeof v !== "string" || !/^#[0-9a-f]{6}$/.test(v)) throw new Unrepresentable(); w.u(parseInt(v.slice(1), 16)); }, (r) => { const n = r.u(); if (n > 0xffffff) throw new Error("invalid payload"); return "#" + n.toString(16).padStart(6, "0"); }),
  path("aspectRatio", undefined, ...en(ASPECTS)),
  path("weather", "kind", ...en(WEATHER)),
  path("weather", "intensity", ...milli),
  path("camera", "mode", ...en(CAMERA)),
  path("lighting", "brightness", ...milli),
  path("lighting", "glow", ...milli),
  path("lighting", "ambient", ...milli),
  path("city", "buildingCount", ...uint),
  path("playback", "enterMs", ...uint),
  path("playback", "holdMs", ...uint),
  path("playback", "exitMs", ...uint),
  path("playback", "loop", ...bool),
  path("playback", "lowMotion", ...bool),
  path("playback", "scrollDirection", ...en(SCROLL)),
  path("playback", "segmentSeparator", ...str),
  path("typography", "matrixSize", ...uint),
  path("typography", "letterSpacing", ...uint),
  path("typography", "lineSpacing", ...uint),
  path("city", "layout", ...en(LAYOUTS)),
  path("rendererVersion", undefined, ...en(VERSIONS)),
  path("glyphVersion", undefined, ...en(VERSIONS)),
  // U7 (appended): absent = letter by letter, as every older link.
  path("playback", "latinUnits", ...en(LATIN)),
  // U22–U23 (appended, v4 only: v3 keeps its 34 fields, so every "b." link
  // stays readable by older clients).
  path("sender", undefined, (w, v) => w.t(v), (r) => r.t()),
  path("replyWindow", undefined, ...en(["east"])),
  path("finale", undefined, ...en(["city"])),
  skyField,
  path("city", "textFit", ...en(["1"])),
  path("camera", "track", ...en(["1", "2"])),
  // Words hidden in a window (appended, v4 only). A letter without them has
  // the same link as before; an older client cannot open one that has them.
  path("keepsake", undefined, (w, v) => w.t(v), (r) => r.t()),
];
// Fields are decoded in profile order. Title and snapshot chars need the
// scene text, and the letter's recipient the title: every order reads
// scenes, then title, before both. Default snapshot metadata is resolved
// after the last field.

interface Profile { base: Readonly<Cfg>; order: readonly number[]; v4?: boolean }
const CLASSIC: Profile = { base: BASE, order: [...Array(34).keys()] };
/** v4: the letter a new author starts from, in 鎏金水岸. Frozen like BASE. */
export const V4: Profile = {
  base: { ...BASE, rendererVersion: "0.5.1", title: "我想你了♡", scenes: [{ id: "p1", text: "我想你了♡" }], typography: { matrixSize: 24, letterSpacing: 3, lineSpacing: 3 }, playback: { ...BASE.playback, mode: "scroll", loop: false }, city: { ...BASE.city, layout: "midnight-gold-v1", textFit: "1" }, camera: { ...BASE.camera, track: "2" }, skyLetter: { version: 1, directorVersion: "3", cityVersion: "1", mood: "longing" } },
  // FIELDS indices, seven per mask byte: text, title, direction, sender,
  // seed, theme, snapshots; layout, its text fit and track, frame, weather
  // and text color; then the other controls; then the rest in FIELDS order.
  order: [...new Set([0, 1, 37, 34, 4, 3, 2, 30, 38, 39, 12, 13, 14, 11, 15, 19, 16, 18, 17, 31, 27, 23, 24, ...FIELDS.keys()])],
  v4: true,
};

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v));


/** Deep equality that ignores key order. */
function equal(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== "object" || typeof b !== "object" || !a || !b) return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const ka = Object.keys(a), kb = Object.keys(b);
  if (ka.length !== kb.length) return false;
  return ka.every((k) => Object.hasOwn(b, k) && equal((a as Cfg)[k], (b as Cfg)[k]));
}

/** The config a recipient gets back: snapshot cells pass through the quantizer. */
export function expectedAfterWire(cfg: ShowConfig): ShowConfig {
  const out = clone(cfg);
  if (out.glyphSnapshots) for (const s of out.glyphSnapshots) s.data = s.data.map((v) => dequantize(quantize(v)));
  return out;
}

/** Encode to the v3 byte stream, or null if the config cannot round-trip. */
export function packBinary(cfg: ShowConfig, p = CLASSIC): Uint8Array | null {
  const c = cfg as unknown as Cfg;
  if (c.schemaVersion !== 1) return null;
  // No key list: the self-check below rejects any key the fields do not carry.
  try {
    const w = new Writer();
    let present = 0, removed = 0;
    const body = new Writer(p.v4);
    p.order.forEach((fi, i) => {
      const f = FIELDS[fi]!, v = f.get(c), b = f.get(p.base);
      if (v === undefined) { if (b !== undefined) removed += 2 ** i; return; }
      if (same(v, b)) return;
      present += 2 ** i;
      f.w(body, v, c);
    });
    w.u(present); w.u(removed);
    const cells: number[] = [];
    for (const s of cfg.glyphSnapshots ?? []) for (const v of s.data) cells.push(quantize(v));
    const out = new Uint8Array(w.bytes.length + body.bytes.length + cells.length);
    out.set(w.bytes, 0); out.set(body.bytes, w.bytes.length); out.set(cells, w.bytes.length + body.bytes.length);
    // Prove it: only ship what decodes back to exactly what was meant.
    return equal(unpackBinary(out, p), expectedAfterWire(cfg)) ? out : null;
  } catch {
    return null; // Unrepresentable, or a self-check decode failure
  }
}

/** Decode a v3 byte stream to an (unvalidated) config object. */
export function unpackBinary(bytes: Uint8Array, p = CLASSIC): unknown {
  const r = new Reader(bytes, p.v4);
  const present = r.u(), removed = r.u(), n = 2 ** p.order.length;
  if (present >= n || removed >= n) throw new Error("invalid payload");
  const c: Cfg = clone(p.base);
  const bit = (m: number, i: number) => Math.floor(m / 2 ** i) % 2 === 1;
  p.order.forEach((fi, i) => {
    const f = FIELDS[fi]!;
    if (bit(removed, i)) f.del(c);
    if (bit(present, i)) f.set(c, f.r(r, c));
  });
  const cells = r.rest();
  const snaps = c.glyphSnapshots as GlyphSnapshot[] | undefined;
  let off = 0;
  for (const s of snaps ?? []) {
    if ((s as Cfg)[PLAIN as any]) {
      delete (s as Cfg)[PLAIN as any];
      const size = c.typography?.matrixSize;
      Object.assign(s, { size, fontId: FONT_ID, glyphVersion: c.glyphVersion, width: size, height: size });
    }
    if (!Number.isInteger(s.width) || !Number.isInteger(s.height) || s.width < 1 || s.height < 1 || s.width > 48 || s.height > 48) throw new Error("invalid glyph snapshot entry");
    const n = s.width * s.height;
    if (off + n > cells.length) throw new Error("invalid glyph data");
    s.data = Array.from(cells.subarray(off, off + n), (q) => { if (q > LEVELS) throw new Error("invalid glyph data"); return dequantize(q); });
    off += n;
  }
  if (off !== cells.length) throw new Error("invalid glyph data");
  return c;
}

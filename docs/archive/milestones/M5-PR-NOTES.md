# M5 PR Notes — WindowVerse · 天际来信

## Branch / base
- Branch `m5-sharing`, base `decd3d4` (M4 + MZ's merged editor/persistence fixes synced locally). Local commits only; PR opened by maintainer flow.

## Scope (M5 only, spec §17 M5 + §11)
Recipient play view, editor share sheet (link variants / copy / system share / QR / poster), a vendored dependency-free QR encoder, cross-device glyph determinism via serialized snapshots in the codec (with a measured, visible length-guard fallback), static OG/Twitter meta + a generated OG image. Docs: SHARING.md (new), SHOW-CONFIG.md + ROADMAP updated. Short links (Worker + D1) remain optional and unbuilt — fragment links carry everything, no server involved.

## File map
- `src/app/playView.ts` (new) — recipient experience: boots from `#c=...&play=1`, no editor; autoplay (reduced-motion / config lowMotion → paused behind a big play button); tap-to-toggle, replay, fullscreen, progress hairline, title/branding; CTA reopens the same payload in the editor; corrupt payload → friendly full-screen error + fresh-editor button.
- `src/sharing/share.ts` (new) — `parseShareRoute` (pure; `#c=`/`#s=`, any order), `shareUrls`, `collectSnapshots` (per-grapheme dedupe, whitespace skipped), `buildShareLinks` (snapshot-first, 2000-char play-URL guard, omission reported — never silent).
- `src/sharing/qr/qr.ts` (new) — vendored QR encoder: byte mode, ECC level M, versions 1–40 auto-fit, RS over GF(256), penalty-scored masks, `drawQr` with quiet zone. Spec data tables transcribed from qrcode-generator 1.4.4 (MIT, Kazuhiko Arase; attribution in header).
- `src/sharing/poster.ts` (new) — pure `posterLayout` (1080×1350 / 1080×1080), `coverCrop`, `posterHeadline`, `drawPoster` (frame + serif headline + tagline + brand + QR card).
- `src/sharing/codec/codec.ts` — snapshot wire packing: cell data quantized to 1 byte/cell, base64url `data64`; decode restores the canonical shape before validation and still accepts a raw `data` array; snapshot-free links byte-identical to M0–M4 behavior.
- `src/engine/config/showConfig.ts` — optional `glyphSnapshots` field + validation (≤64 entries, size ∈ matrix sizes, dims 1–48, data length = w×h, values 0..1, total cells ≤32768).
- `src/engine/engine.ts` — load() consults config snapshots (size-matched, per grapheme) **before** the local glyph source/cache.
- `src/app/editorState.ts` — `configFromState` drops snapshots when the text changes (they described the shared text); unrelated edits preserve them.
- `src/main.ts` — play-route branch at the top of init(); share sheet wiring (variants, clipboard + fallback, navigator.share, QR canvas, poster download via toBlob).
- `index.html` — OG/Twitter meta + theme-color; play chrome / big-play / play-error markup; share sheet markup + styles; footer button is now 「分享」 opening the sheet.
- `public/og-image.png` (new, generated) — 1200×630 branded image from a real engine frame; Vite copies `public/` into dist (verified in dist output).
- `scripts/render-m5.mjs` (new) — poster + standalone QR + OG renders; `scripts/render-entry.ts` exports extended. `m5-preview-*.png` gitignored.
- `tests/unit/m5.test.ts` (new, 20 tests); `tests/e2e/smoke.spec.ts` + share-sheet and play-error specs (Playwright still cannot run in this VM).

## Commands run + real outputs
- `npm run typecheck` — clean.
- `npm test` — **10 files, 142/142 pass** (122 pre-existing incl. MZ's regression suites + 20 M5).
- `npm run build` — JS 100.75 kB raw / **35.61 KiB gzip** (+6.03 over M4: QR encoder + poster + share/play modules), HTML **6.32 KiB gzip** (budget 150 KiB total). `dist/og-image.png` present.
- Bench (headless software rasterizer, this run): M1 cached computeFrame 2.19 ms/frame; rasterize+map+frame 2.23; M2 animated 1.82, frameAt 1.28; M3 worst case renderAt 30.17 ms/frame, frameAt 0.51 — unchanged paths, consistent with M2–M4 disclosures.

## Measured link lengths (origin `https://windowverse.pages.dev`, canvas glyph source = the browser path)
| show | editor URL | play URL | snapshot |
| --- | --- | --- | --- |
| default 我想你了♡ (5 unique graphemes) | 1707 | 1714 | included |
| default, embedded-bitmap source (comparison) | 1096 | 1103 | included |
| 生日快乐 (4 unique) | 1418 | 1425 | included |
| "Happy birthday to you" (12 unique) | 1886 | 1893 | included |
| 27-unique-char CN scroll text | 875 | 882 | **omitted by the 2000-char guard** → sheet notice |
| same scroll text, embedded source | 1494 | 1501 | included (26 snapshots) |

Note the pre-M5 probe: with the raw JSON snapshot shape the default show's link was 2103 chars (over the guard) and a long text overflowed the codec's decoded-size cap outright — the byte-packed wire form is what makes snapshot sharing practical.

## Test coverage highlights (M5)
- Codec: snapshot-free configs round-trip byte-identical in shape (back-compat); snapshots round-trip within quantization error (≤1/255+0.001 per cell); packed form keeps a 12-snapshot EN link < 2000 chars; validation rejects bad size / truncated data / out-of-range values / >64 entries.
- Determinism (the §11 hard requirement): an engine loaded with a snapshot config produces **identical lit text sets** with the local `CanvasGlyphSource` stubbed to return all-0.9 blobs — and a control run proves the stub *would* have changed the show without snapshots.
- Guard: a high-entropy rasterizer + 40-unique-char text trips the omission path deterministically (no font dependence); the plain link still decodes to the full text.
- QR: version/size class + determinism; zero-syndrome on every RS block for 4 payload classes (incl. 500-char and CJK); finder/timing exactness; format info reads back as level M with a valid BCH remainder in both copies; version info (V≥7) BCH-valid; drawQr quiet zone white / finder center black on a real canvas; >V40 payload throws.
- Poster: for both sizes every region is in-bounds, text column and QR card are disjoint, QR + caption sit inside the card; coverCrop symmetry; headline first-line + grapheme truncation.

## Visual verification (headless, real code paths — all inspected by eye)
- `m5-preview-poster.png` (1080×1350) — midnight-gold frame full-bleed with synced reflection, accent hairline, serif headline 「我想你了♡」, letterspaced tagline, brand bottom-left, QR card bottom-right with 「扫码看灯光秀」; no overlaps, generous margins. ✓
- `m5-preview-qr.png` — the **actual default play link** (1707 chars, QR version 34, 153×153): crisp finder patterns, regular alignment grid; **independently decoded with jsQR (dev-only tool, not a dependency): byte-exact match** with the source URL. Smaller codes (V2/V4 samples) also decode exactly. ✓
- `public/og-image.png` (1200×630) — engine frame with a bottom gradient band, serif brand 「天际来信 · WindowVerse」 + tagline, real CJK glyphs (no tofu). ✓
- Defects found while building and fixed: (1) my RS generator-polynomial multiplication had its coefficient positions swapped — caught by my own zero-syndrome check failing, confirmed against the reference implementation's ECC, fixed and re-verified by jsQR decode; (2) the alignment-pattern skip rule was first written geometrically and would have dropped legitimate patterns — replaced with the spec's occupied-center rule; (3) the raw snapshot JSON shape made real links exceed the guard / decoded cap — fixed by the codec's byte-packed wire form (see measurements).
- **DOM caveat (honest, same as M4)**: the play view and share sheet DOM cannot be screenshot-verified in this VM (no Chromium); they are covered by id-matched e2e specs, DOM-free unit tests of every logic path (routing, link building, guard, layout), and code review. MZ's live pass remains the final visual gate for the DOM layer.

## Known limitations
- Snapshot determinism covers the sender's rasterization at the config's matrix size; a recipient config *edited* in the editor drops snapshots on text change by design (noted in SHARING.md).
- Dense links (V30+ QR codes) scan best printed/displayed large; the poster's QR card renders the V34 default link at ~1.3px/module in print pixels — phone cameras handle this at typical poster viewing sizes, and the copy-link path is always available alongside.
- Play view autoplay starts at time 0; a recipient opening a looping show mid-way through someone else's moment is inherent to stateless links.
- OG image is a static brand image (per-show OG images would need a server/short-link service — out of scope while links are fragment-based).

## Next steps (M6)
Export & release per §17 M6: PNG/GIF/video export, PWA, deployment polish.

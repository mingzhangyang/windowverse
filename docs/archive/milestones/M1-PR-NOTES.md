# M1 PR Notes — WindowVerse · 天际来信

## Branch / base
- Local branch `m1-city-engine`, based on M0 + MZ's merged hardening commit (synced locally as 911166b). That commit is preserved untouched; M1 is built on top of it. NOT pushed — parent pushes and opens the PR.
- One inherited file was touched: `src/sharing/codec/codec.ts` — a single type annotation (`readBounded` return `Promise<Uint8Array<ArrayBuffer>>`). Reason: after dependency re-resolution (TypeScript 5.9.3), `tsc` failed on MZ's hardened codec with a Uint8Array generic-variance error that pre-exists M1 (codec logic unchanged, zero behavior change). Without the annotation, `npm run typecheck` cannot pass.

## Scope (M1 only, spec §17 M1)
Core city rendering engine: full building model, layout modes, layered scene, real glyph path with snapshots, engine caching + realtime preview guards, ambient life, preview harness controls. No M2 animation authoring, no new themes (Midnight Gold only, as in M0), no editor (M4), no sharing changes (M5).

## What was built, per spec item
1. **Full building model (§4.1)** — `src/engine/city/city.ts` rewritten: Building gains world x/y, window w/h + gaps, material (glass/concrete/metal), facade (curtain-glass/grid/punched/banded), roof (flat/spire/antenna/stepped/crown), antennaHeight, depth, stratum, ambientLight; WindowCell gains x/y/w/h position, current/target brightness, color, animState, isText, seeded ambient params. The 8 building types map to distinct material/facade/roof palettes; renderer draws side-face shading, roof outlines, stepped tiers, crown caps, antenna masts with slow-blinking red aviation lights, and per-facade grid/banding — buildings no longer read as identical black rectangles (see PNGs).
2. **Layout modes (§4.3)** — `single-tower` (1 display), `twin-towers` (2), `continuous-group` (4–5), `skyline` (≥3 wide hero towers); `recommendLayout()` (per-char→single/twin by length, whole→continuous/skyline, scroll→skyline) + `resolveLayout()` for ShowConfig `city.layout: "auto"`. Deterministic per seed; tested per layout.
3. **Layered scene (§4.2)** — 8 layers with `PARALLAX` factors (sky .05 / far .15 / mid+display .6 / water .6 / foreground 1.15); static layer (sky+stars+moon+far skyline+haze+water base) and structure layer (building bodies+grids) cached offscreen, keyed by seed/size/theme (+layout/world for structure), rebuilt only on key change (renderer stats prove 1 build across frames).
4. **Real glyph path (§5.1)** — `CanvasGlyphSource` is the primary browser source: supersampled (4×) rasterization, soft threshold curve, configurable font stack; `detectFont()` (document.fonts.load raced against a 1500 ms timeout) records `loaded / fallback / unavailable` on the engine and falls back to the deterministic embedded source. **Glyph snapshots**: serializable brightness matrices cached by (char, size, fontId, glyphVersion) — playback never re-rasterizes.
5. **Engine caching + preview (§14)** — new `CityLightEngineImpl` (`src/engine/engine.ts`): load() builds city/glyphs/mappings exactly once (stats counters prove it over 100 frames); `renderAt(t)` is pure timeline evaluation. `Player` harness: rAF loop, `fitCanvasSize` (DPR ≤ 2, ≤ 2,073,600 px), pause on `visibilitychange` with timeline sync (engine clock freezes), resize handling. `QualityScaler`: EMA + streak hysteresis, 3 levels degrading glow size → reflection → particles/post-glow; current level surfaced to the harness UI and bench.
6. **Ambient life** — seeded per-window ambient state: warm residential palette, slow breathing flicker + occasional period-based on/off toggling, all deterministic in (seed, time). Text windows always win the same cell and are clearly brighter (test asserts maxText > 1.5 × maxAmbient; ambient scale follows `lighting.ambient`).
7. **Preview harness** — layout selector (incl. Auto), seed input + lock + regenerate, quality/font/layout/current-unit status readouts, auto-fallback note display. Still a harness, not the M4 editor.
8. **Facade fix found by visual check (§5.2)** — the first headless frame showed 「我」 split across a building gap (columns compressed onto two towers, strokes visually cut). Fix: skyline display buildings are now wide hero towers (≥16 window cols), and `FacadeMapper` places a single glyph that fits on one building entirely on the center-most such building. The re-rendered frame shows 「我」 complete on one facade. This is why the screenshot step exists.

## File map
- New: `src/engine/engine.ts`, `src/engine/renderer/canvasFactory.ts`, `tests/unit/m1.test.ts` (23 tests), `scripts/render-frame.mjs`, `scripts/render-entry.ts`
- Rewritten/extended: `src/engine/city/city.ts`, `src/engine/renderer/renderer.ts`, `src/app/player.ts`, `src/main.ts`, `index.html`
- Extended: `src/engine/glyph/glyph.ts` (font detection, threshold curve, snapshots/cache), `src/engine/mapping/mapper.ts` (single-building placement), `src/engine/config/showConfig.ts` (RENDERER_VERSION 0.2.0)
- Docs: `docs/RENDERING.md` (rewritten), `docs/ARCHITECTURE.md` (M1 additions), `docs/ROADMAP.md` (M1 checked)
- devDependency: `@napi-rs/canvas` (headless verification only; not in the app bundle)

## Commands run + real outputs (this VM, 2026-11-29)
- `npm run typecheck` — PASS (after the codec annotation described above)
- `npm test` — **Test Files 3 passed (3), Tests 39 passed (39)** = 16 M0 (all still green, none changed) + 23 M1. Glyph occupancy unchanged: 我 29.3%, 想 37.5%, 你 26.6%, 了 13.7%, A 17.2%, ♡ 37.1%.
- `npm run build` — PASS: JS 33.94 kB (**gzip 12.27 kB**; M0 was 5.13 kB — growth is the M1 engine/renderer, still 8% of the 150 KiB budget), HTML 1.87 kB (gzip 1.07 kB).
- Bench (seed 42 skyline, 2,664 windows; single-run VM numbers, ±30% run variance observed):
  - M0-style uncached pipeline (rasterize+map+computeFrame ×100): 212.3 ms → **2.12 ms/frame** (M0 baseline was 0.33 ms/frame, but M0's computeFrame did not evaluate ambient life or produce per-window colors — not like-for-like).
  - M1 cached engine (computeFrame only ×100, city/glyph/map built once): 124.1 ms → **1.24 ms/frame** (other runs: 1.07–1.57 ms). Well inside a 16.7 ms frame budget; the remaining cost is per-window ambient evaluation, noted in RENDERING.md as the known hot spot.

## Visual check status — DONE, via @napi-rs/canvas (no Chromium needed)
- `node scripts/render-frame.mjs 42` ran the **real** engine+renderer headlessly (canvas factory injection) and produced:
  - `m1-preview-wo.png` (1280×720, t=1600 ms, 我 hold) — inspected: 「我」 complete and legible on one wide hero tower, warm gold windows, ambient windows scattered and dimmer, moon/stars, varied roofs (crown/stepped/antenna with red blink light), water reflection mirroring the glyph and flipped correctly.
  - `m1-preview-heart.png` (1280×720, t=13600 ms, ♡ hold) — inspected: clean heart on the same tower, reflection point-up in the water (correct mirror), same scene dressing.
- The first render exposed the gap-split glyph described in item 8; the frames above are the post-fix renders.
- PNGs are gitignored regenerable artifacts (kept in the workspace, not committed); rerun the script to reproduce. Playwright e2e still not run (no Chromium in this VM) — the napi-canvas path now covers frame-level visual verification; browser e2e remains for a machine with a browser.

## Known limitations
- Browser-side CanvasGlyphSource with a real CJK font is code-complete but not yet screenshot-verified in a real browser (headless runs use the embedded source by design: `document.fonts` unavailable → status recorded as such). Deterministic cross-device glyph snapshots for shared works remain M5 work.
- Foreground silhouettes are simple dark blocks; street/foreground art direction is M3.
- Only Midnight Gold is wired; camera is slow-zoom-out only; playback modes beyond unit expansion (scroll/morph) are M2.
- computeFrame ambient evaluation is O(windows) per frame (~1.2 ms at 2.7k windows) — acceptable now, indexed ambient is the documented next optimization if window counts grow.
- `scripts/.render-bundle.mjs` is a generated esbuild bundle (gitignored).

## Next steps (M2)
Playback engine: enter/hold/exit effect library per §7, scroll mode, morph transitions (shared-window preservation), timeline seek UI, deterministic export-frame rendering reusing CityLightEngineImpl.renderAt.

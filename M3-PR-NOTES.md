# M3 PR Notes — WindowVerse · 天际来信

## Branch / base
- Branch `m3-visual-art`, base `ecc99b7` (M2 + MZ's merged review fixes synced locally). Local commits only; PR opened by maintainer flow.

## Scope (M3 only, spec §17 M3 + §8 + §9)
Six complete themes as data; window bloom; theme-tinted materials; sky system; deterministic weather with a never-obscure-text hard rule; upgraded water reflection; camera system with text-bounds clamping; foreground "pillars in water" redesign; harness theme/weather/camera selectors; per-theme visual regression frames; docs (THEMES.md new, RENDERING.md rewritten, ROADMAP checked).

## File map
- `src/engine/themes/themes.ts` (new) — complete `Theme` interface + the six themes (§9). A theme is data only; all six run on the same engine.
- `src/engine/renderer/camera.ts` (new) — `cameraAt` (fixed/push-in/pull-out/slow-zoom-out/pan/rise, pure), parallax `layerTransform`/`transformBounds`, `fitLayerTransformToBounds` (exact-fit scale reduction floored at 0.5×, then edge translation correction), `cameraFromLayerTransform`.
- `src/engine/renderer/weather.ts` (new) — seeded `buildWeatherField`, pure `weatherParticlesAt(field, t, W, H)`, `weatherObscuration` structural cap, `resolveWeather` (explicit config wins; `auto` defers to theme; forcing clear = kind `clear` + intensity > 0).
- `src/engine/renderer/renderer.ts` (rewritten) — theme-aware static/structure layers; per-color glow-sprite cache (bounded, clears past 24); text window = glow + body + white-hot core; glass sheen + seeded glass jitter; noir silhouette mode; cloud sprite layer (3 sizes, 3-arg drawImage); two-pass weather (display-building pass alpha-capped); direct-draw reflection (structure two-pass smear + lit windows at 0.6× fill / 0.55 glow with per-column ripple phase + distance-decay veil); camera clamp inside `renderFrame`, recorded in `lastCameraClamp` / `stats.cameraClamps`; foreground shore redesign (`foregroundScreenRects` bases exactly at H); helpers `litScreenRects` / `textBounds`.
- `src/engine/config/showConfig.ts` — validates `theme`, weather kind (incl. `auto`), camera mode (incl. `auto`); defaults weather `{auto, 0}`, camera `slow-zoom-out` (§19); `RENDERER_VERSION` → `0.4.0`.
- `src/engine/engine.ts` — `theme` / `effectiveWeather` / `textColor` (theme wins unless a deliberate non-default, non-theme preset was picked — that keeps its M2 colorway) / `cameraAtTime`; `frameAt` uses theme text color, ambient palette + scale; `renderAt` passes camera/theme/weather/bloom to the renderer.
- `src/engine/animation/animator.ts` — `ambientPalette` threaded into `computeFrame`.
- `src/engine/city/city.ts` — `AMBIENT_COLORS` exported; `mulberry32` accepts string seeds (weather fields).
- `src/main.ts` + `index.html` — harness: theme selector (switching adopts the theme's default preset + effect triple), weather kind + intensity, camera selector; all M2 controls unchanged.
- `scripts/render-m3.mjs` (new) — headless frames: hold of 我 for each theme + winter snowfall （想） + neon heavy rain. `m3-preview-*.png` gitignored.
- `tests/unit/m3.test.ts` (new, 14 tests) + worst-case bench in `tests/unit/bench.test.ts`.
- `docs/THEMES.md` (new), `docs/RENDERING.md` (M3 rewrite), `docs/ROADMAP.md` (M3 checked).

## Commands run + real outputs
- `npm run typecheck` — clean.
- `npm test` — **8 files, 100/100 pass** (85 pre-existing incl. MZ's regression suites + 14 M3 + 1 M3 bench).
- `npm run build` — JS 73.05 kB raw / **24.88 KiB gzip** (budget 150 KiB). `npm run lint` (= tsc) clean.
- Bench (this machine, headless @napi-rs/canvas software rasterizer; two runs, shared-VM variance):
  - worst case full `renderAt` (harbor-lights + heavy-rain ×1.0 + theme bloom, 1280×720, 60 frames after warm-up): **23.00 ms/frame** and **35.17 ms/frame** across two runs; `frameAt` only: 0.51–0.56 ms/frame.
  - M2 benches still pass (animated frame 0.69–3.97 ms/frame across runs).

## Test coverage highlights (M3)
- Theme completeness: every theme resolves every required field (sky/materials/water/post/colors validated); distinctness is structural (≥5 distinct sky tops, ≥4 text colors, harbor band > midnight, exactly one silhouette theme, winter = only dusk + snow default, moonlit moon largest).
- Cache discipline: 12 alternating theme loads → exactly 12 static + 12 structure builds, glow sprites ≤ 25, and the midnight-gold frame's lit set is bit-identical after a full A→B→A round trip.
- Bloom (§8.1, real pixels): for midnight/neon/noir, text-window mean luminance > 1.5× ambient mean; < 25% of text samples near-white clipped.
- Weather (§8.4): particle fields are pure functions of time (same t → identical, different t → different); `weatherObscuration` ≤ 0.35 cap for every kind at intensity 1, fog ≤ 0.16; **pixel test: heavy-rain and snow text luminance ≥ 85% of the clear render** (the hard rule).
- Reflection (§8.5, real pixels): > 50% of text windows show a bright mirrored sample at the computed reflection position in the lit frame; rendering an empty frame through the same scene drops that below 5% — the reflection provably derives from the same frame's lit set.
- Camera (§8.6): endpoint values for all modes; clamp unit test (zoom-2 + pan on wide bounds → clamped, transformed bounds inside frame; identity → untouched); **sweep: 6 themes × 5 modes × progress {0, 0.5, 1} — transformed text bounds stay inside the frame in all 90 cases**; default show resolves to slow-zoom-out with zoom easing 1.06 → 1 (§19 ending).
- Foreground: every silhouette's base is exactly the canvas bottom edge and tops stay in the lowest 20% (near-shore blocks).

## Visual verification (headless, real engine code — all 8 frames inspected by eye)
Default show, seed 42, 1280×720, hold of 我 (t=1600) unless noted:
- `m3-preview-midnight-gold.png` — deep-night sky, small crescent moon top-right (phase shadow clipped inside the disc), warm-gold 我 crisp as individual windows, aligned reflection, foreground blocks on the bottom shore. ✓
- `m3-preview-neon-future.png` — purple midnight sky, teal glass towers with magenta/green ambient dots, **cyan** 我, light-rain streaks, rich reflection. ✓
- `m3-preview-moonlit-city.png` — large silver moon with a clean crescent bite, thin clouds, fog band at the horizon, desaturated facades, silver-white 我. ✓
- `m3-preview-winter-letter.png` — dusk-rose horizon behind the towers, warm residential windows, snowfall visible, warm 我 + reflection. ✓
- `m3-preview-harbor-lights.png` — **wide water band** (horizon visibly higher), mixed blue/pink ambient dots, strongest glyph + building reflections. ✓
- `m3-preview-minimal-noir.png` — pure black; buildings read as faint silhouettes, 我 as crisp white dots, red aviation dots, faintest reflection. Exactly the brief. ✓
- `m3-preview-winter-snow.png` — hold of 想 in falling snow; glyph fully readable through the snowfall. ✓
- `m3-preview-neon-rain.png` — heavy rain over the neon city; cyan 我 still dominant and crisp. ✓
Defects found by looking and fixed before this PR: (1) glow sprite sized by window **height** merged strokes into a blown-out blob — resized by width (3.1×) with a faster-falloff sprite; (2) moon phase shadow disc showed against the halo like an eclipse — now clipped to the moon disc with a corrected offset formula; (3) theme text color was overridden by the factory-default preset's colorway (neon rendered gold) — precedence rule fixed in the engine; (4) camera clamp's scale reduction under-shrank absurd inputs — replaced with the exact fit factor.

## Known limitations
- Worst-case full render (harbor + heavy rain, quality 0) measures 23–35 ms/frame on this VM's **software** rasterizer — above a 60 fps frame budget in that environment. The adaptive QualityScaler degrades glow/weather/reflection load when frame EMA stays high, and browser canvases are GPU-backed; no browser-side measurement exists yet (the VM cannot run Chromium — standing limitation since M1).
- Reflection lit windows are drawn directly on the main canvas (not via an offscreen strip blit): MZ's M2 regression suite pins the observable draw contract (facade-order fills at 0.6×, glow ratio 0.55/0.85), so the §8.5 blur is the layered-alpha structure smear + glow sprites rather than a strip resample. Per-column ripple, squash, distance decay and same-frame sync all hold.
- Scroll-mode glyphs still pass through building gaps while scrolling (M2 disclosed behavior, unchanged); camera clamp bounds are computed from the current frame's text placements only.
- Starfield is baked into the static layer (seeded alpha variation); no per-star twinkle animation.
- The harness weather intensity defaults to the config value (0 = theme default via `auto`); picking an explicit kind at intensity 0 renders it at the field's 0.25 base density.

## Next steps (M4)
Editor & mobile per §17 M4; consider a browser-side perf pass for the worst-case combo (real GPU canvas) once a browser environment is available.

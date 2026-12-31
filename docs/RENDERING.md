# Rendering (M3)

**Which renderer draws a show**, in order:

1. **World space** (`src/engine/renderer/world/`, the default since 2026-12-24) draws letters set in one of the six blueprint cities, with the city's text fit and the U28b camera track. It adapts its resolution to the GPU, but not while somebody reads. How the written windows are kept from flickering, and what a frame costs, is in [STEADY.md](STEADY.md) (Chinese). See [U26f and U26i](../experiments/u26f-world-city/README.md#u26i--设为默认) (Chinese).
2. **Light-first WebGL2** ([U19c](#the-light-first-renderer-in-the-app-u19c-renderer-050)) draws every other letter, and takes over when world space cannot draw or stays slow.
3. **Canvas 2D** draws the rest: no WebGL2, a software rasterizer, the two painted themes. It is also the reference for tests, headless tools and the theme covers.

`?renderer=webgl` and `?renderer=2d` skip world space. The sections below describe the production city of 2 and 3.

## Layers (§4.2, drawn back-to-front in CanvasRenderer.renderFrame)
1. **Sky + celestial** — U14b theme-specific eased gradient, low horizon glow, continuous seeded cloud field, attenuated stars and a spherical phased moon. All baked into the existing static cache, keyed by seed, size and theme. Sky and celestial objects are drawn in separate procedural passes.
2. **Far skyline silhouette** — seeded procedural rooftops/antennas in the theme's `farSkyline` color. Static cache.
3. **Clouds** (§8.3) — folded into layer 1 behind the distant skyline. A bounded temporary raster is baked into the static cache; no per-frame sprite drift or cloud blits. Minimal Noir has no clouds.
4. **Mid buildings** — structure cache: per-material facade treatment (§8.2: glass gradient + mullion overlay, concrete/metal banding tint, side shading, floor banding, roof silhouettes, antennas), unlit window glass with seeded per-window alpha jitter. Noir themes flatten this to silhouettes.
5. **Display buildings** — same structure cache + per-frame lit windows (§8.1) + aviation obstruction lights (slow blink, theme color).
6. **Water + reflection** (§8.5) — water base in static cache; per frame, structure and the *same* lit-window map are mirrored around the horizon (see "Reflection" below).
7. **Weather** (§8.4) — deterministic particle pass (see "Weather" below).
8. **Foreground silhouettes** — near-shore band + low blocks whose bases sit exactly at the canvas bottom edge (M3 redesign; the M1 "pillars in water" read is gone — nothing stands in open water).
9. **Atmosphere** — drifting motes (quality 0 only).
10. **Post** — radial post-glow behind the display facade (theme `glowColor`), then cached vignette (quality < 2) + grain (quality 0) overlays at theme `post` strengths.

Parallax factors (`PARALLAX`): sky 0.05, far 0.15, mid/display 0.6, water 0.6, foreground 1.15. The camera transform (§8.6) is scaled by each layer's factor around the horizon anchor.

## Window light & bloom (§8.1)
Each lit text window is drawn as three parts: a **pre-rendered glow sprite** (per-color cache, bounded at 24 entries), the **color body**, and a **white-hot core** inset (quality 0). No per-window `shadowBlur` anywhere. Glow size follows the window **width** (3.7× at quality 0, 2.7× at quality 1 since U8; 3.1×/2.3× before; scaled by the bloom factor) — scaling by height was tried and merged adjacent strokes into a blob (caught in the M3 frame review). Glass variation: every window's unlit glass has a seeded alpha jitter baked into the structure cache, and lit windows get a seeded glass sheen overlay (skipped for silhouette themes). Tests sample real pixels: text-window mean luminance > 1.5× ambient mean, and < 25% of text samples may be near-white clipped (no blowout).

Facade clarity: the lit pane's halo uses its own sprite (`makePaneHaloSprite`) with the same reach but a tighter radial profile — 0.5 alpha at 14% radius, 0.17 at 30%, a 0.05 tail at 60% — instead of the shared glow sprite's 0.38 at 30%, which filled the gaps between neighbouring panes and melted strokes together. Wall spill (`ART_DIRECTION.wallSpill`) dropped ~40% per theme so the wall around a letter no longer turns into a warm grey haze, and every theme's `water.reflectionAlpha` dropped ~15% (ordering unchanged; harbor keeps the richest water), so the mirrored message no longer competes with the facade.

U16b: [local optical refinement](archive/milestones/U16B-OPTICAL-REFINEMENT.md) keeps this U8 base halo, then softly compresses excess diameter toward 2.1 projected cell pitches independently on each axis, only for bright panes (smooth from zero at brightness .7 to 25% of excess at 1). The body/core, wall spill, broad bloom and reflected halo remain independent and unchanged.

## Reflection (§8.5)
Two passes over one `FrameResult`, so the reflection can never drift from the facade:
- **Structure**: the cached structure layer mirrored in two passes — a sharp pass (alpha 0.35 × strength) and a vertically smeared pass (+1.5 px, alpha 0.18 × strength) — a layered-alpha blur approximation with no per-pixel work.
- **Lit windows**: drawn directly from the frame's lit map with a per-column ripple phase (`sin(t/620 + x·0.045 + seedPhase) · 1.6 px`), vertical squash (theme `water.squash`), text fill alpha 0.6× facade and glow 0.55 (ratios pinned by the M2 regression suite), all scaled by theme strength `reflectionAlpha / 0.5`.
- **Distance decay**: a water-colored gradient veil over the water band deepens toward the bottom, plus rain-aware surface shimmer lines.
A pixel test renders a lit frame and an empty frame through the same scene and asserts the text reflection appears/vanishes with the lit set.

## Weather (§8.4)
`buildWeatherField(seed, kind, intensity, quality)` builds a seeded particle field; `weatherParticlesAt(field, t, W, H)` is a **pure function of time** — no accumulated simulation state, so seeking stays exact (round-trip-tested). Kinds: clear / light-rain / heavy-rain / snow / fog (layered translucent bands painted once per pass). Rain is drawn in two passes: full density behind/around buildings, and a capped pass over display buildings.
**Hard rule — weather never obscures text:** particles whose footprints touch camera-transformed display facades are attenuated as a whole; particle alpha is capped (`DISPLAY_WEATHER_ALPHA = 0.35` back pass excluded; fog bands cap at `FOG_MAX_ALPHA = 0.16`), and `weatherObscuration(field)` exposes the structural cap. Pixel tests assert sampled text luminance under heavy rain (and winter snow) stays ≥ 85% of the clear render.

## Camera (§8.6)
`cameraAt(mode, progress, amount)` is pure: fixed / push-in (→1.07) / pull-out & slow-zoom-out (1.06→1) / pan (±0.028 + 1.02 zoom) / rise. **Hard rule — the camera never crops the current text:** before drawing, the renderer computes the text bounds from the frame, fits the display-layer transform with `fitLayerTransformToBounds` (exact-fit scale reduction floored at 0.5×, then edge-by-edge translation correction), records the outcome in `renderer.lastCameraClamp` (counted in `stats.cameraClamps`), and derives the effective camera from the clamped transform so all layers stay consistent. A test sweeps all 6 themes × 5 modes × 3 progress points and asserts the transformed text bounds stay inside the frame. The default show's camera is `auto` (resolving to midnight-gold's `slow-zoom-out`), so the §19 demo ends on a slow pull-out.

### U28a · Camera for blueprint letters

U28a wrote `camera.track = "1"` alongside
`city.textFit = "1"`. Existing links without the camera revision retain
their original framing. In presentation playback, the new automatic lens keeps the director's existing opening and page timings.
The opening chooses one lit pane from time zero in the authored projection.
Both backends crop the composited image around that address and fade out
the close-up sash as the skyline comes into view. The crop follows the effective display transform after safety fitting.
The sash and shade use the city palette. The crop ends before
the first text frame. Skipping to the body bypasses it.

`letterCameraAt` samples the bounded presentation position across all
pages. The pan, push and rise use the composition's travel limits. Minimal
Noir keeps its fixed framing throughout, including the opening. The camera holds over the final tenth
of a single pass and the return. Loops settle back to the entry pose
before wrapping. Reduced motion skips the crop and travel and retains
the presentation's gradual lighting changes.

Each directed frame combines the projected whole-letter envelope (including every
scroll cell) with live text bounds. The fit reserves two pixels and the
near shore's highest silhouette at neutral and requested transforms.
The same city and display grid serve every shot.

Run `npm run dev -- --host 127.0.0.1` and then
`node scripts/render-u28a.mjs --verify --animate` with Playwright Chromium
and FFmpeg. Set `CHROMIUM` for a system executable. The Canvas 2D check
samples every 30 fps frame, including entry and exit, and compares the
effective text bounds with the viewport and transformed shore.

| Midnight Gold · seed 20261129 | 16∶9 | 9∶16 |
| --- | --- | --- |
| 萬家燈火想念你 | [Motion](assets/u28a/zh-wide.webp) · [Frames](assets/u28a/zh-wide.jpg) | [Motion](assets/u28a/zh-portrait.webp) · [Frames](assets/u28a/zh-portrait.jpg) |
| Through the lights, I miss you. | [Scroll](assets/u28a/en-wide.jpg) | [Scroll](assets/u28a/en-portrait.jpg) |
| 萬家燈火想念你 · reduced motion | [Frames](assets/u28a/reduced-wide.jpg) | [Frames](assets/u28a/reduced-portrait.jpg) |


## Caching (§14)
- `CityLightEngineImpl.load()` generates the city, glyph snapshots and facade mappings **once per config**. `renderAt(t)` only evaluates the timeline + `computeFrame` and draws — proven by engine stats counters in tests (1 city generation / 5 rasterizations / 5 mappings across 100 frames).
- Glyph snapshots: `GlyphSnapshotCache` keyed by `(char, size, fontId, glyphVersion)`; a snapshot is a serializable brightness matrix (`serializeSnapshot`/`parseSnapshot` roundtrip-tested).
- Static layer cache key: `static|seed|WxH|theme`. Structure cache key adds layout/worldWidth/building count. Both rebuild only when their key changes (renderer stats expose build counts); theme switching therefore costs exactly one rebuild per layer per switch and leaks nothing (M3 test: 12 loads → 12 static + 12 structure builds, glow sprite cache ≤ 25 entries).
- Weather fields rebuild only when `(seed, kind, intensity, quality)` changes.
- Window screen geometry is precomputed per (city, size) — the per-frame loop iterates only lit windows.

## Adaptive quality (QualityScaler)
EMA of frame render time with streak hysteresis:
- sustained EMA > 34 ms (45 frames) → degrade one level; sustained EMA < 18 ms (60 frames) → restore one level. Since U18c (art first) the scaler only steps in when a device really cannot keep up: a 30 fps-class device keeps full quality, and only `saveData` starts a session at level 1 (phones and low-core devices start at level 0).
- Level 0 (high): glow sprite 3.1×, structure + lit reflection, weather full counts, motes, post glow, vignette + grain.
- Level 1 (medium): glow sprite 2.3×, reflection on, weather counts × 0.6, vignette on, no motes/post glow/grain.
- Level 2 (low): no glow sprite, no reflection pass, no vignette/grain, weather counts × 0.3 (water base only).

## Canvas sizing
`fitCanvasSize()`: DPR capped at `STAGE_DPR_CAP` = 3 and total pixels capped at `MAX_CANVAS_PIXELS` = 14,745,600 (a 5K panel, 5120×2880). A 3× phone draws at its native density and a 2× desktop or 4K stage is not resampled by the browser. History: DPR 2 and 2,073,600 px at M1, 4,147,200 px after the facade-clarity pass, then U18c raised both because the art takes priority over frame cost. `CANVAS_AREA_LIMIT` = 16,000,000 is a hard limit on any single canvas (iOS Safari refuses canvases above ~16.7 MP): the stage, the supersampled structure cache and a ×2 frame export all stay below it. `QualityScaler` sheds per-frame effects but never resizes the backing store, so on slow hardware the fill cost of a large store remains.

**Cover landing.** The editor landing (blank composer) scales the stage up with a CSS `transform` until it covers the window. Since 2026-12-28 an upright window uses a 6:13 frame ([EDITOR.md](EDITOR.md)), so a phone needs almost no enlargement and gets its full density; the portrait figures below describe the 16:9 frame it used before, which `?blueprints=0` still shows. The backing store used to follow the untransformed box, so the browser stretched the bitmap 1.11× on a 16:10 desktop (1440×900) and 3.85× on a portrait phone (390×844). While the transform is above 1, `Player.cover` makes `fit()` use `coverCanvasSize()` (src/app/player.ts): the displayed rectangle at the device's density, at most `COVER_PIXEL_BUDGET` = 1.5× the pixels of a stage that just fills the window (the stage `?bench` draws; U9's enlarged stage uses the same factor), and never above `MAX_CANVAS_PIXELS`. Desktops and landscape windows now get full density. A portrait phone goes from 0.26 to 0.62 of it (3×: 1170×657 → 2813×1580, 0.77 → 4.44 MP). The landing pauses the continuous rendering loop; ambient colour sampling can still run periodically. The costs are memory, roughly 30–40 B per backing pixel across the 2D stage, the GL float targets and the painted foreground (about 25–30 → 140–175 MB on a 3× phone), and one larger first frame. The first keystroke returns the stage to its ordinary size. The shared GL drawing buffer also trims when a scene drops to at most half its own peak pixel demand and the shared allocation is at least twice the requested area; a separate small preview does not trigger a trim merely by drawing. The GL path still renders at most 4K (`GL_MAX_PIXELS`) and scales up above that, for example a 1920×1200 window at 2× (landing 4267×2400, GL 3840×2160).

## Perf budgets
Desktop 60 fps / mobile 30 fps targets (spec §14); initial JS ≤ 150 KiB gzip (M3 build: 24.90 KiB). Measured frame costs are in [archive/milestones/M3-PR-NOTES.md](archive/milestones/M3-PR-NOTES.md), including the worst case (harbor-lights + heavy rain + full bloom, full `renderAt` on the headless software rasterizer). Known hot spot: `computeFrame` evaluates ambient state for every window per frame; an ambient index is future work if profiling demands it.

## Headless verification
`node scripts/render-frame.mjs [seed]` (M1/M2 frames) and `node scripts/render-m3.mjs [seed]` (M3: one hold frame per theme + winter snowfall + neon heavy rain) bundle the real engine with esbuild, inject `@napi-rs/canvas` via `setCanvasFactory()`, and export 1280×720 PNG frames. The engine itself has no DOM dependency (spec §13) — the browser is just one canvas host.


## U3 — cinematic art direction

The visual-only art profile (`src/engine/themes/artDirection.ts`) adds
two aspect-relative, bounded distant skyline tiers, atmospheric depth and
theme-specific architecture/water/weather finish. The skyline generator
consumes an independent seeded RNG; city generation, display facades,
glyph placements, timing, camera clamp and window/reflection brightness
ratios are unchanged. All background and material detailing remains in the
existing static/structure caches (no new full-screen cache). Star, moon,
haze, roof and facade detail sizes scale with frame dimensions; this keeps
U2's generated 384×216 covers and portrait/export frames consistent.
Water glints are a bounded 10/16-rectangle pass and never introduce a
second lit map. Rain/fog tint follows the theme; rain intensity reduces
alpha as well as density while the existing display-facade cap is retained.
Minimal Noir keeps the silhouette-only treatment. Quality levels, bounded
canvas sizing, weather text protection, and deterministic seeking remain.

Run `node scripts/render-u3.mjs` to render the real engine at 960×540 and
540×960 for all six themes; CI publishes twelve PNG frames, a contact sheet
and render counters as `u3-art-direction`. U2 covers are automatically
regenerated by the normal build. This is a visual review, not a frozen
golden image claim. Existing saved configurations and links decode exactly
as before and use the refreshed art; legacy pixel-for-pixel visual fidelity
is not guaranteed across this art refresh.

## U7 · Firework words

A Latin word longer than eight letters (or a short word the facade cannot
hold) is written in the sky by firework sparks (`renderer/fireworks.ts`).

- **Layout** (`planFirework`, once per load): the word's proportional
  letters (the same trimmed glyphs as facade words, one column apart) become
  dot targets. The dot pitch makes a cell square on screen for the stage
  aspect (`pitchX = pitchY · 0.74 · worldWidth / (worldHeight · aspect)`),
  at most 7.5 world units (about half a window row). The word sits above
  every roof and antenna it covers, below the frame top, centred over the
  display towers; candidate positions to the sides, and on either side of
  the moon, are scored so a larger pitch, one line, the centre and a clear
  moon win. A word too wide for the sky gets a smaller fitted pitch and up
  to four stacked lines (preferring a hyphen), each its own shell. Dense
  glyphs are area-max downsampled and oversized words are paginated at glyph
  boundaries before target allocation, with at most 24 graphemes per page.
  Each page fits the viewport; if a budgeted chunk cannot fit in the sky,
  it can use a flash-free foreground fallback instead of further splitting.
  The deterministic page-count bound reserves at least 300 ms wall-clock
  per possible page at 4× playback, extending hold only as needed.
- **Motion** (`fireworkAt`): closed-form in segment-local time with seeded
  randomness (show seed, unit index, shell, dot) — no simulation state, so
  seeking, frame export, posters and recordings are exact (tested: seek away
  and back, and a fresh engine, give identical sparks). Launch with a short
  decelerating trail; one flash; a round burst (uniform disc, round on
  screen); sparks swing onto their dots with an ease-out. U16c blends burst
  brightness into each target's actual gray ink, then keeps the formed word
  fixed on the dot lattice with restrained 90–100% scintillation. Decoration
  recedes earlier; the word dims monotonically for the first 40% of the exit,
  then a willow fall grows short, path-registered streaks from zero alpha.
  Formed dots are drawn at 0.58 × the dot pitch. ≤600 particles per frame
  (target dots first, with bounded decorative sparks, rocket trails and willow
  streaks). Oversized pages fade only at the unit edges, without launches
  or burst flashes. See [U16c](archive/milestones/U16C-FIREWORK-TYPOGRAPHY.md).
- **Drawing**: in the display layer (same parallax as the towers), before
  the structure cache, so shells rise from behind the towers (except the
  no-open-sky foreground fallback); the burst
  flash is drawn with `lighter` after the windows, so the facades are lit
  for a moment. The reflection pass mirrors sparks and flash before the
  mirrored towers. Sparks reuse the cached glow sprites (no `shadowBlur`, no
  new render loop); quality 2 draws cores only. Colour = the show's text
  colour (theme or custom). The camera clamp treats the word's bounds like
  lit text, so camera motion never crops it.
- Rain and snow are drawn over the sky as before.

## U8 · Letter prominence

- **The city holds its breath** (`animation/hush.ts`, applied in
  `engine.frameAt`). While a unit is lit, ambient windows ease to the
  theme's `ART_DIRECTION.hush` (45–60%) over 300 ms of show time; they
  relax with the exit. Between two units the city only half exhales
  (`HUSH_BETWEEN = 0.5`), using a shared boundary scale derived from the
  brighter of both units' targets (also at loop wrap). A non-looping show
  returns fully at the end. If any segment is too short for a 3 Hz pulse
  at maximum playback speed, or reduced motion is active, the city stays
  at the faintest unit's hushed scale throughout, including the endpoints.
  This preserves text contrast and avoids modulation or speed-change jumps.
  The hushed level is also capped at `HUSH_CEILING` (0.62) × the
  unit's mean lit text brightness × `lighting.brightness`, which keeps
  glyph windows ≥ 3× the mean of other lit windows during hold for every
  theme, faint glyphs (♡) and the ambient slider at maximum (unit-tested).
  Fireworks and scroll units hush the city too. The level is closed-form
  in the schedule position: seek, frame export, poster and recording match
  the screen.
- **Stronger glow**: text halo alpha 1.0 (was 0.85) and wider (above). The
  reflection halo keeps the calibrated 0.55 : 0.85 ratio
  (`REFLECTION_GLOW_ALPHA`). Very light neutral colors have render-only
  headroom (peak channel 240 for the body/halo and a soft-white core) to
  keep overlapping glow from clipping; authored colors are unchanged.
- **Wall spill**: per display tower, one glow sprite sized to the lit text
  on that tower and weighted by its brightness is composited as a soft
  tint (`source-over`, clipped to the tower) under the windows, at
  `ART_DIRECTION.wallSpill`. Towers with fewer than 8 lit text windows get
  none. Quality < 2.
- **Reflection shimmer** (quality 0): a sparse, travelling horizontal
  glint over mirrored text windows, `reflectionShimmer(x, y, t)` —
  closed-form, no state.
- Visual QA: `node scripts/render-u8.mjs [dir]` renders every theme at
  rest, at the hold of 我 and of "Miss", plus a contact sheet.


- **U18a note.** Interactive players (editor stage, recipient view, video)
  now run the prologue envelope (`animation/presentation.ts`): the city is
  hushed once, after its bustling opening, and stays at the faintest unit's
  hushed scale for the whole letter. The per-unit breathing described above
  only applies to raw engines (poster, samples). See
  [archive/milestones/U18A-CITY-HOLDS-ITS-BREATH.md](archive/milestones/U18A-CITY-HOLDS-ITS-BREATH.md).

## U11 · Light that emits

The U11 acceptance review found the scene correct but matte: lit windows
were cream rectangles composited `source-over`, unlit glass was a uniform
pale grid (the city read as wallpaper), and the water held a crisp mirror.
U11 makes the message *emit* light:

- **Light bloom** (`buildLightBloom` / `compositeLightBloom`, quality ≤ 1).
  Lit text windows are painted into a ¼-size buffer, halved twice with
  bilinear filtering (a portable wide blur — no `ctx.filter`, which Safari
  lacks), and the three tiers (weights 0.2 / 0.5 / 0.75 + 0.55·fill, where
  fill = how much of a full sentence is lit) are folded into one ¼-size
  image together with a **light dome** — a low ellipse of the theme's glow
  colour around the text. The image is added with `lighter` in two halves
  split at the screen horizon: the sky half goes **before** the opaque
  window bodies (halo around each window, centres never clip to white — the
  M3/U8 blowout tests still hold), the water half goes **after** the
  reflection pass. Only the texel region that can hold light is blitted.
- **Water light pillars.** One broken, swaying streak per lit facade
  column (`forEachPillarDash`, closed form in time), drawn into the bloom
  buffer; at quality 0 the wave crests add crisp near-white glints
  (`drawWaterGlints`) over the reflection.
- **Darker, grainier facades.** Unlit glass alpha is now
  `0.2 + floor·0.28 + jitter²·0.22` (+0.35 on ~7% of panes that catch the
  sky): whole floors vary, most glass is dark, so ambient lights read as
  individual lights and the message has real darkness behind it.
- **Moon.** The phase shadow is a feathered radial terminator (a hard disc
  read as a bite), and the single grey dot became five faint maria.
- **Editor ambient light** (`src/app/stageAmbient.ts`): a 32-texel copy of
  the stage, refreshed every 160 ms and CSS-blurred behind the canvas, so
  the show's light spills onto the page. Hidden in play view, immersive
  mode and fullscreen; never part of exports.

Cost (headless software rasteriser, `renderAt`, default show mid-scroll):
1280×720 ≈ 22–24 → 24–26 ms, 1920×1080 ≈ 35–38 → 42–44 ms. On GPU-backed
browser canvases the up-scaled blits are nearly free; the CPU cost is the
fill count, which the column-merged pillars keep to roughly one dash run
per lit column. Headless Chromium editor: 59–60 fps desktop and phone.

## U12 · Material: near shore, air and grain

U12 gives the scene material without adding any art assets or an external
pipeline. Everything is generated in code from the show seed and baked into
cached layers.

- **Near shore** (`renderer/foreground.ts` → `planForeground`, painted by
  `paintForeground`). The loose black boxes are now a stone quay along the
  bottom edge: a pale coping edge with a shadow under it, staggered block
  joints on the quay face, and an iron railing (posts plus top and mid
  rails). The city's foreground shapes are unchanged in geometry: they
  become solid parapet segments in the railing, with their base exactly at
  H (`foregroundScreenRects`, M3 test unchanged). The opaque quay still
  starts where it did (tallest shape + 0.008 H, or 0.964 H with no
  shapes), so the U11 water-occlusion contract holds. Lamp posts (a lantern
  core, a small radial halo and a light pool on the coping), one seeded
  tree and one low boathouse roof stand **only beside** the display towers.
  The x-range of the display towers plus a 0.045 H margin is kept clear
  (unit-tested), so nothing tall covers the message or its reflection and
  pillars. All sizes are fractions of H. minimal-noir keeps only the quay
  and railing. The near shore is baked into its own cache (`foregroundFor`,
  keyed by structure key + shape signature) and drawn with one 3-argument
  `drawImage` per frame under the foreground parallax. Before U12 it was
  a handful of per-frame rects.
- **Aerial perspective** (`atmosphericHaze`, `airRgb`). Each mid-ground
  tower gets a haze of the air colour (the sky's horizon tone with 25%
  of the theme haze light): `ART_DIRECTION.atmosphere × (0.45 + 0.55 ×
  far)`, where far comes from the city depth (0.25 far … 0.55 near). It
  goes on top of the tower `source-atop` in the structure cache, so the
  roof and antenna are included and the sky around them is not. The haze
  is a vertical gradient (72% at the roof, 100% at the foot). A low mist
  band (`atmosphere × 0.5`, the bottom 7.5% H above the horizon) sits at
  the foot of every tower. On display towers it starts below the lowest
  window, never over a letter. **Display towers get no haze** (tested on
  pixels: their wall luminance is unchanged), and ambient lights on hazed
  towers are drawn at `1 − 0.9 × haze` (`ScreenWin.fade`), so text
  outshines the city a little more than before. All values are alphas,
  independent of resolution. The mirrored structure in the water carries
  the same air.
- **Facade grain** (`renderer/materials.ts`). One seamless tile per
  material, generated at load from integer hashes and periodic value
  noise (no `Math.random`): concrete is mottled with speckle and sparse
  vertical weather stains; glass has tall uneven reflection patches and a
  faint ripple; metal is brushed in fine horizontal streaks over soft
  panels. Texels are a *signed* overlay (white or black with alpha), so one
  pattern fill both lightens and darkens. Tile size is 0.3 H (48–384 px),
  so features scale with the frame. Each tower fills its body with the
  material pattern, offset per tower so neighbours never repeat. Every
  floor gets a faint slab shadow under its spandrel. All of it is in the
  structure cache. Canvases without `createPattern` / `putImageData` skip
  the grain (typeof-guarded). Same seed + same size → identical pixels
  (tested).
- **Hot loop**: `drawLitWindows` now sets `fillStyle` only when the colour
  changes.

Cost: the structure and near-shore caches are rebuilt only on a
seed/size/theme change. Per frame, the only additions are one blit for the
near shore (≈0.05–0.08 ms at 1280×720, measured against the old per-frame
rects at ≈0.04–0.05 ms) and a multiply per ambient window.

Measured (headless @napi-rs/canvas, `renderAt` at the hold of the default
show, slow-zoom-out camera, quality 0; median / mean over 120 frames, two
alternating runs each), main → U12:

| frame | midnight-gold | neon-future (rain) | winter-letter (snow) |
| --- | --- | --- | --- |
| 1280×720 | 7.3 / 22.7 → 7.6 / 22.8 ms | 8.1 / 24.2 → 8.2 / 23.8 ms | 9.3 / 24.8 → 9.3 / 24.7 ms |
| 1920×1080 | 10.9 / 43.5 → 9.3 / 41.0 ms | 9.8 / 44.1 → 10.2 / 45.5 ms | 10.6 / 42.7 → 11.0 / 44.4 ms |

The differences are within run-to-run noise. The mean is dominated by
occasional ~14 ms flush stalls in the software rasteriser. Headless
Chromium production build: editor 1440×900 ≈ 39 fps on both main and U12
(this container's software GPU); phone 390×844 and the recipient `#p=`
page ≈ 60 fps on both; no console errors.


## Facade clarity (renderer 0.4.18)

The towers looked grey and soft: concrete message towers lifted to ≈RGB(78,72,70) against a (6,13,28) sky, light-tinted panes brighter than their wall, speckle grain magnified into sandpaper, and a stage drawn at ~1.73× then stretched by the browser. Five passes, all inside the existing caches (no new per-frame work):

1. **Resolution and pixel grid.** `MAX_CANVAS_PIXELS` doubled (see *Canvas sizing*). `computeSceneGeometry` puts tower edges on whole pixels; panes of at least `PANE_SNAP_MIN` (4 px) snap with one uniform size per tower (the gaps absorb the rounding), smaller panes keep exact geometry so dense glyphs and text extents at cover sizes are unchanged. Stage-size hairlines are whole pixels. A supersampled structure cache for camera zoom was considered and rejected: bilinear resampling at zoom 1.00–1.07 costs about the same one-pixel edge as vector antialiasing, not worth 2.25× cache memory.
2. **Light around letters** (see *Window light & bloom*): a dedicated pane-halo sprite with the energy held near the pane, ~40% less wall spill, ~15% weaker water reflections.
3. **Night glass** (`renderer/glassPainter.ts`). Glass has no colour of its own at night: the shaft is a dark mirror of the sky (deep at the top, the far shore at the foot), tinted by a per-tower coating; it shows reflected towers opposite and the moon streak, both shifted a little at every floor (no two panes are flat); vision panes are darker than the frame; mullions and transoms sit in the snapped pane gaps; a cool rim marks the lit corner. On message towers reflections are faint and there are no reflected or interior lights, which could be mistaken for letter cells.
4. **Night stone and metal.** `gradeStone` pulls the light's colours toward the sky's hue and a night value (applied to the colours, so wall, side face and crown stay one material); a warm street bounce rises from each wall's foot; a cool rim marks the corner facing the key light. Windows in stone are recesses — darker than the wall, with a lintel shadow above and a faint lit sill below on panes ≥ 4 px. Grain speckle is faint (concrete 0.32 → 0.12, glass/metal 0.14 → 0.06), concrete mottling stronger, stains fade across their column instead of starting at a hard edge.
5. **Floodlit crowns.** Every crown tier is lit from below: its foot takes the theme's crown light and fades to the dark tip, so tops separate from the sky. Geometry and firework envelopes are unchanged.

What each theme builds with, and its glass, stone and crown light, is data in `themes/facadeDirection.ts` (`FACADE_DIRECTION`). Before/after, real engine, 1600×900, quality 0: [facade-clarity-before-after.jpg](assets/art-of-light/facade-clarity-before-after.jpg).

## Rooftop crowns (renderer 0.4.19)

A pass over every theme's crowns, all inside the cached structure layer (no per-frame work):

1. **Crowns stand on the facade.** Legacy setbacks no longer reach below the facade top (their floodlit foot showed as a band over the cornice and top window row). A stepped crown rises at most `steppedCrownRise` — 17% of the height but never more than a fifth of the width — so a tall message tower gets a crown, not a second building; each tier has a rim.
2. **Masts rise from their crown.** On Midnight Gold finials and Neon Future blades the mast starts at the crown's roofline (`neonCrownHeightAt`) and has no cross-arm; the tip and its aviation light are unchanged.
3. **Side faces.** Every crown casts a receding side in the body's side-face tone: its silhouette (from its own paint routine, via a small scratch canvas) is swept one copy per pixel of depth, so pointed roofs keep a single apex.
4. **Simpler Neon Future crowns.** A single-pitch blade, two flat stepped tiers instead of the notched split crown, and a thin flat sky deck instead of a hammerhead; decorative crowns rise at most 24 units, finished with a thin cyan lip.
5. **Firework clearance.** `roofEnvelope` counts stepped and crowned roofs, so sky lettering is placed above them, not across them.

## Facade sharpness under camera motion (renderer 0.4.22)

Every theme except Minimal Noir moves the camera slowly (zoom 1.00–1.07,
plus pan). The cached architecture used to be a 1× bitmap that the camera
blew up and resampled every frame, which cost about 30% of the facade's
fine detail (pane edges, mullions, trim): horizontal-Laplacian RMS 27.7
moving vs 39.4 fixed at 1600×900, midnight-gold.

- `buildStructureLayer(…, supersample)` paints the same 1× scene into a
  k× canvas under `scale(k, k)`. Every coordinate, rounding rule and
  hairline stays in stage pixels, so with a fixed camera the result is
  unchanged.
- `structureSupersample(W, H)` picks k ≤ 2 within
  `STRUCTURE_SUPERSAMPLE_BUDGET` (16 MP since U18c; it was 11.6 MP): stages up to 4 MP get 2×,
  larger ones less, and none below 1.25×.
- The frame draws the cache scaled down with bilinear smoothing. From a 2×
  source at about 0.5 scale this is close to a box filter. It is sharper and
  cheaper than the mipmapped `"high"` path (moving-camera detail 31.3 with
  "high", 35.4 with bilinear).
- The water reflection is blurred by design. It blits a 1× copy, made once
  per structure build, so its 5–7 strip blits cost the same as before.
- Moving-camera detail is now ≥85% of fixed (≈70% before). This is pinned by
  `tests/unit/u18b-facade-sharpness.test.ts`. Headless cost is about +5 ms per frame
  at 1600×900 on the CPU rasterizer. A GPU canvas samples the larger
  texture at little extra cost.

## Art first: density, ceiling, recording (U18c, renderer 0.4.22)

The product rule is now that the image comes before frame cost.

- **Native density.** DPR cap is 3 (`STAGE_DPR_CAP`), shared by the player, the editor stage and the full-bleed enlarged layout (`enlargedPixelBudget`). An iPhone-class 3× screen gets a 1122×1992 backing store for a 374×664 CSS stage, with no browser upscale.
- **5K ceiling.** `MAX_CANVAS_PIXELS` is 14.7 MP. `CANVAS_AREA_LIMIT` (16 MP) bounds every canvas: the stage, the supersampled structure cache (`STRUCTURE_SUPERSAMPLE_BUDGET`) and frame export, which shrinks a ×2 export that would cross it (a 3840×2160 stage exports at 5333×3000, not 7680×4320).
- **Full quality by default.** Only `saveData` starts at quality level 1. The scaler's thresholds moved to 34 ms / 18 ms (see *Adaptive quality*).
- **Recording.** `captureStream(RECORD_FPS = 60)` and an explicit `videoBitsPerSecond` from `recordingBitrate(w, h)` = clamp(w·h·fps·0.12, 12, 60) Mbit/s. A 1080p stage records at about 15 Mbit/s and a 4K one at about the 60 Mbit/s cap, so camera drift and window light stay crisp instead of falling to the browser's default bitrate.
- Pinned by `tests/unit/u18c-art-first.test.ts`.

## Finer letters: windows follow the glyph matrix (U18d, renderer 0.4.23)

A 16×16 glyph renders strokes in coarse steps. A larger matrix on the same window pitch would need towers 1.5–2× taller, so instead the window pitch shrinks with the matrix: `windowScale(m) = 16 / max(16, m)`, applied by `windowMetrics` to pane, gap and pitch (facade margins stay in world units). A 24- or 32-cell glyph then covers the facade a 16-cell glyph did, at 2.25× or 4× the windows. The default is 24.

- **Same skyline.** `CityGenerator` plans the classic 16-matrix city alongside, from a second copy of the seed stream, and `buildBuilding` advances the city stream by the classic grid's draws (finer panes draw from a per-building stream). Roofs, depths, gaps, antennas and theme plots are identical at 16, 24 and 32; only display heights snap to their own row pitch (within a few world units).
- **Classic unchanged.** At 16 (and 8) nothing changes: same geometry, same RNG path, same frames.
- **World-scale rhythms.** Facade rhythms written in panes keep their world spacing through `bayCells`: curtain mullions every 3 classic panes, bands every 4, deco and neon courses every 6, moonlit piers every 4. The portrait display rhythm steps by two classic rows.
- **Light in world units.** Pane glow sprites already scale with the pane. The U16b halo limit follows the pitch (`localHaloLimits(…, windowScale)`). Bustle office suites span 3 classic panes (`suiteCols`). Ambient lights keep their share of panes, so wall luminance per area is unchanged.
- **Motion.** Scroll moves `9 / windowScale` columns per second, gravity-fall and disintegrate exits move by cells × 1/windowScale, so text travels the same on-screen distance.
- **Cost.** 2.25× the windows at 24 (4× at 32): about +15% frame time headless at 1920×1080 for 32. Accepted under the art-first rule (U18c).
- Pinned by `tests/unit/u18d-fine-glyphs.test.ts`.

## The city keeps living (U19a, renderer 0.4.24)

Night photographs of real waterfront cities were the reference: [Baltimore Inner Harbor](https://commons.wikimedia.org/wiki/File:Baltimore_Inner_Harbor_Skyline_Night_Panorama.jpg) (CC BY-SA 3.0), [Hong Kong harbour](https://commons.wikimedia.org/wiki/File:Hong_Kong_Harbour_Night_2019-06-11.jpg) (CC BY-SA 4.0), [Hong Kong skyline](https://commons.wikimedia.org/wiki/File:Hong_Kong_Night_Skyline.jpg) (CC BY-SA 3.0) and [Pittsburgh](https://commons.wikimedia.org/wiki/File:Pittsburgh_skyline_panorama_at_night.jpg) (CC BY-SA 4.0), all on Wikimedia Commons. They were studied, not copied, and are not in the repository. What they share and the scene lacked:

- Hundreds of lit rooms on every tower, in clusters (whole office floors, single flats), each a small bright rectangle with a lit ceiling, and some behind curtains or blinds. Our mid-ground towers went almost dark during the letter (660 lit panes at alpha ≈ 0.07 in Midnight Gold).
- Dark glass. A curtain wall at night is near black, and its mullions barely show. Ours read as pale grid paper (wall luminance 43 against a sky of 16).
- A bright, continuous string of street lamps and traffic along the waterline at the towers' feet, each light throwing a long, broken streak down the water.
- Lit edges and crowns: LED corner strips and floodlit tops that draw the skyline's silhouette.
- A warm glow over the city, and distant lights after the prologue as well as during it.

Changes, all data-driven per theme (`ART_DIRECTION[id].afterHours` and `.nightLife`, `FACADE_DIRECTION` glass and crown values):

1. **After-hours rooms** (`computeFrame` `cityLights`). The prologue's own office suites (`bustleWeight`, same seeds) stay partly lit through the letter on non-display towers only, at the mean level of the hushed ambient windows (`AFTER_HOURS_MEAN` × ambient scale). The hush still governs the letter: the U8 test (glyph windows ≥ 3× other lit windows, every theme) holds. Midnight Gold: 660 → 1,202 lit panes during the letter, mean brightness unchanged (≈ 0.10).
2. **Room tone curve** (`ambientPaneAlpha`). Below `ROOM_KNEE` a lit room is lifted on a 0.42 gamma (a dim room is still a lit room, not grey paint); above it, and on message towers, the curve is the old linear one. At quality 0, panes ≥ 3×4 px get a ceiling-light band, and a seeded fifth of them a curtain or half-drawn blind. The water reflection keeps its 0.6 ratio to the pane.
3. **Darker message glass.** `GlassProfile.displayValue` (0.66) darkens the display towers' glass and `displayFrame` (0.55) quiets their mullions, so the letter sits on dark glass. Empty display wall 43 → 33; with the letter lit 50 → 40.
4. **Street life** (`renderer/nightLife.ts`). Seeded lamps along the far shore (sodium, warm white and LED mixes per theme, gas-gold in the old towns, grey in Noir) are baked into a thin strip canvas once per layout and blitted additively; cars are closed-form in show time (headlights one lane, tail lights the other) and wrap around the frame. Each lamp casts an irregular broken streak down the water, driven by the shared wave field (`waterMotion`, `waterShift`, `waterDepth`). Lamps and streaks under the message towers are kept quiet so the mirrored letter stays clean. None of this enters the `FrameResult`. Painted Night and Starry Night have no cars; Noir keeps a sparse, grey row.
5. **Lit edges and crowns** (`paintNightAccents`, structure cache). A seeded share of non-display towers (`nightLife.edge`) gets an LED corner strip, a floodlit band under the roofline, or both, in the theme's accent colours. Midnight Gold's Deco crowns get lit lancet slits on their upper tiers and a warmer floodlight; its stone is a little darker with a stronger street bounce.
6. **Persistent city glow.** Sky glow and distant lights no longer go dark when the prologue ends: they hold at the theme's `nightLife.skyGlow` / `.distant` level and rise to the bustle level during the prologue.

Laplacian RMS (a sharpness proxy, Midnight Gold letter frame, 1600×900): 15.9 → 16.6. Tried and reverted: a tighter pane-halo sprite and reweighted bloom tiers. Neither made a visible difference, and both broke the U16b halo compression test. The post-grain tile is stretched from 128 px, but at an effective alpha ≤ 0.0045 it does not soften the frame, so it was left as it is.

- **Cost.** Worst-case bench (Harbor Lights, heavy rain, bloom, 1280×720, headless software rasterizer), three alternating runs each: ≈ 31 → 35 ms per frame, about +13%. Nearly all of it is small `fillRect` calls: the extra lit rooms and their reflections, ceiling bands, and the water streaks (the near-shore run of each streak is one rect; dashes too faint to change a pixel are skipped). The distant-lights cache, now drawn every frame, holds only its band (pixel-identical, a third of the blit). This is over the U13 plan's 10% guideline and is accepted under the art-first rule (U18c). `QualityScaler` sheds the extra work on slow devices: room interiors are drawn at quality 0 only, cars, streaks and sky glow at quality < 2; the lamp strip, accents and crowns live in caches.
- Before/after (real engine, 1600×900, prologue then letter at 4 s, quality 0, plus a 1:1 crop): [u19a-city-lights-before-after.jpg](assets/art-of-light/u19a-city-lights-before-after.jpg).
- Pinned by `tests/unit/u19a-night-life.test.ts`; the letter's lead by `tests/unit/u8-letter-prominence.test.ts`.

## Experiment: a light-first renderer from scratch (U19b, now shipped as U19c)

[`experiments/u19b-light-first/`](../experiments/u19b-light-first/README.md) asks how the art would be built from a clean start. One engine (same city, same `FrameResult`) drives both the production Canvas 2D renderer and a WebGL2 HDR prototype, so the comparison is frame for frame. The prototype makes these changes:

- Everything is computed in linear light with physical energies per theme (`look.ts`): letter panes, rooms, sodium/LED lamps in kelvin, and the moon. There is one tone map at the end.
- Emitters are drawn into a ¼-resolution light buffer and blurred into irradiance, so walls and mullions are lit by the windows beside them.
- Facades, roofs, windows and the moon use per-pixel analytic coverage (SDF) and stay sharp at 2× and 4K.
- Each lit room is an interior-mapped box (ceiling light, back wall, furniture, curtains, blinds).
- The water mirrors the HDR scene through torn, tilted ripple bands, and lamps and cars leave broken glitter columns.
- Bloom is a 13-tap Karis pyramid down to 1/64, with the finest levels held back so the dot-matrix letter stays legible.
- A single grade, vignette, grain and dither pass runs at native resolution.

U19c (below) wires it into the app. At the U19b stage it still lacked camera moves, weather, fireworks, poster export and foreground props. The prototype needs WebGL2 + `EXT_color_buffer_float`. Its timing has only been measured on SwiftShader (CPU), at ≈ 200–245 ms against ≈ 40–70 ms for Canvas 2D in the same headless browser; that is not a device number. Comparison: [u19b-light-first-comparison.jpg](assets/art-of-light/u19b-light-first-comparison.jpg).

## The light-first renderer in the app (U19c, renderer 0.5.0)

The U19b pipeline now lives in `src/engine/renderer/gl/` and draws the city wherever the browser can run it. Canvas 2D stays as the fallback and the reference for tests and headless tools.

**Architecture.** `CanvasRenderer` stays in charge: it clamps the camera, builds the weather field, works out the text bounds and paints the foreground cache. For each frame it asks `gl/glSupport.ts` which backend should draw. When that is WebGL2, `GlScene` renders into one shared WebGL2 context (an `OffscreenCanvas` where available), and the result is copied with one `drawImage` onto the existing 2D stage canvas. The stage stays a 2D canvas, so frame and poster export (`toBlob`, checked by the e2e spec), video recording (`captureStream`, not yet tested on the GPU path), the full-bleed sky extension and everything else that reads stage pixels keep working unchanged. The GPU code is its own chunk (`import("./gl/glBackend")`, ≈ 22.5 KB gzip), loaded and compiled (`KHR_parallel_shader_compile` where available) while the engine loads, so the first-load bundle grows by only ≈ 2 KB. The engine waits at most 2.5 s for it (`GL_PREPARE_WAIT_MS`, alongside the font check). If the compile is slower, Canvas 2D draws until the GPU is ready and then hands over.

**What moved over from U19b:**

- **Camera.** Each instance is drawn through its layer transform (`uLayer`, `uAnchor` in `RECT_VS`). Sky and the far city use the identity layer, and the water mirrors at the horizon as it appears on screen.
- **Fireworks.** Sparks and flashes are light instances: depth-tested behind the towers, or drawn in front for foreground bursts. They also go into the light field, so a burst lights the facades around it.
- **Weather.** Rain, snow and fog come from the same `weatherParticlesAt` field. Far particles are drawn behind the buildings, near ones in front. Particles over the message towers are thinned by the shared `particleOverDisplay`. Fog bands get a back pass and a pass between buildings and windows. Fog raises the building haze, and rain roughens the water.
- **Foreground.** The props are still painted in 2D (the foreground cache); the cache is uploaded once as a texture and composited in linear light. The promenade lamps become real emitters.
- **Prologue.** Bustle drives the haze, the distant city's occupancy and the message towers' rooms.

**Quality tiers** follow `QualityScaler`. The frame time it sees is the larger of the CPU time and the GPU time. GPU time comes from a timer query (`EXT_disjoint_timer_query_webgl2`). Without one it comes from a fence: when the previous frame's fence is still unsignalled at the next frame, the time since that frame was submitted counts as a lower bound. That bound is about 17 ms at 60 Hz and grows when a slow GPU holds back the browser's frame callbacks; samples older than 250 ms are ignored.

| Quality | Water taps | Bloom levels | Other |
| --- | --- | --- | --- |
| 0 | 8 | 6 | full detail |
| 1 | 5 | 5 | |
| 2 | 3 | 4 | no light-field pass, less room detail, no grain |

Frames larger than 4K (3840×2160), or than the GPU's largest texture, render at that size and are scaled up with high-quality smoothing. The painted foreground is uploaded at the same scale and within the texture limit (`foregroundTextureSize`; its padded shore is 16% wider than the frame). A failed upload is an error, so Canvas 2D takes over instead of drawing a missing shore.

**Canvas 2D draws when:**

- `?renderer=2d` is set, or a tool calls `setRendererPreference("canvas2d")`;
- the host has no WebGL2, or it injected a canvas factory (Node tests, napi tools);
- the theme is Painted Night or Starry Night, which are [painted in 2D](PAINTINGS.md);
- the GPU path failed for this page:
  - no float render targets (`EXT_color_buffer_float` / `_half_float`);
  - only a software rasterizer (`failIfMajorPerformanceCaveat`, or a SwiftShader/llvmpipe renderer string);
  - a shader did not compile;
  - the context was lost;
  - a frame threw an error;
  - more than 240 frames stayed over 34 ms at quality 2, counting each frame's whole cost (CPU, submission and copy, or GPU time when that is larger; `GlSlowFrameGuard`).

`disableGl(reason)` logs the reason once with `console.info` and keeps the page on Canvas 2D. `?renderer=webgl` insists on the GPU path, including on software rasterizers, and skips the slow-frame rule; headless testing uses it. The stage carries `data-renderer="webgl2" | "canvas2d"`.

**Bundle budget.** The CI budget now counts what the first visit downloads: `index.html`, the scripts it references and the CSS, still ≤ 150 KiB gzip (≈ 149.7 KB). Lazy chunks are checked separately, ≤ 32 KiB each. The service worker precaches every asset, so the GPU chunk also works offline.

**Simplified or missing on the GPU path:**

- Neither painted theme has a GPU look; both keep Canvas 2D.
- The foreground props are the 2D painting composited in linear light, not re-lit.
- The lighthouse lantern's reflection is a bright block, not a streak.
- Minimal Noir's towers have no masts.

**Cost.** Timing has only been measured on SwiftShader (CPU), where the GPU path is ≈ 140–220 ms a frame against ≈ 26–50 ms for Canvas 2D. That is why `auto` refuses software rasterizers; these are not device numbers. Real GPUs, and phones in particular, still need measuring. The quality tiers and the slow-frame rule are the safety net.

Pinned by `tests/unit/u19c-gl-backend.test.ts` (backend choice, sizes, shared thinning, Node stays 2D) and `tests/e2e/u19c-webgl.spec.ts` (the real app with `?renderer=webgl`, painted themes, `?renderer=2d`, frame export through the GPU path). `experiments/u19b-light-first/run.mjs` renders the same frame through both backends for visual review.

## Water, letter colour and clouds on the GPU path (U19d, renderer 0.5.1)

A review of the U19c frames against Canvas 2D found three things the light-first renderer did worse. All three are fixed in `gl/glShaders.ts` alone; Canvas 2D is unchanged.

- **Water was cut into blocks.** `WATER_FS` gave each ripple band, and each cell along it, its own hashed sideways jolt and facet tilt. Neighbouring bands and cells were unrelated, so the mirrored letter became a stack of rectangular bricks and the whole water read as a barcode. The water is now one continuous ripple field. Crest spacing grows from the horizon to the shore (`phi` counts the crests above a row). Three noise-warped wave trains give each pixel a smooth slope: across the crests it tilts the mirror up or down, along them it sways it sideways. The taps are spread along a vertical streak that lengthens with distance from the horizon, with a fixed per-pixel offset so that leftover steps become fine grain, not repeated copies. Crests that face the sky catch a little more of it, which draws fine horizontal ripple lines. A wave train fades out where its crests would be thinner than about 2.5 px, so the far water stays a calm mirror without moiré. The lamp glitter columns are kept; their dashes now follow the same wave phases.
- **Warm letters burned to cream.** The tone map scaled highlights by luminance, so a warm highlight's red and green went past 1 and clipped (Midnight Gold's `#ffe9b0` letter came out at about 254,254,226). The hue-preserving part now scales by the brightest channel, and the per-channel share that burns light to white drops from 0.55 to 0.3. A letter pane now has its own white-hot core and a rim in the letter's colour (`WINDOW_FS`), so the brightest light still rolls toward white at the centre while the letter reads in its colour (now ≈ 254,240,200). Lamps and rooms keep their colour temperature the same way.
- **Clouds were invisible.** They were lit at roughly the sky's own radiance. They are now lit by the moon (brighter near it, with a silver rim where they thin) and by the city's haze from below, drift about twice as fast and slowly change shape, and are drawn over the moon (a thin veil still lets it through).
- **Stars** scale with the frame (`uRes.y / 1080`), so a 3× screen or a 4K export keeps the same sky instead of shrinking the stars to needle points.

Before/after (real engine, 1600×900, t = 4 s, WebGL2 on SwiftShader): [u19d-gl-water-tone-clouds.jpg](assets/art-of-light/u19d-gl-water-tone-clouds.jpg). Unchanged: geometry, light energies, bloom, quality tiers and every Canvas 2D path. On SwiftShader the frame-export e2e went from about 25–28 s to 26–33 s, so that spec now has a 90 s timeout (it already waited up to 60 s for the download).

## Measuring the GPU path: device bench and visual gates (U19e)

**Device bench (`?bench`, `?bench=quick`).** Every WebGL2 cost quoted above was measured on SwiftShader (CPU). Opening the app with `?bench` replaces the editor with a full-window stage at the device's own density (the player's `fitCanvasSize`, DPR cap 3). It then plays the default show in each GPU theme at quality 0, 1 and 2, with the scaler pinned, for 5 s each after a 0.6 s warm-up; `?bench=quick` runs quality 0 only, for 3 s each. Per run it reports p50/p95 of:

- **cpu:** time spent in `renderAt`;
- **gpu:** the timer query, or the fence lower bound, when available;
- **frame:** the interval between animation frames, which is what the viewer gets.

It also shows the GPU name, the CSS and stage sizes and the DPR. The results stay on the page (and in `window.__bench`) with a copy-as-JSON button; nothing is sent anywhere. Add `&renderer=webgl` to force the GPU path on a software rasterizer. The code is `src/app/bench.ts`, its own lazy chunk (≈ 1.7 KB gzip); the first load is unchanged.

**Visual gates (`tests/e2e/u19e-gl-gates.spec.ts`).** The unit tests cannot run WebGL, so the GPU look used to be checked only by eye. The spec serves the U19b/U19c comparison harness through Vite (`tests/e2e/fixtures/gl-frame.html`), renders Midnight Gold, Moonlit City and Harbor Lights at t = 4 s, 1280×720, through WebGL2, and checks four numbers from `tests/e2e/glMetrics.ts`. Each threshold sits between the frames before and after U19d:

| Metric | Before U19d | After | Gate |
| --- | --- | --- | --- |
| Letter saturation, Midnight Gold (bright pixels, (max − min)/max) | 0.199 | 0.244 | > 0.72 × the authored colour's (0.223) |
| Water edge coherence under the letters (\|Σ dx\| / Σ \|dx\| over 8-row runs) | 0.72–0.75 | 0.58–0.60 | < 0.64, every theme |
| Cloud contrast, Moonlit City (spread of 16 px block means, open sky, ×1000) | 6.0 | 12.4 | > 9 |
| Laplacian RMS above the horizon (×100) | 11.8–12.7 | 10.6–11.6 | > 7, every theme (a floor against blur only) |

All three U19d gates fail on the U19c shaders (checked by swapping them in). The Laplacian proxy is lower after U19d because the letter panes are no longer clipped to white, which lowers their edge contrast; 1:1 crops show no loss of sharpness, so it is only a floor. The metrics are logged as a test annotation on every run.

## Message towers wear the theme's crown on the GPU path (U19f)

The city plan gives themed roofs (Deco, Neon, Moonlit, Winter, Harbour) to city towers only. Canvas 2D (`architecturePainter`) gives the message towers their crowns itself, but the GPU path drew the plain plan roofs. Every theme therefore showed the same four message towers: a stepped top, a large needle on a spire tower, and rooftop plant.

`roofCode` now mirrors the 2D choices for message towers:

- **Midnight Gold:** stepped → Deco setback, crown → lantern, mast → finial (82% of the mast).
- **Neon Future:** stepped → split (70% of the stepped rise), crown → blade, mast → blade (64% of the mast). Facing alternates by building index, as in 2D.
- **Other themes:** a spire becomes a flat roof with its mast, as in 2D, which never draws a needle on a message tower.

The mast now stands on the crown (from the finial's tip, or from the blade's height at its middle) instead of rising from the facade top through it. City towers and the shader's roof shapes are unchanged. Before/after: [u19f-gl-display-crowns.jpg](assets/art-of-light/u19f-gl-display-crowns.jpg). Pinned by `tests/unit/u19c-gl-backend.test.ts` (roofCode).

## Edges at any zoom, and a softer reflected pane grid (U19g)

- **Zoom-aware anti-aliasing.** Every analytic edge used to be anti-aliased over one *scene* pixel. Through the camera that is 1/s screen pixels: a little soft when the camera pushes in, and aliased when it pulls back to keep a long text in frame (the clamp goes down to 0.5×). `COMMON` now has `gPx`, the scene pixels per screen pixel, which the building, window and far-city shaders set from `fwidth(vPx.x)`. All coverage (`cover`, `edge`, the roof SDFs, the side face) goes through `edge(d)`, which ramps over one screen pixel. The ¼-resolution light pass keeps its 1 px edges, so its energy is unchanged. So are the light and spark shader (it also draws into that buffer) and the screen-space weather. At the usual camera moves (≤ 1.07×) the difference is too small to see. It matters when the frame is pulled back.
- **Reflection.** Each water tap is also offset sideways by up to `0.006·H·z` (stratified, with the per-pixel offset). That is nothing at the horizon and about a pane gap near the shore, so a lit facade's grid of panes melts into strokes in the lower reflection, while the ripples and the near mirror stay crisp. Before/after: [u19g-gl-reflection-smear.jpg](assets/art-of-light/u19g-gl-reflection-smear.jpg).
- The U19e gates are unchanged (water edge coherence 0.58–0.60, sharpness 10.5–11.8).

## Street life on the GPU path (U19h)

The waterfront was one evenly spaced string of lamps across the whole frame, which read as an LED strip. Planners in `gl/glLife.ts` (pure, unit-tested) now shape it after night photographs:

- **Runs, plazas and gaps.** Lit runs of 10–35% of the frame width alternate with dark gaps of 2.5–8.5% (a park, a pier); there is never a gap under the message towers, where the lamps stay at 45%. About one lamp in six starts a plaza of three close, brighter lamps.
- **A back row.** A second, dimmer row (45% energy, smaller heads, ~1.7× spacing) stands a little higher, on the street behind, and goes dark with the same gaps.
- **Car streaks.** Each headlamp and tail lamp is a hot head plus a streak behind it along the lane (`carLight`), so traffic reads as moving light. The streaks also enter the water glitter.
- **Light on the towers' feet.** `uLampRow` gains a second row: the same lamps, box-blurred three times along the shore (radius 1.8% of the height). In `BUILDING_FS`, a third of the street light on a tower's foot stays even (`uStreet`) and two thirds come from the lamps below it, scaled (`uPoolK`) so the mean is what it was. Walls brighten above a plaza and go dark above a park.

Before/after: [u19h-gl-street-life.jpg](assets/art-of-light/u19h-gl-street-life.jpg). Pinned by `tests/unit/u19h-street-life.test.ts`.

## The city in motion (U19i)

While the letter holds, the GPU city used to be almost still: the water moved, cars ran along the shore, and that was all. Four things now pass through the night. Each is a closed-form function of the show clock: seek, frame export, posters and recordings match the screen, and the frozen clock of reduced motion freezes them.

- **Late rooms** (`WINDOW_FS` `lateRoom`). One dark city window in about 170 switches a room on and off on its own cycle (30–90 s, on for 30–70% of it, a 0.15 s fade). Its light is the mean of the city rooms lit this frame, in a warm 3000 K white (`uLateRoom`, computed in `updateWindows`), so the letter's hush still governs it. Message towers are excluded.
- **Television** (`tvLevel`). About one dark flat in forty glows a cool blue-white, brighter toward the ceiling. Its level changes at each "cut" (every 0.6–2 s, eased over 0.15 s) and its tint every few seconds. There is no fast flicker, for photosensitive viewers, and the glow is ≤ 0.11 of radiance against a letter pane's 3.4.
- **Aircraft** (`glLife.aircraftAt`). About every 46 s (a quarter of the slots stay empty) an airliner crosses the sky in 30 s, at 7–23% of the height, gently climbing or descending. It has a steady white light, red and green wingtips, a 1 Hz red beacon and a white double strobe every 1.5 s. It is drawn right after the far city, so the towers hide it.
- **A boat** (`glLife.boatAt`). About every 90 s (three in ten skipped) a boat crosses the water in 70 s, 15–40% of the way from the horizon to the bottom; nearer boats are bigger. It has a masthead light, a green or red side light, three warm cabin windows, and a soft streak of reflection under each. It is drawn on the water after the reflection pass and before the painted shore.

Minimal Noir, which has no traffic, has no aircraft or boats. Illustration (t = 62 s): [u19i-gl-city-motion.jpg](assets/art-of-light/u19i-gl-city-motion.jpg). Pinned by `tests/unit/u19i-city-motion.test.ts` (purity in time, recurrence with empty slots, steady motion, blinking duty, the boat staying on the water).

## Window contrast and city depth

In WebGL2 the display walls and mullions pick up less spill. The final pass compresses overlapping bloom in linear light, so gaps between bright panes stay visible. Ordinary rooms vary in brightness and have a brighter ceiling. The stairwell on a tower's side fades out as the visible floor pitch or side width drops from six screen pixels to 2.5. Some towers of twelve floors or more have a moving lift instead. It follows the decorative clock and the same traffic switch as the boat.

The outer skyline has occasional taller silhouettes with recessed roof equipment. The near shore uses small clusters of leaves inside the original tree bounds and fine highlights on the boathouse. These details are cached in the WebGL2 foreground texture. The cache key includes the backend so Canvas 2D keeps its original silhouettes even when a WebGL2 frame falls back mid-draw. The two painted themes retain their own foreground treatment.

The fixed 1280×720 WebGL2 frame in `tests/e2e/u19e-gl-gates.spec.ts` now checks contrast across the letter's window frames as well as whole-scene sharpness. The former isolates the lettering, since adding detail elsewhere can lift the latter even when the letter gets softer.

### Letter edges at fractional pixels

At a narrow mullion, even half a pixel of HDR emission can approach display white after tone mapping. In the full-resolution window pass, a letter's coverage `a` becomes `a / (1 + (1 - a) * max(peak - 1, 0))` for a resolved pane, where `peak` is the strongest emitted channel. This keeps fully lit pixels and empty gaps intact. The correction fades out as the smaller pane dimension drops from three screen pixels to one. The quarter-resolution lighting pass and ordinary rooms keep their original weights.

Fixed-camera WebGL2 measurements in Chromium with SwiftShader at 1280×720 and 4 s, compared with commit `4e690ca`. Each theme uses the same 358 authored pairs before and after. The mean uses the dimmer pane's luminance minus the gap luminance, floored at zero. Missing pairs and pairs whose dimmer pane is below 0.65 contribute zero and stay in the denominator. Coverage is the fraction with contrast at least 0.20.

| Theme | Mean before | Mean after | Coverage before | Coverage after |
| --- | ---: | ---: | ---: | ---: |
| Midnight Gold | 0.324 | 0.413 | 70.39% | 97.21% |
| Moonlit City | 0.344 | 0.438 | 71.23% | 97.21% |
| Harbor Lights | 0.322 | 0.408 | 70.67% | 97.77% |

The existing gates of mean above 0.28 and coverage at least 80% apply to all three themes. The coverage floor separates the two sets of frames even though both clear the mean threshold.

## Street architecture (U20a)

WebGL2 assigns secondary buildings in street order with `planFacades`. A separate seeded sequence picks a different treatment from the adjacent building. Winter mixes stone and balconies, Harbor mixes stone and glass, Neon mixes glass and balconies, and Midnight Gold and Moonlit City use all three. Display towers, lighthouses, plots narrower than four columns and Minimal Noir retain their previous treatment. Canvas 2D and the two painted themes keep their existing painters.

The existing instance buffers carry the building role, normalised pane location, floor counted from the street and a per-building variation. Stone piers catch the crown and street lights. Glass towers reflect a diagonal strip of sky and tint office lighting cooler. Apartments use warmer rooms and staggered balcony rails. The small details fade with projected pane size, and entrance lighting follows each building's variation. Some secondary Midnight Gold roofs use a glazed lounge or an offset terrace within the decorative roof envelope. Geometry for the letter, the timing of occupancy changes and firework clearance stay fixed.

## Riverfront life (U20b)

The WebGL2 street runs on the decorative clock. Seeking to a given timestamp restores the same stride, signal and bus position. Reduced motion freezes all three at time zero. Minimal Noir keeps its quiet waterfront.

* Some secondary stone and apartment buildings have a two-floor shopfront with a striped awning, recessed door and warm display cases. The detailing fades with projected pane size.
* The bus and its dedicated signal share a cycle. The bus brakes over 1.5 seconds, waits from 3 to 5.6 seconds and accelerates on green. It wraps beyond the frame. The through lanes retain their previous timing. Drawing this bank before water lets the lamps and vehicle appear in the reflection.
* The nearer pair and lone walker use the quay height and foreground camera. Steps follow distance travelled. Lamp pools on the stone remain part of the cached foreground. Both banks use instanced boxes and round-ended strokes with one screen pixel of edge coverage. Narrow stages limit the scale by width.

## Atmospheric light and the boat wake (U20c)

The sky pass integrates the expected lit area of distant buildings in eight strips, weighted by the room occupancy of each skyline tier. The glow spreads up into the clouds and follows the far city's activity. Minimal Noir keeps its original sky. On moonlit nights, a second, faster cloud layer scatters light at its edges and attenuates the moon through its denser strands.

Dark windows sample a horizontally reversed patch of the adjacent tower from the quarter-resolution emission buffer before blur. Glass receives a stronger reflection than stone or balconies. Source coordinates follow the display camera. Message towers are excluded on both sides. The lowest quality level uses the cleared illumination buffer because it skips the emission pass.

The water pass projects the same boat pose used for cabin and navigation lights. A tapered pair of wave fronts perturbs the sampling direction of the city reflection and catches broken highlights. Wake and hull follow the crossing clock, including seeks, pauses and reduced motion. All four effects reuse the WebGL2 passes. Vite loads the shader sources alongside the lazy backend, and the offline build precaches both.

## Tower proportions and setbacks (U21)

[Compare the same Midnight Gold frame before and after](assets/art-of-light/u21-skyline.jpg). The upper image is U20 and the lower image is U21. Both use the fixed WebGL2 camera at 1280×720 and 4 seconds with seed 20261129.

The renderer measures the height of each flank against the shortest message tower and the distance from the central group. Narrow plots have a second limit based on their width. The ends of a level group can lose a few floors. Paired setbacks, offset terraces and chamfers narrow the upper storeys. Twin towers face each other. The crown and side wall follow the inset facade in the same building pass.

The engine reserves the highest row needed by any scene, including the full path of moving text. A vertical scroll keeps the widest tower intact. The WebGL2 planner removes only unused upper panes from its own projected geometry. The city seed, letter positions, firework obstacles and Canvas 2D rendering stay unchanged. Minimal Noir, winter houses and harbor landmarks keep their original profiles.

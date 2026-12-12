# M2 PR Notes — WindowVerse · 天际来信

## Branch / base
- Local branch `m2-animation-playback`, based on M1 + MZ's merged review fixes (synced locally as cca353b). All prior commits preserved untouched. NOT pushed — parent pushes and opens the PR.
- Baseline before M2 work: 45/45 tests passing (re-verified at start).

## Scope (M2 only, spec §17 M2 + §6 + §7)
Playback modes, unified animation engine, presets, deterministic timeline & transport, motion safety, harness transport controls. No M3 visual-art work (themes/weather/camera), no M4 editor.

## File map
- `src/engine/animation/effects.ts` — NEW. The single effect interface `EffectFn(ctx, progress, timeMs) -> {m, color?}` + `WindowContext` (glyph-space nx/ny, radial dist, reading order, building index/norm, seeded `windowRand`). All effects: 10 enter (fade-in + the 9 from §7.1), 8 hold, 8 exit. Threshold model (per-window delay in [0,0.78] + eased local progress) makes threshold effects monotonic by construction. `MAX_FLASH_HZ = 3`; `sanitizeForReducedMotion` mapping tables.
- `src/engine/animation/presets.ts` — NEW. The 8 §7.4 presets as pure data {enter, hold, exit, colorway, timingScale}.
- `src/engine/animation/schedule.ts` — NEW. `segmentSceneText` (per-mode segmentation), `buildSchedule`/`scheduleAt` (deterministic segment schedule on one show-time axis), `segmentTiming` (preset timing scale; scene durationMs overrides hold), `resolveTriple` (scene → config → preset), scroll duration (9 cols/sec at speed 1).
- `src/engine/animation/animator.ts` — NEW. The single consumer of effects: `buildContexts`, `computeAnimatedFrame` (transforms a static MapResult per phase and reuses the renderer's pure computeFrame), `analyzeMorph`/`morphPlacements` — the REAL facade-level morph replacing the M0 stub (shared windows stay fully lit; only the symmetric difference animates). gravity-fall = downward row migration of the lit pattern; particle-disintegrate = seeded scatter + fade.
- `src/engine/mapping/scroll.ts` — NEW. Virtual glyph strip (horizontal join / vertical stack), facade logical column space, `scrollOffsetAt` (pure in segment progress), `scrollPlacements`. Horizontal scroll flows across all display buildings in the mapper's gap-preserving logical space; vertical scroll runs on the widest display building.
- `src/engine/engine.ts` — REWRITTEN around the schedule: load() segments scenes per mode, builds static maps / scroll strips / triples / timings once; static segments that don't fit degrade to per-char with the reason in `autoFallbackNote` (never silently shrunk, §5.2); frameAt(t) is schedule-driven and pure; transport adds `setSpeed` (clock-rebasing), `replay`, `durationMs`, `transportAt`, `reducedMotion` (config lowMotion || engine.lowMotion switch).
- `src/engine/config/showConfig.ts` — playback extended (all optional, validated): speed 0.25–4, preset id, enter/hold/exit ids (config + per-scene), segmentSeparator ≤4, scrollDirection, lowMotion. RENDERER_VERSION 0.2.0 → 0.3.0.
- `src/engine/glyph/glyph.ts` — font stack gains "Noto Sans CJK SC"/"Noto Serif CJK SC"; `detectFont` now returns `fallback` (canvas glyph source) when a headless host injected a working canvas factory — this is what lets the M2 headless frames use real system CJK fonts. Browser behavior unchanged; node-without-canvas still reports `unavailable`.
- `src/engine/animation/timeline.ts` — comment only: morph pointer updated to the real implementation (uniform `phaseAt` kept for M0 compatibility).
- `src/app/player.ts` — transport passthroughs (seek/setSpeed/replay), status now carries timeMs/durationMs/phase/segment text via `transportAt`.
- `src/main.ts` + `index.html` — harness controls: mode, preset (selecting one fills the three effect selects), enter/hold/exit selects, speed, loop, low-motion, scroll direction, separator, seek scrubber + time readout. Still a harness, NOT the M4 editor. Share-link configs now carry the full animation selection.
- `docs/ANIMATION.md` — NEW (effect interface, per-effect semantics, morph, schedule, scroll, motion safety). `docs/SHOW-CONFIG.md` — M2 playback fields documented. `docs/ROADMAP.md` — M2 checked.
- `tests/unit/m2.test.ts` — NEW, 24 tests. `tests/unit/bench.test.ts` — added BENCH-M2 (animated frame + engine frameAt cost).
- `scripts/render-m2.mjs` — NEW headless visual verification (PNGs are gitignored regenerable artifacts).

## Commands run + real outputs
- `npm run typecheck` — PASS, exit 0.
- `npm test` — Test Files 5 passed (5), **Tests 70 passed (70)**: M0 15 + large-glyph-bounds 4 + M1 25 + bench 2 + M2 24. All pre-existing tests pass unmodified.
- `npm run build` — PASS: dist JS 51.23 kB (**gzip 17.90 KiB**, budget 150 KiB), HTML 3.17 kB (gzip 1.49 KiB).
- Bench (this machine, seed 42, 2664 windows; run-to-run variance exists):
  - BENCH (uncached rasterize+map+frame): avg 1.87 ms/frame
  - BENCH-M1 (cached computeFrame only): avg 1.22 ms/frame
  - BENCH-M2 animated frames (contexts + effects + frame, mixed phases): avg 1.31 ms/frame (earlier run 1.77)
  - BENCH-M2 engine frameAt (schedule + animator): avg 0.98 ms/frame (earlier run 0.87)
  Animation evaluation therefore adds roughly 0.1–0.5 ms/frame over the static cached frame in this environment — comfortably inside a 60 fps budget on the frame-computation side (canvas painting excluded, as in M1 bench methodology).

## Test coverage highlights (M2)
- Schedule correctness per mode: per-char exact 5×3000 ms schedule; per-word EN whitespace / ZH separator / ZH bare-grapheme segmentation (pure + engine); per-line whole-line units; whole fitting sentence spans >1 building; schedule purity + exact loop wrap.
- Scroll: placements shift by exactly Δ logical columns (horizontal) and exactly Δ rows (vertical, single building); offset endpoints/midpoint; engine scroll segment is one hold, 0 text windows at progress 0, >30 mid-scroll.
- city-awakens enter lit count non-decreasing across progress steps and grows; ripple lights center before corners.
- gravity-fall: mean lit row increases > 2 rows by progress 0.9.
- Morph: analyzeMorph shared/onlyA/onlyB all > 0 for 我→想; morphPlacements preserves every shared window at full strength mid-transition and reproduces A's key set at p=0 and B's at p=1; engine-level morph exit keeps all shared windows lit at the exit midpoint.
- Seek determinism: frameAt(4321) identical before/after seek(12000)+seek(100) and on repeat.
- Reduced motion: sanitize mappings; engine with lowMotion renders a different (fuller, fade-in) mid-enter than converge; heartbeat amplitude flattened (|m−1| shrinks).
- Flash guard: twinkle upward crossings over 20 s ≈ 1.1 Hz < 3 Hz; heartbeat has exactly 2 peaks per hold.
- Presets: all 8 resolve to valid complete triples in order; config/scene overrides beat the preset phase-by-phase.
- Fallback: whole mode with a 10-char sentence on single-tower degrades to 10 per-char units with the reason surfaced.

## Visual verification (headless, real engine code — frames inspected by eye)
`node scripts/render-m2.mjs` (seed 42, 1280×720, font status `fallback` = canvas glyph source with system Noto CJK):
- `m2-preview-ripple.png` — 想 at enter progress 0.50 with ripple: a partial glyph is lit from the center outward on one hero tower — dense bright core (the 木/心 central strokes), corners still dark, exactly the radial mid-enter pattern intended; water reflection mirrors it.
- `m2-preview-scroll.png` — scroll at progress 0.45 of 「今晚，整座城市为你而亮」: real-font glyphs distributed across all four display towers simultaneously （整/座/城/市/为 fragments readable), flowing through the logical facade space; reflections synced below. Characters straddling a physical building gap are split by the gap — that is the designed gap-preserving behavior (same as whole mode), and the strip keeps moving so no stroke is permanently cut.
- `m2-preview-morph.png` — morph at exit progress 0.50 between 我 and 想: a true superposition — the shared central stroke mass is at full brightness, 我-only strokes (the long right-falling 丿） and 想-only strokes （心 base) sit at half brightness. Neither glyph alone, both recognizable in the blend.
- No defects found in the three frames; nothing needed fixing after inspection (contrast with M1, where the first frame caught the split-glyph bug).

## Known limitations
- `current` enter propagates along reading order, not true stroke order — stroke-order data is font data we do not ship (documented in ANIMATION.md).
- gravity-fall migrates brightness by whole rows (row-shift of the lit pattern) rather than simulating per-window physics; documented approximation, visually reads as sinking light.
- Scroll placements are computed per frame from the cached strip (not cached per offset); cost is proportional to visible lit cells and measured inside the BENCH-M2 frameAt figure.
- Vertical scroll uses a single building (the widest display tower) — multi-building vertical flow is not meaningful for stacked glyphs.
- Preset colorway is used as the text color only when no explicit config-level effect ids are set; full theme colorways land with M3 themes.
- Browser-side verification remains headless-only in this environment (no Chromium), same as M1; the harness wiring is typechecked and covered by unit tests at the engine/player API level.

## Next steps (M3)
Six visual themes wired to preset colorways, building materials/weather/camera motion per §8–§9, visual regression frames per theme with fixed seed/time.

# Rendering (M1)

## Layers (§4.2, drawn back-to-front in CanvasRenderer.renderFrame)
1. **Sky + celestial** — gradient, seeded stars, moon with halo. Static cache.
2. **Far skyline silhouette** — seeded procedural rooftops/antennas. Static cache.
3. **Mid buildings** — structure cache (bodies, side shading, roofs, facade grids, unlit window glass).
4. **Display buildings** — same structure cache + per-frame lit windows (pre-rendered glow sprite; NO per-window shadowBlur in the hot loop) + aviation obstruction lights (slow blink on antenna/spire masts).
5. **Foreground silhouettes** — near-camera dark blocks + street lights from `city.foreground`.
6. **Water + reflection** — water base in static cache; per frame the structure layer and the *same* lit-window map are mirrored around the horizon (0.55 vertical squash, alpha attenuation, slight ripple offset). Reflection can never drift from the facade because both passes consume one `FrameResult`.
7. **Atmosphere** — horizon haze / light pollution (static) + drifting motes (dynamic, high quality only).
8. **Post glow** — soft radial glow behind the display facade (high quality only).

Parallax factors (`PARALLAX`): sky 0.05, far 0.15, mid/display 0.6, water 0.6, foreground 1.15. The camera drift (slow zoom-out: 1.06 → 1.0 across the show) is scaled by each layer's factor around the horizon anchor.

## Caching (§14)
- `CityLightEngineImpl.load()` generates the city, glyph snapshots and facade mappings **once per config**. `renderAt(t)` only evaluates the timeline + `computeFrame` and draws — proven by engine stats counters in tests (1 city generation / 5 rasterizations / 5 mappings across 100 frames).
- Glyph snapshots: `GlyphSnapshotCache` keyed by `(char, size, fontId, glyphVersion)`; a snapshot is a serializable brightness matrix (`serializeSnapshot`/`parseSnapshot` roundtrip-tested).
- Static layer cache key: `static|seed|WxH|theme`. Structure cache key adds layout/worldWidth/building count. Both rebuild only when their key changes (renderer stats expose build counts).
- Window screen geometry is precomputed per (city, size) — the per-frame loop iterates only lit windows.

## Adaptive quality (QualityScaler)
EMA of frame render time with streak hysteresis:
- sustained EMA > 22 ms (20 frames) → degrade one level; sustained EMA < 10 ms (120 frames) → restore one level.
- Level 0 (high): glow sprite 3.4×, reflection alpha 0.5 + structure reflection, atmosphere motes, post glow.
- Level 1 (medium): glow sprite 2.4×, reflection alpha 0.32, no motes/post glow.
- Level 2 (low): no glow sprite, no reflection pass (water base only).

## Canvas sizing
`fitCanvasSize()`: DPR capped at 2 and total pixels capped at 2,073,600 (≈1920×1080) so high-DPR devices cannot blow up memory.

## Perf budgets
Desktop 60 fps / mobile 30 fps targets (spec §14); initial JS ≤ 150 KiB gzip (M1 build: 12.06 KiB). Current measured frame cost is in M1-PR-NOTES.md. Known hot spot: `computeFrame` evaluates ambient state for every window per frame (~1 ms at ~2,700 windows); an ambient index is future work if profiling demands it.

## Headless verification
`node scripts/render-frame.mjs [seed]` bundles the real engine with esbuild, injects `@napi-rs/canvas` via `setCanvasFactory()`, and exports 1280×720 PNG frames of the default show (hold moments of 我 and ♡). The engine itself has no DOM dependency (spec §13) — the browser is just one canvas host.

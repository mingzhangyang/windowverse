# Architecture (M0)

## Boundaries
- `src/engine/` — pure, UI-independent. No DOM except renderer/canvas glyph source which are isolated adapters. Must be SDK-extractable.
- `src/app/` — preview harness / player wiring only.
- `src/sharing/` — codec + validation; depends on engine config only.
- Engine modules: config, glyph, city, mapping, animation/timeline, renderer, themes (future).

## CityLightEngine interface
```ts
interface CityLightEngine { load(config: ShowConfig): Promise<void>; play(): void; pause(): void; seek(time:number): void; resize(w:number,h:number): void; renderAt(time:number): void; destroy(): void; }
```
`renderAt(time)` is deterministic: same config+seed+time => same window states.

## M1 additions
- `src/engine/engine.ts` — `CityLightEngineImpl`: load() resolves the layout (`resolveLayout`: explicit mode or `auto` recommendation from text length + playback mode), generates the city once, rasterizes each unique grapheme once into the glyph snapshot cache, maps every playback unit once (whole-scene overflow auto-splits to per-char and records `autoFallbackNote`). Exposes `stats` (generation/rasterization/mapping/frame counters), `fontStatus`, and the adaptive `quality` scaler.
- `src/engine/renderer/canvasFactory.ts` — canvas creation is injected (`setCanvasFactory`); browsers use `document.createElement`, headless hosts use `@napi-rs/canvas`. The engine never touches the DOM directly, keeping it SDK-extractable and headlessly testable.
- `src/app/player.ts` — `Player` harness: rAF loop on the engine clock, DPR/pixel-capped sizing via `fitCanvasSize`, visibility pause/resume (engine clock freezes, so the timeline stays in sync), quality/font/layout status callbacks. Still a harness, not the M4 editor.

## Determinism
Mulberry32 seeded RNG (see city.ts), embedded glyph bitmaps for tests, versioned ShowConfig (schema/renderer/glyph versions).

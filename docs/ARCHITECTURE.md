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

## Determinism
Mulberry32 seeded RNG (see city.ts), embedded glyph bitmaps for tests, versioned ShowConfig (schema/renderer/glyph versions).

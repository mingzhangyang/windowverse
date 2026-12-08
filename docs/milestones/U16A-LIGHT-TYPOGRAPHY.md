# U16a · Whole-glyph typography and symbol foundations

**Candidate only; no final art or performance acceptance.** Independent base `5adcef4` (#44 / U15). Renderer 0.4.14 → 0.4.15; share-wire renderer ID 17 appended. The matrix/snapshot wire format is unchanged. No renderer, scene art, animation or export changes.

## Scope

- Static glyphs occupy entire physical facade slots; a segment that only fits by bridging a street falls back to the existing per-character schedule. No text overlay or silent shrinking. Horizontal scrolling retains its intentional moving gaps. Latin word mapping and U7 fireworks keep their existing semantics.
- The capacity helper checks both logical column demand and individual facade capacities. The mapper's row eligibility, static timeline validation and compact display-run planning use the same constraints. Rectangular supplied static matrices use a common maximum-width/height slot and keep their individual ink; compact count-only planning is disabled only when a static glyph actually uses a first size-matched snapshot whose dimensions differ from the configured square. Existing oversized per-character / rectangular scrolling limitations are not expanded in this phase.
- Emergency 16×16 numeral and heart masks, distinct hollow/solid hearts, explicit heart/star presentation-variant aliases, bundled-font loading for canonical aliases. Snapshot keys retain the original grapheme, and existing supplied snapshots still win. Unsupported emoji retain honest fallback behavior; this is not a universal emoji font. Dense CJK continues to use the production font; optical refinements require actual raster comparisons.

## Acceptance and remaining work

- `npm run typecheck`, `npm test`, `npm run build`, `npx playwright test`; run the new U16a unit coverage and preserve prior tests. Test static fallback, mixed rectangular masks, four ratios, all static modes, 8–48 matrices, and wire round-trips. Existing scroll/word/firework contracts stay intact.
- `node scripts/u13a-golden.mjs --baseline 5adcef4f757febc0b6b88e5c3cbbc2a9d35f08a0` must retain all 42 fixed-mask control frames, geometry, mapping and timings exactly; the new cases are unit-level counterexamples rather than a waiver of the fixed golden set. Keep the existing 10% performance review threshold and frozen U13a baseline. Run the full native/real-device evidence before acceptance. CI is not a substitute for visual review.
- U16b: actual dense CJK/Latin glyph coverage comparisons; local halo/negative-space and core contrast, water registration, theme-specific readability. U16c: firework dot legibility and continuous formation/hold/exit, flash and reduced-motion safety, seek/export. Implement these as serial candidates after U16a acceptance; do not choose new light/particle parameters without real-frame evidence.
- A full repository checkout is blocked by DNS in the authoring environment. Local isolated component verification does not establish complete repository CI, performance, or visual results. Keep U16 unchecked in ROADMAP until U16a–c and the acceptance gates are closed.

## Local evidence (limited)

All 24 source hunks matched the pinned GitHub contents. The zero-context patch applied and reverse-checked against a sparse source fixture (`git apply --unidiff-zero --check`). Strict TypeScript compilation of the reconstructed static mapper and the new pure modules passed. An isolated Node harness checked 1,125 synthetic capacity cases (368 successful maps, 757 safe fallbacks), 772,096 mapped cells, 468 rectangular placements, 12 masks and 12 grapheme aliases. These are component tests, not the full Vitest/Playwright or native Golden suite. Base #44 PR and merged main CI are green; candidate CI has not run.

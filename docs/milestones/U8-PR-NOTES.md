# U8 · Letter prominence (SkyLetter)

Base: `f00f140` (main with U7 merged). Plan:
[U6-U10-PLAN.md](U6-U10-PLAN.md).

| Plan item | Change |
| --- | --- |
| City holds its breath | `animation/hush.ts` + `engine.frameAt`: ambient windows ease to the theme's `hush` (45–60%, `themes/artDirection.ts`) over 300 ms when a unit enters and relax on exit. Closed-form in show time (seek / export / poster exact). Also for firework and scroll units. |
| Stronger glow + wall spill | Text halo alpha 0.85 → 1.0, width 3.1× → 3.7× (q0), 2.3× → 2.7× (q1). Per tower, one glow sprite sized to that tower's lit text is added onto the wall (clipped, under the windows), strength `wallSpill` per theme. Reuses glow sprites; no `shadowBlur`. |
| Reflection shimmer | Sparse travelling glint over mirrored text windows (quality 0), `reflectionShimmer` closed-form. |
| Docs | RENDERING.md (U8 section), THEMES.md. |

## Decisions

- **Half exhale between units.** Segments are back to back, so a literal
  "return on exit" would brighten the whole skyline between every word.
  Between units the city returns only halfway (`HUSH_BETWEEN = 0.5`); it
  returns fully after the last unit and at the end of the show (and
  breathes once at each loop point).
- **Ceiling relative to the text.** A fixed hush missed 3× for winter and
  harbor at the maximum ambient setting (2.6×) and for the antialiased ♡
  (mean text brightness ≈ 0.27). The hushed ambient scale is therefore
  also capped at 0.62 × the unit's mean lit brightness × lighting
  brightness. At default settings this changes nothing for ordinary glyphs;
  faint glyphs and bright ambient settings hush deeper.
- The spill is drawn under the windows (not as an additive pass over
  them) so it never pushes text cores into white (the M3 blowout test
  caught the first attempt), and skipped below 8 lit windows per tower.
- The reflection halo keeps the 0.55 : 0.85 ratio to the facade halo
  pinned by the review regression suite; no existing test was changed.

## Verification

Typecheck, production build, 268 unit tests (11 new in
`tests/unit/u8-letter-prominence.test.ts`: hush curve and continuity,
ceiling, theme ranges, **glyph windows ≥ 3× other windows during hold for
every theme, ambient default and max, Chinese default show and "Miss you ♡"**,
dim-and-return, determinism across seeking and fresh engines, fireworks
hush, glow ratio, shimmer bounds, real-canvas render), service-worker
regression, full Playwright suite (118 passed).

Screenshots (`scripts/render-u8.mjs`, real engine on @napi-rs/canvas,
before/after against `f00f140`): all six themes at rest, hold of 我 and
hold of "Miss". Ambient windows clearly step back during hold; the glyph
halo and wall light read without clipping cores; noir stays stark.

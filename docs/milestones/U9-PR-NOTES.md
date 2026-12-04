# U9 · Recipient full bleed (SkyLetter)

Base: `32fe746` (main with U8 merged). Plan:
[U6-U10-PLAN.md](U6-U10-PLAN.md).

| Plan item | Change |
| --- | --- |
| Keep the sender's composition, fill the viewport | `#stage` keeps the show's aspect and renders exactly as before. A new `#playBleed` canvas behind it continues the stage's top edge upward (sky) and bottom edge downward (water); it is repainted after every stage frame through `engine.afterRender`. Nothing in the city or the text moves; poster, frame export and recording are untouched. |
| Header overlays the sky; controls float over the water | `body.play-bleed`: the header is absolutely placed over the top with a soft scrim; the controls are a translucent, blurred floating bar above the safe area. `fullBleedLayout()` (pure) places the stage so the header lies only above, and the controls only below, the band that carries text (`engine.textExtent()`, + 4% for the camera). |
| U6 ending reveal in full bleed and native fullscreen | Fullscreen (`#stageWrap`) now keeps the header, so the title fade-in and the primary 「回一封信」 appear in fullscreen too. Fullscreen always uses the full bleed, on desktop as well. |

## Decisions

- **When.** Full bleed on `(max-width: 760px), (max-height: 500px), (pointer: coarse)`
  and in native fullscreen. Desktop windows keep the framed stage, which
  U10 polishes.
- **Extension, not re-composition.** Re-rendering the city into a taller
  frame would change window proportions and the camera clamp; extending the
  picture's own edges cannot. The bleed is pure presentation and never
  reaches the codec, the poster or exports.
- **No streaks.** Each edge is box-filtered down to 24 samples; within
  `max(32 px, 25% of the stage height)` of the seam it melts into a single
  averaged colour, so stars, lamps and reflections on the edge row never
  smear across the screen. The extended sky deepens upward and carries
  seeded stars at the theme's density; the water darkens toward the bottom;
  landscape side margins continue the side edges and fall into shadow.
- **Text band, not a fixed safe area.** The band comes from the show itself
  (facade windows of every unit, all display windows for scroll, firework
  words and their pages), in canvas-height fractions, so it holds at every
  size. When the band is too tall for the free space the stage shrinks
  rather than putting chrome over text. Before load the stage stays clear of
  both bars (no band yet); the loading overlay covers that moment.
- Tapping the extended sky or water plays/pauses like the stage.

## Verification

Typecheck, production build, 284 unit tests (`tests/unit/u9-full-bleed.test.ts`:
layout rules on fixed cases and 2000 random screens/aspects/bands, determinism;
`textExtent` contains every text rect actually drawn during Chinese 16:9,
English 9:16 with a firework word, and 1:1 at two canvas sizes), service-worker
regression, full Playwright suite (130 passed, 1 skipped as before). New `tests/e2e/u9-full-bleed.spec.ts`:
four aspects × 390/430 portrait × zh-CN/en-US (aspect kept, nothing cut,
bleed covers the screen, chrome off the text band), seam colour continuity,
landscape phone, desktop framed vs fullscreen bleed, ending reveal in
fullscreen and after exit, tap on the extension. The two U4/U5 recipient
layout tests that asserted "canvas strictly between header and footer" now
assert the U9 rule (chrome only over sky and water).

Screenshots inspected: all of the above mid-show, plus the ending in
fullscreen and on the phone. The seam is invisible; the 16:9 letter on a
portrait phone sits optically centred in a continuous night sky and water.

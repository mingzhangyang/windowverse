# U2 — Visual scene and motion choices

Base: f7c4d46c6cd7534fc3889e2b00978acf2e3c7a13 (merged U1). No changes to the engine, sharing codec,
stored configuration schema, main player, account model or existing themes
and animation definitions.

- Scene: six fixed-seed, true engine-rendered 384×216 JPEG covers, same
  embedded heart for visual comparison, theme default weather/camera/preset,
  localized emotional descriptions and clear selection. Native canvas exists
  only in the build/dev tooling; Vite generates fingerprinted cover URLs
  and the current offline build graph includes them. Per-cover cap 40 KiB
  (six <=240 KiB). Lazy browser images and graceful decorative fallback.
- Motion: all eight named presets are cards with short bilingual descriptions.
  The existing preset select/change handler still owns the selected triple.
  Advanced overrides are visibly marked and reselecting the preset resets
  its triple, without altering unrelated settings.
- One independent, explicitly triggered sample canvas; standardized heart,
  seed, durations and speed. A sample demonstrates the selected triple
  rather than the exact user's show. One pass only, capped at 15 fps,
  static under reduced motion, and no background animation. All engine
  instances are released after completion, stop, error or cancellation.
- Write: mode-dependent advanced fields; hidden controls preserve values.

## Verification gates

Static source check: original IDs preserved, new IDs unique, all new Chinese
body labels mapped to English. Added tests for actual cover generation,
JPEG budget/dist offline graph, preset round-trip/override, preview isolation,
cancellation/reduced motion, hidden setting preservation, JPEG cache MIME,
and actual offline cover loading from the production build. CI captures
real desktop/mobile scene and motion screenshots and a six-cover contact
sheet in the `u2-visual-review` artifact for manual visual acceptance.
The local environment cannot resolve github.com to clone the repo; full
typecheck/build/unit/Playwright results and visual checks remain pending CI.
Review actual covers and editor on 320/390px phones and desktop, with both
languages, and confirm the generated art remains readable at card size.
No production deployment or merge from this implementation step.

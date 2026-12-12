# U14a-1 · Cinematic depth — first candidate

Base main c8217c6 (tree e6eed3a); #34 merged, final PR/main CI green, no stacked PR. See [U14 plan](U14-CINEMATOGRAPHY.md) and [concept board](../../assets/art-of-light/u14-cinematic-depth.svg).

## Implementation

- Extract cached decorative depth painting from renderer.ts into cinematography.ts. Six independent profiles shape the distant city around a broad focal valley, with smaller masses in narrow frames. Two height-relative tier gradients make the far tier recede into its own sky colors; dim distant lamps and replace the abrupt near-horizon haze band with progressive mist. Keep the original seeded plan and roof dialects, original world geometry, horizon, displayed facade, sky/moon/stars, water projection and foreground untouched.
- Non-display atmospheric haze now follows a bounded monotonic curve. Existing facade and ambient reflection fades use the same sceneGeometry value. Display haze is still zero. No new bitmap, network asset, dependency, full-frame canvas, per-frame gradient, per-window filter, camera or timeline change.
- 0.4.6 -> 0.4.7, compact wire ID 9 appended, classic wire fixture unchanged. Require every one of 42 fixtures to change pixels but preserve city, mapping, exact phase/time/duration, actual text entries and firework data/counts; same-version comparison stays pixel-strict. Generate grayscale sheet alongside existing color sheet; fixed U13a pin/measurement unchanged.

## Actual local evidence (prototype, not a full source build)

Downloaded #34 golden artifact 16019694293; actual source.json says head df86c9c, whose Git tree is identical to main c8217c6. Used the CI browser head.mjs engine as control; applied the transpiled exact new depth module (Git blob 85c20bcdee9a6a7310585ff5269d658cdc5ca08b) and two guarded integration substitutions to a copy. Chromium Canvas 2D ran locally with explicit frozen fixture masks; used blob module loading because container HTTP and GitHub DNS are restricted. This is actual engine output, not a simulated picture, but it is not a fresh Vite build or test of committed app routes. All 42 pairs across six themes, four aspects, three seeds: raw-pixel repeat seek exact, city/mapping hash identical, time/duration/phase and counts preserved, cache build counters stable on seek. Changed pixels 682–108329 (all 42 changed). Candidate portrait wallpaper changes only 0.13–0.74%: the focal display wall problem is still open for A2. Visual comparison suggests modest distant depth improvement, not a complete cinematic scene or independent blind signoff.

| Theme | dense-hold changed pixels | wallpaper changed pixels |
| --- | ---: | ---: |
| Midnight Gold | 84126 | 682 |
| Neon Future | 108329 | 995 |
| Moonlit City | 100445 | 1137 |
| Winter Letter | 106673 | 1210 |
| Harbor Lights | 89494 | 1121 |
| Minimal Noir | 39268 | 3859 |

## Acceptance and limitations

Public CI must run full TypeScript/unit/build, E2E, U13b isolated experiment and paired native 42-fixture comparison/performance; upload real baseline/candidate PNGs, color and grayscale sheets and reports as existing u13a-golden-and-performance artifact. New module unit tests check deterministic actual canvas pixels, bounded heights, aspect/focus behavior, monotonic air and zero haze on display. DNS prevents local npm ci and full source checkout; local prototype cannot prove full app build or video/export parity. Full independent artistic review, continuous motion and real devices still pending. A2 handles aspect-specific foreground/portrait framing. U13 fixed reference cumulative moonlit mobile alert +12.29% remains open; do not reset baseline. No rollout of U13b AI sky/dynamic perspective. No merge or deployment by the implementation agent.

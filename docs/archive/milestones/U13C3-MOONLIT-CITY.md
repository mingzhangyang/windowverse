# U13c-3 · Moonlit City — negative space and slender architecture

**Draft candidate.** Started from main 379af0f after #30 merged, with no open PR. [#30 final PR CI](https://github.com/mingzhangyang/windowverse/actions/runs/47690170930) passed; [main CI](https://github.com/mingzhangyang/windowverse/actions/runs/47697998238) was still running at kickoff. See [Moonlit City concept](../../assets/art-of-light/u13-moonlit-city.svg).

## Architecture direction

A quiet skyline under the moon: narrow office towers rising in a rhythm of tall spires, chamfered crowns and short terraced annexes. A low-density two-tier distant skyline with real gaps, subtle silver vertical piers and cool glass on the display buildings. The existing moon position, fog, water, camera and text lighting are not changed. No new raster asset, dependency, per-frame geometry or bright artificial highlights.

- Derive all decorative geometry after the original planner, aspect crop, world extents and foreground. An independent per-ID stream narrows each suitable facade to roughly 60–74% of its old width (subject to the four-column minimum), centers it in the old plot, and bounds the actual roof below the original facade top. The shortest/undersized plots are left unchanged. Tall towers and short annexes use the same low-occupancy office window style.
- The original display buildings, IDs, grid, ambient stream and world scale remain exact. Preserve the old decorative firework span as well as roof envelope; neither tighter physical widths nor lower roofs change firework placement or timing. Custom roofs are drawn in the cached architecture layer and reflected via the existing mirror. Legacy antennae on rebuilt decorative buildings are removed.
- Theme-specific vertical piers replace the generic mullions and horizontal floor bands. Their bounds account for the minimum one-pixel window width, and cramped gaps are skipped. A thin cornice sits above row zero. This treatment still gives portrait/large-matrix layouts a visual identity when their aspect crop leaves no suitable decorative plots.
- Distant skyline density drops from 0.90 to 0.74, with each building centered inside a narrower 0.56-width slot fill factor. Two tiers remain bounded and deterministic. No change to other themes' skyline arithmetic.
- Renderer version 0.4.3; append share-wire enum ID 5 without reordering prior IDs or changing the frozen classic payload. No historical renderer branch.
- Golden scope: 0.4.2 → 0.4.3 changes seven Moonlit City fixtures only; the other 35 are pixel/geometry identical. All 42 retain mapping, timing, visible text/firework counts and deterministic seek. The immutable U13a performance reference remains unchanged.

## Verification and exit

Run normal CI (typecheck, unit tests, production build budget, E2E, U13b isolated experiment, paired golden/performance). Inspect the real before/after contact sheet in color and grayscale, all four ratios and three seeds, dense Chinese glyphs, full Latin words, firework, scroll, weather, wallpaper, camera and reflections, including export. Check the new gaps and silhouettes at thumbnail size; visual approval is separate from technical checks. The outstanding U13a cumulative performance/device and U13b blind-review gates remain open; this slice does not promote either unaccepted image/perspective factor.

Exit: one-theme candidate only. Do not deploy or claim final visual acceptance from CI alone. Next U13c-4 Neon Future begins after this PR is reviewed and merged.

# U13c-4 · Neon Future — asymmetric architecture

**Draft candidate.** Started from main 42a2294 after #31 merged, no open PR. [#31 final PR CI](https://github.com/mingzhangyang/windowverse/actions/runs/47699110672) passed; [main push CI](https://github.com/mingzhangyang/windowverse/actions/runs/47699960840) was in progress at kickoff. See [Neon Future concept](../../assets/art-of-light/u13-neon-future.svg).

## Architecture direction

A futuristic city with offset structural cores, supported cantilever sky decks, blade and split crowns, recessed lobby bands and understated cyan/magenta seams. The city should be identifiable by form alone, not by luminous decoration. Existing rain, text color, camera and water behavior remain unchanged.

- Derive eligible decorative towers after the original layout, aspect crop, world extents and foreground. Use an independent seeded stream per ID. The core moves left or right within its old plot; a cantilever projects from that core within the original plot. Narrow or short legacy plots are unchanged; eligible narrow plots use blade/split roofs instead of cantilevers. Preserve old firework obstacle span and height. Decorative roof rise stays within the former facade top. Limit new side faces to the original plot.
- Three cached roof silhouettes use solid volume, gradient material and one restrained glazing seam, not additional animated lights. Tint the overhang with the existing aerial perspective. Existing structure reflections include the new geometry.
- Display facades retain exactly the original grid, position, height and seeded ambient stream. Where an existing stepped or crown roof provides room, substitute a split or blade crown inside that old volume; where there is a mast, add shoulders below it and retain the actual beacon. Flat display rooftops do not gain a new obstruction. New structural spines and lobby bands fit only in actual screen gaps, accounting for the minimum one-pixel pane dimension; cramped gaps are skipped. No additional text mapping or per-frame cost.
- Distant step roofs become dark sloping blades in this theme only. No new bitmap, shader, dependencies, sky/perspective experiment rollout or additional bright light effects.
- Renderer version 0.4.4, append share-wire enum ID 6; previous IDs and frozen classic payload remain stable.
- Golden scope: 0.4.3 → 0.4.4 changes the seven Neon Future fixtures only; other 35 pixel/geometry identical; all 42 preserve mapping, timing, visible text/firework counts and deterministic seek. Fixed U13a performance reference unchanged.

## Verification and exit

Review the real CI golden contact sheet in color and grayscale at all four ratios and three seeds; in particular inspect silhouettes, rain and reflection, near-portrait text legibility, firework, scroll, export and camera motion. Normal public CI runs typecheck, unit tests, build budget, E2E, U13b isolation and paired golden/performance tests. The U13a cumulative performance/device and U13b human blind-review gates are still separate; no claim of acceptance or deployment is implied.

Exit: this one theme only. U13c-5 Minimal Noir begins after review and merge.

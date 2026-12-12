# U13c-5 · Minimal Noir — architectural negative space

**Draft candidate.** Based on main 8d79107 after #32 merged with [passing PR CI](https://github.com/mingzhangyang/windowverse/actions/runs/47700546893). No stacked branch. See [Minimal Noir concept](../../assets/art-of-light/u13-minimal-noir.svg).

## Architecture direction

The visual identity is a black-and-white architectural composition, not a recolored office district. At most one tall monolith per flank of the display cluster; all other decorative plots become low windowless plinths. Neutral geometric planes and very sparse flat distant masses provide visual rhythm. A white message and its reflection remain the focus.

- Preserve the full legacy layout, RNG consumption, world extents, foreground, display objects and all display windows. Select the tallest suitable plot on each occupied flank after aspect trimming. No added anchor if a flank is absent; no new obstruction over text. Recompose only decorative buildings with per-ID seeded randomness. Monoliths occupy roughly 50–66% of their former width, with low plinths capped at 52 world units; all fit inside their original plots. Preserve their original horizontal and vertical firework obstacle envelopes.
- Decorative volumes are truly windowless (zero rows, columns, windows, ambient level, and antenna height), not dark grids. The display buildings retain their mapped and ambient cells; no new mapper rule. Static architecture uses neutral solid rectangles with a restrained secondary plane, no grain or extra geometry. Display cap/side details are restricted to the actual empty margins. The existing structure/reflection pipeline is unchanged.
- Two distant tiers retain deterministic generation, with density 0.52, fill factor 0.48, flat roofs and no lamps. Reduce default ambient light and stars; remove the theme's masts, aviation beacons, moving post-process motes and film grain. Preserve the configured weather, user text color, playback, camera, white default text, reflection band/strength and quality behavior. This is neutral default art, not a forced grayscale filter over user choices.
- Renderer version 0.4.5; append share-wire ID 7 without reordering previous IDs. Golden scope: 0.4.4 → 0.4.5 changes all seven Minimal Noir fixtures only, other 35 remain pixel/geometry identical; all 42 retain mapping, timing, visible text/firework counts and deterministic seek. Fixed U13a performance reference unchanged.

## Verification and exit

Local isolated planner/painter: four Node 22 tests passed, including 66,000 parameter combinations, selection/exclusion, real Skia neutral pixels and 432 display margin cases. Normal public-repository CI runs full typecheck, unit suite, build budget, E2E, U13b isolation and paired 42-case golden/performance tests. Six new unit tests cover the real city, all four ratios, 16/48-cell glyphs, mapping/scroll/fireworks, frame windows, distant roofs and real canvas bounds. Full local checkout is blocked by DNS; full-scene evidence and physical device performance are still required. Review grayscale/negative-space hierarchy, both narrow and wide scenes, text visibility, explicit weather, reflection and camera movement, high-resolution exports and deterministic seek. U13a fixed-reference performance and U13b human review remain separate outstanding gates.

Exit: one-theme candidate; no deployment or final visual approval implied. Next U13c-6 Midnight Gold starts after this candidate is reviewed and merged.

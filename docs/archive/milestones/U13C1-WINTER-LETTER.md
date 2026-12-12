# U13c-1 · Winter Letter — residential architecture candidate

**Draft; not a promotion decision.** The owner requested starting U13c while #28 (U13b evidence tooling) is open. This branch is directly based on main a02d3ef, not #28, and intentionally avoids its changed paths. It does not use the unaccepted Midnight Gold AI plate or perspective experiment. The U13b human, performance and device gates remain open. Do not merge or deploy this candidate as accepted art without resolving the gates.

## Direction
First independent theme: Winter Letter (雪夜来信). A quiet residential quarter rather than a recoloured office skyline. Shorter concrete houses in the old decorative plots, varied gabled/hipped slate roofs, a restrained snow cap, and snowy ledges on the message apartment blocks. Retain the warm window lights and existing winter atmosphere. No new bitmap, shader, runtime dependency or per-frame roof drawing.

- The original planner, trimming, RNG, world scale and foreground run first. Rebuild eligible decorative houses with an independent per-ID stream. All display buildings, text windows, plot footprints, ordering and geometry are unchanged. Legacy plots too small for the six-row/four-column grid remain untouched.
- New roof shapes fit below each old decorative facade top. The original roof obstacle envelope is kept for exact firework planning. The cached roof, haze and cornice share the existing architecture/reflection path; roof decoration never crosses the display window margin.
- Portrait layouts can trim away all decorative houses, so display material and roof ledges carry a small amount of residential character there. Further improvements to display-building silhouettes, distant skyline, camera and water are deliberately outside this slice.
- Renderer version 0.4.1; five unaffected themes must be pixel-identical against the 0.4.0 base. All 42 golden cases still require stable seek, same glyph/firework mapping, timing and visible content. The seven Winter Letter cases must show an actual pixel change. The existing U13a fixed performance reference remains unchanged.

## Verification and exit
Run npm ci, npm run typecheck, npm test, npm run build and the existing paired golden/performance script against the exact PR base. CI retains the real 42-case images/contact sheet and metrics. Review winter's four ratios, three seeds, clear/rain/snow/fog, mixed Chinese/English, firework, wallpaper and low-motion cases; inspect grayscale identity, legibility, water reflection, high-resolution exports and continuous camera motion. Existing CI tests are not a substitute for human or physical-device visual signoff. Repeat the fixed-reference performance measurements and resolve confirmed >10% regressions; the earlier mobile-portrait warnings are still open.

Scope/exit: one-theme candidate; no other theme redesign and no production merge until the outstanding acceptance criteria are resolved. Next slices may address Harbor Lights, Moonlit City, Neon Future and Minimal Noir separately; Midnight Gold requires its own validated decision. Stop after this scoped PR rather than layering more branches.

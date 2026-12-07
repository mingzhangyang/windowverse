# U14g · Compact-stage display composition

**Candidate, not final art acceptance.** Base main `710048c` after #41 merged. Renderer 0.4.13 → 0.4.14, compact share-wire ID 16 appended. Closes the structural limitation recorded in [U14 plan](U14-CINEMATOGRAPHY.md), [U14f](U14F-FINAL-GRADE.md) and the [U14 acceptance report](U14-ACCEPTANCE.md): on 9:16 / 4:5 / 1:1 stages the city was a wall of aligned display towers.

## Cause (measured on the real engine)

At 9:16 every theme and every text produced the same city: 4 display towers (19/16/18/19 columns, heights 314/314/356/314) and **zero** decorative buildings. The skyline layout plans display towers independent of the message, and the M4 portrait trim may only drop decorative plots; display towers alone exceeded the target width, so the whole skyline was cut. The planned height `max(320, 120 + rnd·260)` clamps to the floor about 77% of the time, so the towers were also nearly the same height. A per-char love letter lights one glyph at a time and used one of those four towers.

## Change (compact stages only, aspect < 1.24)

1. **Content-aware display run** (`src/engine/city/portraitComposition.ts`, `focusDisplayRun`). `displayDemand(cfg)` lists the glyph count of every static facade unit. The generator keeps the fewest centred display towers that satisfy both mapper conditions for the largest unit (flowed total columns, and whole glyphs per facade so no glyph crosses a street); a unit that does not fit the full display set already falls back to per-char and needs one glyph. Other display towers become lower decorative plots from their own seeded stream, and the existing trim keeps neighbours on both sides, capped at the width the full display wall had, so glyphs never shrink for decoration. Scroll (the facade is the reading window) and any show with Latin-word or sky-word units (raster-dependent widths) pass no demand and keep every tower.
2. **Silhouette rhythm** (`displayRhythm`). When two or more display towers remain, a seeded peaked profile in whole window rows: the shortest tower stays exactly at its height (cross-building text rows anchor to it, `rows.ts`), one inner tower rises 18–24%, the rest step down with at least two rows between neighbours, all below the world height. Columns are unchanged. Restrained because firework words plan in the open sky above the roofs; shows with sky words skip it, and twin towers keep matched heights.

16:9 and other landscape stages are untouched (unit test: generated cities deep-equal). No change to glyphs, mapper, timeline rules, lighting, water, weather, camera or theme art.

## Evidence

- [Golden before/after, changed compact shots](../assets/art-of-light/u14g-compact-composition.jpg): wallpaper 9:16, single symbol 4:5, FOREVER 1:1, six themes (left main, right U14g). [Real show types at 9:16](../assets/art-of-light/u14g-portrait-shows.jpg): default scroll, per-char 我想你了♡, per-word 我想你 了, FOREVER (Midnight Gold, Harbor Lights).
- Native golden 0.4.13 → 0.4.14 (`compositionTransition`): 42 rows, 0 failures. 24 exact controls, pixel-identical with the same city and mapping (all 16:9 shots, plus compact shots whose display towers did not change: firework words and twin-tower words). 18 changed: wallpaper 4 → 1 tower and symbol-exit 2 → 1 tower with glyph scale ×1.23; word-hold rhythm only with the same 5 towers and columns, scale ×1.003. All keep time, duration, phase, text-window and spark counts, world height and a safe camera; sampled text luma ratio 0.999–1.004.
- Unit tests (`tests/unit/u14g-portrait-composition.test.ts`): landscape equality; a single centred hero with neighbours on both sides, never taller or (beyond seeded street jitter) wider; identical mapper outcomes against the full city over 4 seeds × 4 layouts × 3 aspects × 6 demands, with whole glyphs per facade; rhythm invariants; twin and sky-word exemptions; engine/timeline parity for per-char, per-word, whole and per-line at 9:16, 4:5 and 1:1.
- Local: typecheck, 417/417 unit, 106/106 node, build 125,662 B gzip, E2E 139/139. Performance shots (16:9 scroll and 4:5 firework) are exact controls, so the frozen U13a comparison is unaffected.

## Open

- The city now depends on the show text at compact ratios: per-word or whole text that changes its largest segment re-composes the city while editing. Per-char text never does.
- Scroll and multi-letter Latin words still use the full display set (only the rhythm helps there); a narrower scroll window would trade reading time and is not changed.
- Independent art review and physical-phone viewing remain required, as for all U14 stages.

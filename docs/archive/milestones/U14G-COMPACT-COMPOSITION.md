# U14g · Compact-stage display composition

**Candidate, not final art acceptance.** Base main `710048c` after #41 merged. Renderer 0.4.13 → 0.4.14, compact share-wire ID 16 appended. Closes the structural limitation recorded in [U14 plan](U14-CINEMATOGRAPHY.md), [U14f](U14F-FINAL-GRADE.md) and the [U14 acceptance report](U14-ACCEPTANCE.md): on 9:16 / 4:5 / 1:1 stages the city was a wall of aligned display towers.

## Cause (measured on the real engine)

At 9:16 every theme and every text produced the same city: 4 display towers (19/16/18/19 columns, heights 314/314/356/314) and **zero** decorative buildings. The skyline layout plans display towers independent of the message, and the M4 portrait trim may only drop decorative plots; display towers alone exceeded the target width, so the whole skyline was cut. The planned height `max(320, 120 + rnd·260)` clamps to the floor about 77% of the time, so the towers were also nearly the same height. A per-char love letter lights one glyph at a time and used one of those four towers.

## Change (compact stages only, aspect < 1.24)

1. **Content-aware display run** (`src/engine/city/portraitComposition.ts`, `focusDisplayRun`). `displayDemand(cfg)` lists the glyph count of every static facade unit. The generator keeps the fewest centred display towers that satisfy both mapper conditions for the largest unit (flowed total columns, and whole glyphs per facade so no glyph crosses a street); a unit that does not fit the full display set already falls back to per-char and needs one glyph. Other display towers become lower decorative plots from their own seeded stream, and the existing trim keeps neighbours on both sides, capped at the width the full display wall had, so glyphs never shrink for decoration. Scroll (the facade is the reading window) and any show with Latin-word or sky-word units (raster-dependent widths) pass no demand and keep every tower.
2. **Silhouette rhythm** (`displayRhythm`). When two or more display towers remain, a seeded peaked profile in whole window rows: the shortest tower stays exactly at its height (cross-building text rows anchor to it, `rows.ts`), one inner tower rises 18–24%, the rest step down with at least two rows between neighbours, all below the world height. Columns are unchanged. Restrained because firework words plan in the open sky above the roofs; shows with sky words skip it, and twin towers keep matched heights.

16:9 and other landscape stages are untouched (unit test: generated cities deep-equal). No change to glyphs, mapper, timeline rules, lighting, water, weather, camera or theme art.

## Evidence

- [Golden before/after, changed compact shots](../../assets/art-of-light/u14g-compact-composition.jpg): wallpaper 9:16, single symbol 4:5, FOREVER 1:1, six themes (left main, right U14g). [Real show types at 9:16](../../assets/art-of-light/u14g-portrait-shows.jpg): default scroll, per-char 我想你了♡, per-word 我想你 了, FOREVER (Midnight Gold, Harbor Lights).
- Native golden 0.4.13 → 0.4.14 (`compositionTransition`): 42 rows, 0 failures. 24 exact controls, pixel-identical with the same city and mapping (all 16:9 shots, plus compact shots whose display towers did not change: firework words and twin-tower words). 18 changed: wallpaper 4 → 1 tower and symbol-exit 2 → 1 tower with glyph scale ×1.23; word-hold rhythm only with the same 5 towers and columns, scale ×1.003. All keep time, duration, phase, text-window and spark counts, world height and a safe camera; sampled text luma ratio 0.999–1.004.
- Unit tests (`tests/unit/u14g-portrait-composition.test.ts`): landscape equality; a single centred hero with neighbours on both sides, never taller or (beyond seeded street jitter) wider; identical mapper outcomes against the full city over 4 seeds × 4 layouts × 3 aspects × 6 demands, with whole glyphs per facade; rhythm invariants; twin and sky-word exemptions; engine/timeline parity for per-char, per-word, whole and per-line at 9:16, 4:5 and 1:1.
- Original candidate local record: typecheck, 417/417 unit, 106/106 node, build 125,662 B gzip, E2E 139/139. The golden scroll shots at 16:9 and sky-word shots are exact controls, but the performance protocol overrides each shot's aspect with the viewport ratio. At 540×960 the three mixed-scroll shots run the new rhythm (seed 172, skyline); they are **not** exact controls. The U14f work/timing adjudication does not cover them.

### Performance follow-up

[CI run 47941179591](https://github.com/mingzhangyang/windowverse/actions/runs/47941179591) on `85b3e72` ran the original adjacent (`710048c`) and frozen U13a protocols at their actual profile ratios. The changed mobile-portrait mixed-scroll rows, single-run p95 change (frame / PNG export):

| Theme | Adjacent | Frozen U13a |
| --- | --- | --- |
| Midnight Gold | +9.0% / +9.7% | +5.7% / −12.3% |
| Moonlit City | −1.8% / −3.7% | +2.7% / −8.5% |
| Harbor Lights | +4.3% / +1.4% | +5.6% / −5.3% |

No changed mobile scroll row crossed the unchanged 10% p95 review threshold in that single run; this is not a repeat-based conclusion. The adjacent run also flagged mobile Winter firework frame +34.1% and Noir firework PNG +264.3%; neither is a confirmed regression without controlled repeats. The previously documented cumulative desktop Gold cost is still open.

Before accepting U14g, run these unchanged protocols on the repaired HEAD (with the full Git history and native canvas dependencies), retain their reports, and adjudicate each changed row without changing thresholds:

```sh
node scripts/u14-canvas-ops.mjs --baseline 710048c755df1531a0f245846f42bdeabd435e13
node scripts/u14-canvas-ops.mjs --baseline 27697659efb6ff801cabe95aad83499fc41bdbf6
node scripts/u14-perf-repeat.mjs --baseline 710048c755df1531a0f245846f42bdeabd435e13 --repeats 5
```

The repeat tool runs both adjacent and frozen protocols. The corrected Canvas work tool uses one baseline-derived timestamp and the same measured frame interval as the timing protocol; its reports are saved separately under `test-results/u14-canvas-ops/<baseSha>/<headSha>/u14-canvas-ops.json`. Both work comparisons were rerun with the corrected tool at `187134a` (below). Playwright clears `test-results/` when the E2E suite starts, deleting the work, repeat and golden reports: run the performance commands after E2E, or copy the raw reports out of `test-results/` before running E2E.

### Measured on repaired HEAD (`a9f47e4` timing, `187134a` work)

Timing repeats on `a9f47e4`; Canvas work on `187134a` (no renderer change between them). Same 4-vCPU host, @napi-rs/canvas, unchanged protocols and 10% threshold; raw reports are regenerated by the commands above (`test-results/u14-canvas-ops/`, `test-results/u14-perf-repeat/`).

**Canvas2D work vs main `710048c`, corrected matched-frame tool at `187134a`:** 9/12 rows identical, method by method and by pixel area (every desktop row and every mobile firework row). The three mobile-portrait mixed-scroll rows changed:

| Theme | Frame calls / 30 frames | Export calls | drawImage area | Clips |
| --- | --- | --- | --- | --- |
| Midnight Gold | 114,121 → 115,060 (+0.8%) | 6,694 → 6,854 (+2.4%) | −0.2% | 6,180 → 6,158 (−0.4%) |
| Moonlit City | 105,885 → 106,876 (+0.9%) | 6,323 → 6,493 (+2.7%) | −0.2% | 4,860 → 4,838 (−0.5%) |
| Harbor Lights | 105,782 → 105,375 (−0.4%) | 6,435 → 6,561 (+2.0%) | −0.2% | 4,854 → 4,596 (−5.3%) |

The original helper (independent time per engine, measured frames 80 ms after the anchor) gave +0.9% / +1.0% / −0.03% frame calls for the same rows; the corrected counts confirm the same conclusion.

**Canvas2D work vs frozen U13a `2769765` (cumulative U14), corrected tool at `187134a`:** all 12 rows differ, as expected for U14 as a whole. Examples: desktop Midnight Gold mixed-scroll 90,951 → 144,723 frame calls (+59%), drawImage area +64%, clips 120 → 10,582 per 30 frames; mobile Harbor mixed-scroll 79,434 → 105,375 (+33%).

**Five controlled repeats, adjacent (`710048c` → `a9f47e4`), changed rows:**

| Mobile mixed-scroll | Pooled p95 frame / export | Median p95 frame / export | Pooled p50 frame / export | Verdict |
| --- | --- | --- | --- | --- |
| Midnight Gold | +8.8% / +0.1% | +3.5% / +3.5% | −0.1% / +3.2% | not confirmed (2/5 single-run alerts) |
| Moonlit City | −7.8% / +6.0% | −6.9% / +8.6% | −6.7% / +0.4% | not confirmed (1/5) |
| Harbor Lights | −13.9% / +1.7% | +5.8% / +2.9% | +5.4% / +0.4% | not confirmed (1/5) |

The rule also flagged adjacent desktop Neon firework-hold (median p95 +29.3%, pooled +14.9%). The original work counts and golden frame are identical, consistent with the A/A noise pattern in the [U14 acceptance report](U14-ACCEPTANCE.md), but this does not by itself disprove a timing regression; the repeat rule still flags the row for review.

**Frozen U13a reference (cumulative U14, not U14g alone):** the rule confirms desktop Midnight Gold mixed-scroll (pooled p95 +17.6%, p50 +16.9%, the previously recorded cumulative cost), desktop Winter firework-hold (p95 +10.7%, but p50 −2.4%: p95-only noise pattern), and mobile Harbor mixed-scroll (pooled p95 +10.3%, median +12.2%, p50 +7.0%). U14g's own share of the mobile Harbor row is −0.4% frame work (corrected count) and a non-confirmed adjacent p50 +5.4%; the adjacent timing result does not establish which stage accounts for the cumulative cost. Both mixed-scroll cumulative rows need explicit review approval or a separate performance PR; this PR does not waive them.

Conclusion for U14g timing: no confirmed adjacent regression on the rows it changes. Corrected matched-frame Canvas work counts (adjacent and frozen) are recorded above. Cumulative U14 review items remain open.

## Open

- The city now depends on the show text at compact ratios: per-word or whole text that changes its largest segment re-composes the city while editing. Per-char text never does.
- Scroll and multi-letter Latin words still use the full display set (only the rhythm helps there); a narrower scroll window would trade reading time and is not changed.
- Independent art review and physical-phone viewing remain required, as for all U14 stages.

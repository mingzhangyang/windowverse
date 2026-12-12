# U13b · Acceptance checkpoint (after PR #27)

**State: evidence collection, not acceptance or U13c rollout.** Main a02d3ef; [PR #27](https://github.com/mingzhangyang/windowverse/pull/27) and [main push CI](https://github.com/mingzhangyang/windowverse/actions/runs/47558635298) succeeded. The production renderer remains unchanged. This checkpoint does not alter the original [pilot protocol](U13B-MIDNIGHT-GOLD-PILOT.md), [U13a requirements](U13A-ARCHITECTURE-BASELINE.md), or [roadmap](U13-U19-ART-OF-LIGHT.md).

## Use one immutable blind packet

The [final PR CI #78](https://github.com/mingzhangyang/windowverse/actions/runs/47548283732) produced the following exact artifacts. Actions storage expires; download and retain these separately. Do not mix artifacts from the main push, a later run, or another attempt of the same run (A/B randomization can change). The run ID printed on a score sheet is a label, not cryptographic proof of correspondence; verify the exact artifact IDs before decoding.

| Artifact | ID | Contents |
| --- | --- | --- |
| [Blind review](https://github.com/mingzhangyang/windowverse/actions/runs/47548283732/artifacts/15944966011) | 15944966011 | 14 neutral pairs, 28 original PNGs |
| [Evidence — sealed until scores complete](https://github.com/mingzhangyang/windowverse/actions/runs/47548283732/artifacts/15944826753) | 15944826753 | Reveal key, report, actual exports, camera and motion evidence |
| [Golden and performance baseline](https://github.com/mingzhangyang/windowverse/actions/runs/47548283732/artifacts/15944559356) | 15944559356 | 42 original thumbnails, exact golden report, hosted performance and browser harness |

The blind ZIP and U13a ZIP were downloaded and inspected for completeness; the reveal artifact was **not** opened. The offline scoring page can be regenerated without the reveal artifact and without installing dependencies:

```sh
# Extract the exact blind ZIP into ./blind first.
node experiments/u13b/review.mjs prepare 47548283732 ./blind
# Open blind/index.html locally. Each rater uses a distinct anonymous ID.
# After all independent scores are locked, the coordinator alone opens the
# exact evidence ZIP and executes:
node experiments/u13b/review.mjs score 47548283732 ./evidence/reveal-key.json ./scores/R01.csv ./scores/R02.csv ./scores/R03.csv > art-decision.json
```

The offline page preserves the original 28 PNGs and their neutral file labels, collects five 1–5 scores for both sides of each pair, and exports a complete CSV. Do not use the older blank scores.csv template with this CLI; use the page export. On the text-free wallpaper fixture the legibility criterion is interpreted as visual clarity; all raters use the same rule. Scores are held in the open tab only; download before closing it. The script checks exact fixture/side coverage, integer scores, distinct reviewer IDs and reveal consistency. Three IDs do not prove three independent humans: the coordinator must confirm independence. It computes each contrast separately using the pre-registered 0.5/5, five-of-seven and zero average legibility-loss gates. Even a passing art decision cannot authorize promotion.

## Observed U13a evidence from the same CI run

These are the actual unmodified report observations from artifact 15944559356 (base 00a3d0cfa3eb34366286f30ea44ae141b2b054f6, tested merge af58366a6286094d537a4e782304bcb642830342), not the original U12-to-U13a acceptance run:

- Strict golden report: 42 cases, zero failures, zero changed pixels, geometry/mapping/time identical in every row.
- 42 generated 240×240 thumbnails; source PNGs and both JSON reports were extracted into a local archive. **Repository thumbnail archive still pending**; copy the exact original thumbnails, not fabricated or recompressed previews.
- Hosted native Canvas: 12 paired measurements; adjacent frame and PNG p95 changes stayed within +10%. Fixed-reference cumulative reviewRequired=true.
- The cumulative mobile-portrait frame p95 alerts are midnight-gold-mixed-scroll +39.807%, winter-letter-firework-hold +38.024%, minimal-noir-firework-hold +19.470%. These are noisy hosted same-host measurements, not phone measurements and not confirmed regressions. The acceptance gate remains open until controlled repeat measurements and reviewer resolution.

Source file SHA-256:
- golden-report.json: e337e11f8d31db7df4de1a13e4af4256591981f85db9741b49925aa93c45eeb5
- performance.json: 90cc15594c10def505ba96a60f3cd5ba8d9fed2db9d5d74f95e9b79e4da12c0c

To preserve the thumbnails, extract artifact 15944559356 into an empty directory and check the report hashes above before copying the 42 original thumbnails into docs/assets/art-of-light/golden-u13a/. Record the source run and review the contact sheet before accepting U13a. Keep the raw hosted report separately from the immutable actual-device reports required by the U13a document.

## Exit checklist

- [x] Confirm #27 merged and main CI green; no other open PR at kickoff.
- [x] Confirm complete blind packet and actual U13a golden report; keep reveal sealed.
- [x] Implement offline scoring and automated independent-contrast art gate; add regression tests.
- [ ] Retain 42 original baseline thumbnails in Git; inspect contact sheet.
- [ ] Collect at least three independent complete human CSVs from the exact blind packet.
- [ ] Reveal and archive anonymized CSV and decoded art results; inspect original exports, reflection, pan and actual motion; assess each technical budget.
- [ ] Resolve the cumulative alerts through controlled repeats against the immutable reference. Measure physical desktop and mid-range mobile, recording device, OS, browser and conditions.
- [ ] If a factor passes, integrate only that factor on a separate Midnight Gold production PR; verify editor, recipient, screenshot/JPEG, poster, video, deterministic mapping, first load, fixed-reference cumulative performance and visual approval. If neither passes, revise or retain procedural. No other-theme rollout until acceptance.

**Scope/exit:** one evidence-tooling PR with no renderer, asset, layout, service worker, production bundle, or deployment changes. Exit this PR when its tool tests and independent review pass; this is not the exit from U13b. Stop at external reviewer/device gates rather than fabricate results. Public repository runs ordinary CI.

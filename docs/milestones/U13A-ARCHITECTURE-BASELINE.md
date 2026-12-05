# U13a · Architecture boundary and golden baseline

**Implementation submitted; acceptance pending.** Roadmap: [U13–U19 Art of Light](U13-U19-ART-OF-LIGHT.md). Pinned U12 engine: [32f7b7b](https://github.com/mingzhangyang/windowverse/commit/32f7b7b2e407416f9b98d6100bfe4c99f1cbbbff); PR #25 added documentation only. No U13b artistic changes and no rendererVersion bump are intended.

## Boundaries

| Module | Owns | Must not own |
| --- | --- | --- |
| city/layoutPlan | ordered, seeded display/decorative building specs (discriminated roles) | window geometry or drawing |
| city/windowGrid | immutable pitch/margins, minimum glyph capacity, snapped display heights | material, roof, color |
| city/building | physical building and ambient window instantiation; legacy random call sequence | glyph placement |
| city/displayFacade | minimal, read-only mapping input and ordered selection | decorative geometry or material |
| mapping/mapper, rows, scroll | whole-glyph, word, alignment and scroll placement | theme or rendering details |
| renderer/sceneGeometry | world-to-screen facade/window rectangles and haze | art drawing and text mapping |
| renderer/architecturePainter | cached structure drawing, roof/material/facade details, grain tiles | text placement, animation, compositing |
| renderer/renderer | orchestrates cached layers, camera, lighting and reflection | building generation |

The existing ordered city list remains the renderer's draw order. Do not concatenate separate display/decorative lists or change RNG consumption in U13a: IDs, ambient states, facade positions, and grain variation depend on it. Later themed planners must keep text rows and logical column ordering, and must not paint across the display cells. Independent decorative random streams can be introduced in U13b (with a rendererVersion bump if pixels change).

## Golden set and CI

`scripts/u13a-cases.mjs`: 42 fixtures (six themes × seven shots), all four aspect ratios, three fixed seeds, fixed glyph masks, camera/weather/low-motion settings, and phase-relative timestamps resolved by the baseline engine. Explicit 16×16 glyph masks derived once from Noto Sans CJK SC Bold (SIL OFL 1.1; https://github.com/notofonts/noto-cjk), rather than machine-dependent live font fallback. No font files are embedded. Wallpaper is the completed non-looping show, with no lit text or firework; no invalid empty scene.

Run from a checkout with the U12 commit available:

```sh
npm ci
npm run typecheck
npm test
npm run build
node scripts/u13a-golden.mjs --strict
# A later PR compares against its reviewed base instead:
node scripts/u13a-golden.mjs --baseline <base-commit>
```

The script creates a temporary detached worktree, bundles both actual engines with the same installed esbuild/canvas, supplies identical ShowConfig including snapshots, draws at exactly the baseline-resolved time, and compares raw RGBA pixels (not PNG file metadata). It also checks repeat seek determinism, serialized city, glyph/word/scroll/firework mappings, duration and resolved time. The baseline fixtures must contain actual lit text or sparks, except wallpaper. Same rendererVersion means **zero changed pixels**, same geometry and mapping, and same time. Later visual upgrades must explicitly bump rendererVersion and receive human visual review; an intentional version bump is not evidence of acceptable art.

Output under `test-results/u13a-golden/`:
- baseline/candidate full PNGs, differing-pixel masks, side-by-side contact sheet;
- golden-report.json with case parameters, hashes, changed pixel counts and actual content counts;
- thumbnails/ (240×240 letterboxed baseline previews). **Copy the actual generated previews into docs/assets/art-of-light/golden-u13a/ and record the source run before accepting U13a.** Do not commit full-size renders or fabricated previews.
- performance.json and browser/ device harness.

CI compares the PR base and tested merge commit, using one host and unchanged dependency lock. For this PR, base #25 has identical runtime code to pinned U12. CI uploads artifacts even when a later assertion fails. Future PRs compare against their own base; review the contact sheet before updating the baseline thumbnails. The artifact is temporary, not a durable image archive.

## Performance measurement

Same backend, fixed seed/case and viewport, quality 0, 5 warm-up draws and 30 measured renders (synchronous renderAt plus one-pixel readback to flush canvas), one warm-up export and 10 measured 1× PNG exports (new offscreen engine, load/render/PNG encode; excludes filesystem/network write). Per-shot p50 and nearest-rank p95 with raw samples. Alternate before/after order. Test all six themes at 1920×1080 and 540×960. A hosted runner is noisy: report changes above +10% for frame p95 or PNG export p95; rerun under controlled conditions, and block acceptance if a confirmed regression exceeds 10% unless explicitly approved. Do not reduce quality to pass.

Hosted native Canvas timings at two viewport sizes are **not** measurements of two hardware devices. For the physical desktop and mid-range mobile browser:
1. Generate the artifacts with `npm run build` followed by the golden script. Serve `test-results/u13a-golden/browser/` on a trusted LAN (e.g. `python -m http.server 8765 --bind 0.0.0.0 --directory test-results/u13a-golden/browser`). Open `u13a-browser.html` in a foreground tab. Choose the matching fixed pixel profile.
2. On each physical device, close other tabs, note the device model, OS, browser, power/thermal conditions and source SHA; run both engines on that same device, save JSON, repeat if noisy. Real iPhone/Android is not inferred from viewport emulation. Serve only on a trusted private network; stop the server afterward.
3. Record the accepted values and device metadata here and link from roadmap section 10. Retain raw results. Browser and native Canvas measurements are separate baselines.

| Evidence | State |
| --- | --- |
| U12 → U13a zero-pixel 42-case comparison | Pending CI |
| Hosted desktop-size and portrait-size p50/p95 and PNG export | Pending CI |
| Actual desktop browser p50/p95 and PNG export | Not measured |
| Actual mid-range mobile browser p50/p95 and PNG export | Not measured |
| Durable baseline thumbnails | Pending generated artifact |
| Existing regression suite, build and ≤150 KiB gzip budget | Pending CI |

## Exit conditions

- Existing tests, new boundary tests, all 42 exact pixel comparisons, seek and geometry/mapping checks, build budget, E2E and independent review pass.
- Inspect contact sheet and commit baseline thumbnails. Record real physical desktop and mobile measurements and resolve >10% confirmed regressions.
- No visual or rendererVersion changes. Do not start U13b until U13a is accepted.
- Scope limit: one foundation PR; no theme redesign, typography redesign, dependencies or UI features. If device access or CI is blocked, leave the PR as draft and report the remaining evidence rather than claim success.

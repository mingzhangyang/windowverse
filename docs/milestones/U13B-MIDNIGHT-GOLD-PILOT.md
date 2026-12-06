# U13b · Midnight Gold — isolated hybrid image-pipeline pilot

Status: **experimental / not accepted**. Base: #26, `00a3d0c`. The U13a document still requires actual device measurements, durable baseline thumbnails and human review. This PR starts a contained experiment at the user's request after merge; it does not claim U13a acceptance or change the deployed renderer. U13c is blocked until all gates are met.

## Art pack

**Scope reduced after first review (sky only).** The first candidate (`936cfa7`) also loaded transparent far/near skyline strips, wall and water tiles and an SVG crown. Review found the wall tile flattened the U12 facade colour variety into grey with visible vertical streaks, the crown read as a faint pasted outline, and the pack cost ~+29% cold first-frame time on both profiles. Those layers are removed; only the AI-generated sky plate remains. The removed assets are recoverable at `936cfa7`; the earlier procedural pack at [94a8e57](https://github.com/mingzhangyang/windowverse/commit/94a8e57bf886df832b4c0009ec517ccf9d892b04).

The asset is one opaque WebP (1024×512, 13,028 bytes, quality 82). Generation ID and SHA-256 are in `assets/manifest.json`; CI checks format, hash and full opacity. The sky-enabled lab page preloads it in parallel with the bundle. The procedural page has no image preload or asset load; each isolated run asserts actual sky request presence/absence, and cold runs also check Resource Timing entries.

| Layer | Implementation |
| --- | --- |
| Sky | AI plate drawn once into the existing cached static background, under the procedural moon, stars and clouds |
| Side faces | one-point perspective toward the horizon centre, following the camera (see below) |
| Distant skyline, facades, water, roofs | unchanged procedural renderer |

### Independent comparisons
Three modes share the same fixture, quality and camera: procedural (no sky plate, original extrusion), sky-only (AI sky, original extrusion), and hybrid (AI sky, perspective faces). The sky contrast compares procedural vs sky-only with perspective held off; the perspective contrast compares sky-only vs hybrid with the sky held on. Only the sky-only contrast shares the procedural per-frame structure path; the perspective contrast changes structure and reflection caching. Report both contrasts and the combined performance delta separately; do not attribute combined deltas to the sky. This sequential design estimates perspective conditional on the AI sky, not its interaction with a procedural sky.

### Perspective side faces (camera-linked)

Towers left of the vanishing point show a right side face and towers right of it a left one. Faces recede along the true ray to the vanishing point, carry converging floor courses and dim foreshortened windows, and are lit or shaded by the moon's side. All faces sit behind the shared front plane: they are painted before the unchanged cached fronts, so they only show in gaps and above lower neighbours. Facade rects, windows and glyph mapping never move. The old flat right-hand extrusion is disabled only in the perspective-enabled mode.

The vanishing point follows the camera: physically it stays at the screen centre, i.e. moves by −tx/s in display-layer coordinates. The shipped camera only pans about ±3% and zooms ≤7%, which would change a face by 1–2 px, so `SIDE_GAIN` exaggerates pan (×4) and dolly depth (×6); gain 1 is the literal projection.

Cost control: faces and the cached fronts are composited into one layer, so a frame still blits a single structure image and both reflection passes reuse it. That layer only spans the band the structure can paint, from the highest roof reach (`top − roofReach`: antennas, stepped roofs, crowns and roof haze) to the ground line under the horizon; a one-off debug run asserted that no structure pixel falls outside it in any fixture. A one-off render (export) therefore allocates and copies less, and each per-frame blit is smaller than the full-frame structure image it replaces. The vanishing point is quantised to 2 px and depth to 0.5% (≤0.3 px face jump). When it changes, only one integer-aligned strip per changed tower (old and new face) is cleared and repainted; a single device rect clips exactly, whereas a union-of-rects clip rounds differently from a full redraw and broke seek determinism. A debug run also asserted every incremental update equals a full rebuild. The experiment's seek, export and independent-render checks pass.

Rejected alternatives, measured with six alternating rounds: drawing faces directly every frame (+24% desktop frame p50); a separate full-frame side layer (three extra full-frame blits per frame); a full-frame composite (export render +12% desktop); per-tower side sprites (mobile frame p95 +37%).

The runner also measures a panning shot (`word-hold`, 60 frames across the whole camera move, about 4× the per-frame camera change of real 60 fps playback), records export render time separately from PNG encoding, and keeps `word-hold` camera endpoint frames as evidence. Local hosted-Chromium samples (6 alternating rounds): held frame p50 −20% desktop and −9% mobile (smaller blits); export render p50 +0% / +2%; pan p95 +2.5% / +1%. Re-confirm in CI.

Open visual risks to judge in blind review: amber-lit clouds sit behind sky-placed text (for example `firework-hold`'s CELEBRATION) and reduce contrast; the painterly clouds differ in style from the flat vector buildings; the procedural moon always draws in front of the clouds; the warm clear sky is also used for rain, snow and fog.

The experiment is compiled using a fail-closed esbuild transform of the real renderer (independent, guarded insertion points). Production source, ShowConfig, rendererVersion, service worker, share, player and theme covers remain unchanged. Sky-enabled tests decode the image before engine creation; the control does not request it; no async rendering, external URLs or silent asset fallback. The test-only bundle is never deployed. Existing seeded geometry, windows, glyph snapshots, camera and reflection remain authoritative. Sky is intentionally fixed, like the existing static background.

## Reproduce

```sh
npm ci
npm run build
npx playwright install chromium
node experiments/u13b/run.mjs
```

Public-repo CI runs this experiment in the E2E job and uploads two artifacts: blind-review (two neutral, independently randomized A/B sets, 14 pairs total, PNGs, review sheet, CSV template) and evidence (reveal key mapping each pair to its contrast and modes, visual files and metrics). Do not inspect the evidence until scoring. The script reuses the seven Midnight Gold U13a cases (four ratios, three seeds, dense CJK, English word/firework, mixed scroll, wallpaper, snow, rain, fog). Other 35 cases must remain pixel-identical in the experimental build. It checks geometry, mapping, lit window data, phase, camera, repeated seek, opaque coverage through five camera positions, PNG/JPEG sizes and offscreen stage parity at 1× plus independent parity at 2×. Chromium capture smoke tests moving frames, not the entire production recorder/poster UX. Review actual export files and motion visually before rollout.

The browser lab reports actual file bytes, transfer sizes, load/decode duration, five cold navigation-to-painted-frame samples per mode/profile with actual sky request records at 10 Mbps and 40 ms latency, 30 warmed render+readback samples and ten 1× PNG export samples at quality 0, p50/p95 and raw samples. This is an isolated lab, not production LCP or physical mobile hardware. The ordinary U13a reference suite continues to run unchanged, separately. No generated scores or timings are inserted into this doc.

## Pre-registered decision rule

At least three independent human raters, without knowing which side or factor is under test; score each of the 14 pairs (seven per neutral set) from 1–5 on composition, depth, material realism, emotional atmosphere and text legibility. After revealing the key, average the five dimensions per image and then average across raters and fixtures separately for each contrast. Each proposed factor must improve the overall mean by at least 0.5/5 and win at least five of its seven fixtures by mean score; no fixture may lose text legibility on average. Resolve ties against rollout. Archive anonymized CSV and decoded scores. Do not let performance substitute for art review or pool the two factors. If only the sky passes, evaluate sky-only for promotion; if the sky fails, do not promote perspective without a separate procedural-sky perspective test.

Technical gates: no mapping/seed/time/seek, unaffected-theme or export mismatch; inspect camera endpoints and motion clips for seams, wrong horizon, sky contrast behind text and text occlusion; verify PNG/JPEG, poster, production video and recipient when integrating; repeat on actual desktop and mid-range phone. Provisional budgets: pack <=300 KiB; no confirmed frame/PNG p95 increase >10%; cold first-frame median increase <=150 ms AND <=10% on comparable controlled runs. Check these budgets for each isolated contrast and for the combined candidate against procedural; hosted noise triggers review, not a fabricated pass. Check production initial load and the U13a fixed-reference cumulative performance on an integration branch before accepting. If any gate is pending or fails, do not promote to other themes. If the static image pack is not clearly superior, keep procedural rendering or revise the pack.

## AI artwork brief (implemented candidate; visual review pending)

- Sky: deep indigo midnight, restrained distant amber horizon glow, soft stratified wisps, no moon/stars/city/text, wide overscan, low contrast where letters appear. Never replace message windows with baked text.

## Post-merge checkpoint

See [U13b acceptance checkpoint](U13B-ACCEPTANCE-CHECKPOINT.md) for exact artifact IDs, offline scoring, actual hosted evidence and remaining acceptance gates. The merge does not authorize U13c.

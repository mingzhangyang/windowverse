# U13b · Midnight Gold — isolated hybrid image-pipeline pilot

Status: **experimental / not accepted**. Base: #26, `00a3d0c`. The U13a document still requires actual device measurements, durable baseline thumbnails and human review. This PR starts a contained experiment at the user's request after merge; it does not claim U13a acceptance or change the deployed renderer. U13c is blocked until all gates are met.

## Art pack

**Scope reduced after first review (sky only).** The first candidate (`936cfa7`) also loaded transparent far/near skyline strips, wall and water tiles and an SVG crown. Review found the wall tile flattened the U12 facade colour variety into grey with visible vertical streaks, the crown read as a faint pasted outline, and the pack cost ~+29% cold first-frame time on both profiles. Those layers are removed; only the AI-generated sky plate remains. The removed assets are recoverable at `936cfa7`; the earlier procedural pack at [94a8e57](https://github.com/mingzhangyang/windowverse/commit/94a8e57bf886df832b4c0009ec517ccf9d892b04).

The asset is one opaque WebP (1024×512, 13,028 bytes, quality 82). Generation ID and SHA-256 are in `assets/manifest.json`; CI checks format, hash and full opacity. The lab page preloads it in parallel with the bundle so it adds no extra round trip before the first frame.

| Layer | Implementation |
| --- | --- |
| Sky | AI plate drawn once into the existing cached static background, under the procedural moon, stars and clouds |
| Distant skyline, facades, water, roofs | unchanged procedural renderer |

Because the sky is only drawn into the static cache, the per-frame code path is identical to the control; frame p95 differences in this lab are measurement noise unless they reproduce.

Open visual risks to judge in blind review: amber-lit clouds sit behind sky-placed text (for example `firework-hold`'s CELEBRATION) and reduce contrast; the painterly clouds differ in style from the flat vector buildings; the procedural moon always draws in front of the clouds; the warm clear sky is also used for rain, snow and fog.

The experiment is compiled using a fail-closed esbuild transform of the real renderer (one insertion point). Production source, ShowConfig, rendererVersion, service worker, share, player and theme covers remain unchanged. Each test loads all images before engine creation; no async rendering, external URLs or silent asset fallback. The test-only bundle is never deployed. Existing seeded geometry, windows, glyph snapshots, camera and reflection remain authoritative. Sky is intentionally fixed, like the existing static background.

## Reproduce

```sh
npm ci
npm run build
npx playwright install chromium
node experiments/u13b/run.mjs
```

Public-repo CI runs this experiment in the E2E job and uploads two artifacts: blind-review (random independent A/B order, PNGs, review sheet, CSV template) and evidence (reveal key and metrics). Do not inspect the evidence until scoring. The script reuses the seven Midnight Gold U13a cases (four ratios, three seeds, dense CJK, English word/firework, mixed scroll, wallpaper, snow, rain, fog). Other 35 cases must remain pixel-identical in the experimental build. It checks geometry, mapping, lit window data, phase, camera, repeated seek, opaque coverage through five camera positions, PNG/JPEG sizes and offscreen stage parity at 1× plus independent parity at 2×. Chromium capture smoke tests moving frames, not the entire production recorder/poster UX. Review actual export files and motion visually before rollout.

The browser lab reports actual file bytes, transfer sizes, load/decode duration, five cold navigation-to-painted-frame samples per mode/profile at 10 Mbps and 40 ms latency, 30 warmed render+readback samples and ten 1× PNG export samples at quality 0, p50/p95 and raw samples. This is an isolated lab, not production LCP or physical mobile hardware. The ordinary U13a reference suite continues to run unchanged, separately. No generated scores or timings are inserted into this doc.

## Pre-registered decision rule

At least three independent human raters, without knowing which side is hybrid; score each of seven pairs from 1–5 on composition, depth, material realism, emotional atmosphere and text legibility. Average the five dimensions per image and then average across raters and fixtures. Hybrid must improve the overall mean by at least 0.5/5 and win at least five of seven fixtures by mean score; no fixture may lose text legibility on average. Resolve ties against rollout. Archive anonymized CSV and decoded scores. Do not let performance substitute for art review.

Technical gates: no mapping/seed/time/seek, unaffected-theme or export mismatch; inspect camera endpoints and motion clips for seams, wrong horizon, sky contrast behind text and text occlusion; verify PNG/JPEG, poster, production video and recipient when integrating; repeat on actual desktop and mid-range phone. Provisional budgets: pack <=300 KiB; no confirmed frame/PNG p95 increase >10%; cold first-frame median increase <=150 ms AND <=10% on comparable controlled runs. Hosted noise triggers review, not a fabricated pass. Check production initial load and the U13a fixed-reference cumulative performance on an integration branch before accepting. If any gate is pending or fails, do not promote to other themes. If the static image pack is not clearly superior, keep procedural rendering or revise the pack.

## AI artwork brief (implemented candidate; visual review pending)

- Sky: deep indigo midnight, restrained distant amber horizon glow, soft stratified wisps, no moon/stars/city/text, wide overscan, low contrast where letters appear. Never replace message windows with baked text.

# U13b · Midnight Gold — isolated hybrid image-pipeline pilot

Status: **experimental / not accepted**. Base: #26, `00a3d0c`. The U13a document still requires actual device measurements, durable baseline thumbnails and human review. This PR starts a contained experiment at the user's request after merge; it does not claim U13a acceptance or change the deployed renderer. U13c is blocked until all gates are met.

## Art pack

The candidate uses five independent **AI-generated** art plates (sky, transparent far and near skyline, wall and water) plus the unchanged hand-authored SVG-path Art Deco crown. The initial procedural PNG pack remains recoverable at commit [94a8e57](https://github.com/mingzhangyang/windowverse/commit/94a8e57bf886df832b4c0009ec517ccf9d892b04); it is no longer loaded by the experiment. Pure procedural rendering remains the same A/B control. All assets total **98,440 bytes (96.1 KiB)**, down from 247,234 bytes (60.2% smaller), under the original 300 KiB experimental limit. WebP quality 82, lossless alpha for skyline strips; SVG for the crown. Source generation IDs, source and optimized SHA-256, byte counts, dimensions and seam measurements are in `assets/manifest.json`. Original full-resolution PNG generation sources are not shipped in the experiment. Postprocessing: resize, darken/desaturate skyline, crop empty top/clean stray alpha while retaining a fully grounded bottom edge, restrain the sky's amber horizon, crossfade tile borders before encoding. Wall and water decoded edge mean absolute differences are below 2 RGB levels; inspect repeated tiles visually before signoff. No baked water reflections, letters or live foreground windows. CI now checks asset format/hash and decoded skyline transparency/bottom coverage.

| Layer | Implementation |
| --- | --- |
| Sky | cached image, with original procedural moon, stars, clouds |
| Distant silhouettes | separate transparent strips, bounded horizontal parallax, anchored at waterline; mirrored before existing building reflection |
| Crown | one eligible non-display flat/crown tower, SVG path image baked into existing cached structure, reflected with that structure |
| Wall | low-alpha repeat on facade before windows, never replaces a window or glyph |
| Water | low-alpha repeat cached under live reflections |

The experiment is compiled using a fail-closed esbuild transform of the real renderer/architecture painter. Production source, ShowConfig, rendererVersion, service worker, share, player and theme covers remain unchanged. Each test loads all images before engine creation; no async rendering, external URLs or silent asset fallback. The test-only bundle is never deployed. Existing seeded geometry, windows, glyph snapshots, camera and reflection remain authoritative. Sky is intentionally fixed, like the existing static background; silhouettes move separately. The distant strips vary crop by seed; the mid-ground remains seeded.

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

Technical gates: no mapping/seed/time/seek, unaffected-theme or export mismatch; inspect camera endpoints and motion clips for seams, wrong horizon, crown overlap, reflection misalignment and text occlusion; verify PNG/JPEG, poster, production video and recipient when integrating; repeat on actual desktop and mid-range phone. Provisional budgets: pack <=300 KiB; no confirmed frame/PNG p95 increase >10%; cold first-frame median increase <=150 ms AND <=10% on comparable controlled runs. Hosted noise triggers review, not a fabricated pass. Check production initial load and the U13a fixed-reference cumulative performance on an integration branch before accepting. If any gate is pending or fails, do not promote to other themes. If the static image pack is not clearly superior, keep procedural rendering or revise the pack.

## AI artwork brief (implemented candidate; visual review pending)

- Sky: deep indigo midnight, restrained distant amber horizon glow, soft stratified wisps, no moon/stars/city/text, wide overscan, low contrast where letters appear.
- Far/near strips: independent transparent waterfront Art Deco skyline silhouettes, near strip darker with restrained warm pinlights, horizon flush at bottom, no reflections/text; no repeating obvious landmarks.
- Wall: dark stone and subdued Art Deco metal inlay, no windows, low contrast.
- Water: seamless dark navy horizontal micro-ripples, no baked reflection or light pillars.
- Keep the vector crown as a separate path and preserve the asset roles; record generation provenance and optimize file size, never replace the message windows with baked text.

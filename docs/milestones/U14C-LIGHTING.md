# U14c · Directional architectural light

**Draft candidate; not a final aesthetic or performance acceptance.** Base main b152729 after [#37](https://github.com/mingzhangyang/windowverse/pull/37) merged; final PR and main CI passed. Renderer 0.4.9 -> 0.4.10, append wire version ID 12. [U14 plan](U14-CINEMATOGRAPHY.md) · [U14b final artifact](https://github.com/mingzhangyang/windowverse/actions/runs/47755739124/artifacts/16031479852). No stacked PR.

## Art and technical design

The original facade gradients and fixed left-to-right sheen flatten many towers; all roof rims share nearly the same strength. Use one broad, theme-specific key, sky fill and low ground bounce. Celestial themes take the real moon X; overcast themes take an off-axis city key. Evaluate source direction and reach in normalized screen space once per building during existing structure cache construction. This is deliberately an art-directed 2D approximation, not ray-traced light transport or new 3D geometry.

| Theme | Key / fill / material relationship |
| --- | --- |
| Midnight Gold | Cool high key, warm bronze ground bounce, restrained Deco rims |
| Neon Future | Cool cyan off-axis key and violet/magenta bounce; no additional neon glow |
| Moonlit City | Silver-blue lunar key with stronger glass response, dark opposite planes |
| Winter Letter | Diffuse cool key, softer contrast and local warm ground bounce |
| Harbor Lights | Desaturated blue-green maritime key and muted amber bounce |
| Minimal Noir | Neutral low exposure, one quiet geometric secondary plane |

- `lighting.ts` supplies independent theme profiles and bounded material coefficients. Existing body/side/roof gradients and fills are recolored, not an extra full-frame effect; replace the old fixed sheen with a source-facing plane. Reduce generic roof and side rim emphasis; retain U13 roof dialects, ornament geometry, aviation beacons, grain and window glass. Display facades receive reduced direct exposure to protect letter contrast. Noir uses only neutral gray fills and original margin geometry; no texture or new volume. 
- Existing clipped one-sprite-per-lit-tower spill retains the actual user text color, with a theme-dependent reduction in exposure (0.65–0.88) and smaller footprint (1.65 vs 1.9). No change to window or firework brightness, emissive color, glyph grid, lit state, text mapping, phase, camera, weather, sky, water algorithm or geometry. Cached architecture is mirrored by the existing reflection pass; the reflected static color changes with its source, not an independent water filter. Dynamic wall spill remains facade-only as before; full reflection transport and water realism belong to U14d.
- No new runtime dependency, asset, full-frame canvas, gradient count per tower, particle or additional per-window/per-frame draw. Use existing cache invalidation. Add explicit 42-fixture transition: all frames and structure caches change, sky/static cache exact, structure support unchanged beyond subpixel quantization, reflected region changes, full lit map and firework data, city, mapping, projection, phase/time and cache identity unchanged. Keep previous transitions and fixed reference unmodified. New native unit tests exercise direction, material response, bounds, real gradients and neutral Noir coverage. Human assessment of text contrast remains a separate gate.

## Actual local Chromium evidence

The structural-support results below used the original, weaker exact-zero transition predicate. The corrected symmetric alpha > 4 mask gate requires a new 42-fixture run; the historical results are not evidence that it passes.

Downloaded #37 final golden artifact 16031479852, browser source f676531 with tree 40a2a958 equal to merged main. Used actual CI browser engine bundle with transpiled exact `lighting.ts` blob d159557494f6e9aa0357dbd3a7942051eda9daa7, guarded equivalent integration substitutions and original frozen fixture snapshots. Browser disallows HTTP navigation and container GitHub/npm DNS, so ran modules via local blob URLs and the artifact's font bytes via data URLs. This is actual Canvas 2D output, not a fresh Vite build or final app-route test.

- 42 paired frames across all themes, ratios and seeds. All changed (70,032–326,312 pixels); all structure caches changed (70,981–215,347 pixels), no new or removed structural support beyond alpha quantization; static sky/water base cache exact in every pair. All 42 have changed reflected-region pixels (466–120,044 below waterline +2 rows). All city/projection/mapping/full lit map/firework content/count/time/duration/phase, repeat seek and cache identity/counter checks passed. Color and grayscale contact sheets produced from real frames. Selected visual inspection: quieter rims, broader directed surfaces, restrained warm/cool changes; visible but intentionally modest. Wallpaper still contains aligned display towers and water is still the previous reflection model. No independent art or physical-device acceptance claimed.
- All six 1x offscreen exports matched stage pixels at fixed camera, 270x480; 2x export was 540x960 and actual JPEG encoding succeeded. Full video recorder, continuous animation, all quality/camera sweeps and human legibility still pending. No fresh full native source CI available locally.
- Sequential warmed fixture first-frame median 56.5 -> 54.6 ms, not controlled cold page latency.
- Exploratory local browser benchmark used the artifact's unchanged adjacent measurement helper: same instance, alternating per-theme order, 30 frames and 10 PNG exports per row; six mobile rows and four desktop rows completed (desktop tool time limit interrupted remaining two). These are hosted viewport samples, not physical devices. Median per-row p95 changes mobile frame +2.35%, export -22.16%; desktop partial frame -6.28%, export -13.09%. Alerts: mobile winter firework frame +62.07%, mobile noir firework frame +17.91% and export +46.72%; desktop midnight scroll frame +20.34%. Large inter-case variations require controlled repeat; do not waive them. Local fixed-reference comparison not completed. No performance sign-off.

## Acceptance and next step

Normal public PR CI must run typecheck, full unit/build/gzip budget, E2E, 42 native golden pairs (retain color, gray and diff sheets), 12 adjacent and 12 fixed U13a performance rows, and isolated U13b blind experiment. Previous #37 final CI native adjacent and cumulative rows passed, but prior browser alerts and independent blind/phone/real cold measurements remain review debt. No production AI sky/dynamic perspective promotion. This PR is a draft because partial local performance has alerts; complete and adjudicate native and controlled repeat measurements without reducing quality or moving reference. Review real images for material contrast/legibility and complete device/export/animation gates before acceptance. No merge/deploy by implementation agent. U14d follows only once this PR is resolved.

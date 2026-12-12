# U14 · Cinematography — 电影级场景与光影

**Status: staged candidate, not artistic acceptance.** Start from main [c8217c6](https://github.com/mingzhangyang/windowverse/commit/c8217c6c3463b149cffb0b0169eff999f55abea9), renderer 0.4.6, after #34. All six independent U13 building candidates merged; #34 final [PR CI](https://github.com/mingzhangyang/windowverse/actions/runs/47726797495) and [main CI](https://github.com/mingzhangyang/windowverse/actions/runs/47728325378) passed. No open PR at kickoff. [Roadmap](U13-U19-ART-OF-LIGHT.md) · [U14 concept board](../../assets/art-of-light/u14-cinematic-depth.svg) (concept, not evidence).

## Art direction and boundaries

Treat the work as a photograph of an imagined city, not an effect stack. Readability, architecture, material and silence first. The horizon is a shared projection boundary; display facade/window grid and glyph mapping are authoritative. Decorative depth must not change city seed or window coordinates. Far light falls toward the air color; midground fades with depth; near objects stay low and beside the message. Avoid identical height bands, uniform outline lighting, excessive particles and full-screen overlays. A clear wall of display buildings at narrow ratios is still a U13 limitation; do not solve it by shrinking glyphs blindly.

| Theme | Direction |
| --- | --- |
| Midnight Gold | Classical blue/gold, architectural ceremony and restrained bronze |
| Neon Future | Asymmetric cool/warm reflections, wet futuristic space without saturation overload |
| Moonlit City | Silver-blue, long quiet silhouettes, sparse mist and negative space |
| Winter Letter | Cool snow air and warm homes, soft localized illumination |
| Harbor Lights | Deep teal, long water expanse, lighthouse and shoreline |
| Minimal Noir | Neutral geometric planes, almost no distant lights, clean negative space |

## Serial implementation

Each PR starts on current main; do not stack, auto-merge or deploy. Visible changes append rendererVersion and share-wire enum (no historical render branch). No U15/U16 scope, new runtime library, arbitrary full-frame layer, network texture, or quality/test-budget reduction.

| Step | Work | Exit of individual PR |
| --- | --- | --- |
| A1 (first PR) | Static two-tier decorative skyline composition and aerial perspective module; theme focal valleys, proportional mist, cache-only gradients; exact city and window geometry unchanged | 42 fixture scope, native canvas tests, review real color/gray comparison, fixed benchmark preserved; document limitations |
| A2 | [Candidate: shared aspect-aware lens and narrow near shore](U14A2-COMPOSITION.md) (0.4.8); center and proportionally widen the shot at 9:16, 4:5, 1:1; 16:9 exact control; reserve visible sky and water without changing the display grid | Same glyph/grid/timeline/firework semantics; full camera sweep/quality/foreground tests, text bounds, export/recipient and animation review |
| B | [Procedural atmosphere candidate (0.4.9)](U14B-ATMOSPHERE.md): six independent cloud/sky profiles, spherical moon and attenuated stars, cached behind architecture. Refresh isolated Midnight Gold sky-only contrast against the existing AI WebP | Factor-separated blinded A/B and cold load/cache/decode/PNG/JPEG/video, no promotion on concept or single image |
| C | [Directional lighting candidate (0.4.10)](U14C-LIGHTING.md): theme key/ambient/bounce field, material-specific response, source-facing sheen, shaded side/roof, neutral Noir planes, restrained spill; existing structure cache reused for reflection | No text color changes, preserve full words/glyphs and contrast; reflection parity and cache tests |
| D | [Water candidate (0.4.11)](U14D-WATER.md): continuous depth-scaled wave table, bounded nonuniform reflection strips, perspective-compressed panes, irregular light fragments and nonlinear veil; shared camera/time/occlusion | Actual sequential motion and export parity; no mirror cutoff/repeating stripes; bounded strip cost; preserve text/sparks counts |
| E | [Weather and camera candidate (0.4.12)](U14E-MOTION.md): three bounded optical depths, text-protected mist and precipitation, shared rain/water response, quintic camera and show-wide framing envelope, fixed/reduced-motion and seek | Actual playback including start/stop/loop and camera extremes; no shake or text occlusion; physical mobile pending if unavailable |
| F | [Theme palette grade and cumulative review candidate (0.4.13)](U14F-FINAL-GRADE.md): source-level sky, facade, air, water and decorative lighting grades; preserve all emissive data; native U14-entry-to-candidate evidence | Full six-theme color/gray, four aspect and three seed review, no text wall issue, all exports and devices, independent acceptance |

Steps A2–F may be combined only when related changes can be individually attributed and tested. Otherwise separate independent PRs. Each candidate has a single reviewable scope; if visual review or confirmed performance regresses, revise or narrow rather than march through milestones.

## Evidence and fixed gates

- Preserve all 42 U13a shots and masks. Compare baseline/candidate on the same seed, aspect, text, exact baseline-resolved phase/time, quality and Canvas backend. Preserve city and mapping hashes for A1; later composition changes must declare exact permitted geometry. Verify strict same-version raw pixels, seek, actual text light entries/brightness/color, firework data, phase and duration. Never lower existing assertions. Extend for all ratio/seed/quality, camera/foreground and no-text shots.
- Generate actual color and grayscale paired contact sheets, full PNGs and diff masks from the real engine; retain hashes and CI artifact IDs. Review composition, depth, material, light, emotion, theme identity and text legibility separately. Full motion should include entry/hold/scroll/exit/firework/ambient, representative sequences at 30 fps or original animation, plus fixed/reduced-motion. Archive selected real thumbnails and report in repository or traceable CI artifacts. Do not substitute concept art.
- Verify editor/recipient, screenshot/PNG/JPEG, poster and video paths, current binary sharing roundtrip and frozen legacy wire fixture. Run full typecheck, tests, build and E2E. JS/CSS/HTML total <=150 KiB gzip.
- Retain pinned U13a reference 27697659efb6ff801cabe95aad83499fc41bdbf6 and frozen measurement protocol; p50/p95 frames and export p95 at desktop and mobile dimensions; compare reference and candidate on same hardware/backend/conditions. Cold first frame and bundle/asset transfer separately. >10% confirmed p95 regression blocks acceptance absent explicit review approval; controlled rerun for noisy measurements. Hosted viewport is not a phone.
- [U13b checkpoint](U13B-ACCEPTANCE-CHECKPOINT.md): independent human blind packet and controlled performance/real-device gates remain open. No AI sky or dynamic perspective promotion. For B, any new asset must be licensed/provenanced, bounded, compressed, locally loaded and independently validated before inclusion.
- User's final U14 acceptance requires actual visual and engineering evidence for all six steps, three independent blind reviewers where comparing asset approaches, and real desktop and mid-range mobile test. Missing device, full browser or human evidence remains pending rather than assumed.

## Existing debt at entry

PR #34 golden artifact [16019694293](https://github.com/mingzhangyang/windowverse/actions/runs/47726797495/artifacts/16019694293), tested merge df86c9c (tree e6eed3a, identical to main): 42 rows, 0 failures, 7 Midnight Gold changes. 12 adjacent native viewport measurements all frame and export p95 <= +10%; cumulative reviewRequired=true: moonlit-city mixed-scroll mobile-portrait frame p95 +12.2858%, export +0.6881%. Other alerts from the U13b checkpoint remain recorded until controlled reruns are adjudicated; absence from a later noisy run is not closure. Original 42 thumbnail archive and physical-device reports still pending. The candidate portrait wallpaper remains dominated by display facades; A1 is deliberately insufficient to resolve that. U13 art acceptance and U14 implementation can be distinguished, not declared complete together.

## U14a-1 handoff

[#35](https://github.com/mingzhangyang/windowverse/pull/35) merged as bf2e148; final [PR CI](https://github.com/mingzhangyang/windowverse/actions/runs/47736867488) and [main CI](https://github.com/mingzhangyang/windowverse/actions/runs/47737910353) passed. [Golden/performance artifact 16024251752](https://github.com/mingzhangyang/windowverse/actions/runs/47736867488/artifacts/16024251752): 42 golden rows, zero failures, fixed cumulative reviewRequired=false in this hosted run. Adjacent alerts: harbor-lights mixed-scroll desktop frame p95 +10.55%, moonlit-city mixed-scroll mobile PNG export p95 +15.74%. Prior warnings are not formally closed by one noisy run. U14a-2 retains the same frozen reference; physical-device and blind-review gates remain open. Explicit camera motion is still possible with the engine's lowMotion switch; record this pre-existing behavior for U14e rather than changing motion semantics in the composition PR.

## U14a-2 handoff

[#36](https://github.com/mingzhangyang/windowverse/pull/36) merged as 774ddde; final [PR CI](https://github.com/mingzhangyang/windowverse/actions/runs/47750384828) and [main CI](https://github.com/mingzhangyang/windowverse/actions/runs/47753648760) passed. [Final artifact 16029178619](https://github.com/mingzhangyang/windowverse/actions/runs/47750384828/artifacts/16029178619) tested b3923cf (tree equal to main): 42 rows zero failures, 30 changed/12 exact, portrait lens .84 (M4 gate unchanged). Fixed U13a cumulative mobile frame p95 alerts: midnight-gold mixed-scroll +23.61%, winter-letter firework-hold +34.16%. Adjacent frame p95 alerts: desktop midnight-gold +18.82%, minimal-noir +22.24%; mobile midnight-gold +21.07%, minimal-noir +12.26%. Retain earlier review debt. No AI sky or dynamic perspective promoted.

## U14b handoff

[#37](https://github.com/mingzhangyang/windowverse/pull/37) merged as b152729; final [PR CI](https://github.com/mingzhangyang/windowverse/actions/runs/47755739124) and [main CI](https://github.com/mingzhangyang/windowverse/actions/runs/47831662167) passed. [Final golden/performance artifact 16031479852](https://github.com/mingzhangyang/windowverse/actions/runs/47755739124/artifacts/16031479852) tested f676531 whose tree equals merged main: all 42 rows passed, 0 changed pixels below the horizon tolerance, adjacent and fixed U13a 12 rows each with no >10% regression in that native run (cumulative reviewRequired=false). Prior browser outliers, independent blind scoring, physical devices and cold load remain review debt, not waived by a green run. U14c does not promote AI skies or perspective or modify the frozen benchmark.

## U14c handoff

[#38](https://github.com/mingzhangyang/windowverse/pull/38) merged as 24a6eac. Final [PR CI](https://github.com/mingzhangyang/windowverse/actions/runs/47839384004) passed; [main CI](https://github.com/mingzhangyang/windowverse/actions/runs/47850236770) started. [Final golden/performance artifact 16068153831](https://github.com/mingzhangyang/windowverse/actions/runs/47839384004/artifacts/16068153831) tested merge 13f8fdb whose tree f29f6756 equals main: 42 golden rows, zero failures, 12 fixed-reference rows with no >10% alert (reviewRequired=false), one adjacent winter-letter mobile firework frame p95 +32.65% (export +4.27%). Retain previous browser and device review debt; a single clean fixed-reference hosted run does not close adjacent outliers or human art/device review. U14d retains the frozen reference and does not alter independent U13b assets/acceptance.

## U14d handoff

[#39](https://github.com/mingzhangyang/windowverse/pull/39) merged as adbc10f. Final [PR CI](https://github.com/mingzhangyang/windowverse/actions/runs/47861891357) and [main CI](https://github.com/mingzhangyang/windowverse/actions/runs/47869653470) passed. [Final golden/performance artifact 16080045433](https://github.com/mingzhangyang/windowverse/actions/runs/47861891357/artifacts/16080045433) tested b461c33 whose tree d2df6c27 equals main. All 42 golden rows passed; 12 fixed U13a rows no >10% regression (reviewRequired=false). Adjacent frame p95 alerts: desktop gold scroll +12.50%; mobile gold scroll +14.45%, neon firework +17.43%, moonlit scroll +13.62%, winter firework +27.38%, noir firework +15.95%. No adjacent export alerts. Controlled repeat and device/art review remain required; fixed reference and quality unchanged.

## U14e handoff

[#40](https://github.com/mingzhangyang/windowverse/pull/40) merged as d5f99ff. Final [PR CI](https://github.com/mingzhangyang/windowverse/actions/runs/47890924161) and [main CI](https://github.com/mingzhangyang/windowverse/actions/runs/47894462892) passed. [Final golden/performance artifact 16093250201](https://github.com/mingzhangyang/windowverse/actions/runs/47890924161/artifacts/16093250201) tested d82dff8 whose tree 7cb6882d equals main: 42 rows, zero failures, 32 changed/10 exact. Fixed reference 12 rows no >10% alert (reviewRequired=false). Adjacent mobile: moonlit scroll PNG export +12.05%, winter firework frame +10.86%, noir firework PNG export +150.71%. Controlled repeats must adjudicate these, especially noir export; do not hide them behind median or one clean cumulative run. U14f keeps frozen reference and gates.

## U14f handoff (candidate)

[U14f final grade and cumulative review](U14F-FINAL-GRADE.md) implements bounded color changes only, not a full-scene filter. It adds cumulative native visual evidence against pinned U14 entry c8217c6, separate from pinned U13a performance reference. Engineering candidate may be reviewed and merged only after normal checks and resolution of confirmed regressions; U14 artistic acceptance, including device, independent review, cold start and video recorder, remains open. Do not start a dependent feature PR or treat this candidate as final acceptance solely because its code is complete.

## U14 acceptance pass

[U14 acceptance report](U14-ACCEPTANCE.md) (Chinese): controlled-repeat (`scripts/u14-perf-repeat.mjs`) and deterministic Canvas2D work (`scripts/u14-canvas-ops.mjs`) adjudication of the historical performance alerts, A/A noise floor, and the one real cumulative cost (desktop Midnight Gold mixed-scroll frame p50 +10–19% vs the frozen U13a reference) left for explicit review. The text-separation regression it found was resolved in merged #41 with darker Moonlit/Winter/Harbor materials; a unit ceiling on facade luma is kept.

## U14g compact composition

[U14g](U14G-COMPACT-COMPOSITION.md) (0.4.14) resolves the aligned portrait display wall: compact stages keep only the centred display towers the text needs and give several towers a bounded height rhythm; landscape is unchanged and 24 of 42 golden shots are exact controls.

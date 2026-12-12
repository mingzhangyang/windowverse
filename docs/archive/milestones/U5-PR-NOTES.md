# U5 · Final refinement (SkyLetter)

Base: `8cb39db140e86fb5152b53c57d1e0082119481d6` (U1–U4 merged; U4 #15 head and main CI green; no
unresolved U4 review threads or competing open PR). Baseline main CI:
226 Vitest tests passed; the existing SW suite, build, Playwright and
150 KiB gzip gate passed; combined gzip size **79,332 bytes**.

## Audit and changes

| Observation | U5 response |
| --- | --- |
| Legacy fixed mobile sheet, peek, transport and card rules coexist with newer UI. | Remove obsolete definitions; one chrome palette and shared control/card/spacing/transition tokens. Artwork palettes unchanged. |
| Platform-dependent icon glyphs and clipped focus rings. | Consistent stroke masks; accessible labels retained; inset focus treatment on clipped cards and Dock; clearer input boundaries. |
| Dense aspect labels and export rows compete for space. | Visible ratio with localized descriptive accessible name; stack export rows on narrow screens without changing the module-aligned QR or fallback. |
| Short wide phones and a keyboard-sized viewport squeeze the canvas or fields. | Side panel on short wide screens; visual viewport only for a focused editable field; scrolling in a contracted editor. |
| Loading shimmer can continue when hidden or reduced motion is requested. | Finite loading shimmer, stop hidden; reduced-motion CSS reset; short entry and feedback transitions. Close/collapse stay synchronous to protect focus and lifetimes. |
| Technical and repetitive wording. | Simplify bilingual writing, random city, link types, recording availability and draft instructions. |
| Recipient title truncation and link recovery. | Wrap title and focus recovery action; exact recipient payload preserved. |
| Temporary canvas stores and repeated label writes. | Release QR and poster backing stores; skip redundant playback label writes. No new render loop, dependency, external asset, codec, state or engine change. |

## Verification and final visual gate

Normal public-repository CI: typecheck, unit/SW suite, production build,
existing 150 KiB gzip budget and production Playwright/PWA regression, plus
U5 coverage of both locales at 320/375/390/430, tablet, desktop, 667/844 landscape,
four aspects, immersive, keyboard-like short viewport, modal focus and reduced
motion. Existing U1–U4 tests stay enabled; CI reports aggregate and per-file gzip
size without raising the budget.

Artifact **u5-final-visual-review** includes real application screenshots of
desktop three panes; mobile default and three panes; both locales; six actual
city canvas frames; desktop and mobile send; portrait and landscape recipient;
short editor viewport; and U4's actual 1080×1350 and 1080×1080 poster downloads
and dense QR screenshots, all from the same CI run.

**Acceptance pending until CI and visual review are complete:** inspect every
image (not just existence) for city prominence, legibility, overflow, spacing,
clipping, focus and poster quality. Correct defects before merge.
Physical iOS/Android keyboard and landscape, native share/record/fullscreen,
QR camera scanning, VoiceOver/TalkBack and low-memory devices still require
physical-device checks. Resizing the browser is not a physical keyboard test.

Local checkout was blocked by GitHub DNS. Source invariants were checked:
all original 128 HTML IDs retained and unique; Chinese static text/labels have
English mappings. No local build, application runtime measurements, or visual
inspection claimed. Keep U5 unchecked in ROADMAP until CI and visual acceptance.

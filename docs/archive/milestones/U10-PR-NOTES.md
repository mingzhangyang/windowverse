# U10 · Polish (SkyLetter)

Base: `d40d9e8` (main with U9 merged). Plan:
[U6-U10-PLAN.md](U6-U10-PLAN.md).

| Plan item | Change |
| --- | --- |
| Serif subset for the letter title, loaded on demand, same on every platform | Noto Serif SC 500 (`@fontsource/noto-serif-sc`, OFL) ships as `"SkyLetter Serif"` in 100 unicode-range slices under `fonts/noto-serif-sc-500-<version>/`, the same pipeline as the stage font (`scripts/gen-bundled-font.mjs` now writes both tables; `vite.config.ts` copies and version-checks both). `src/app/letterFont.ts` registers the faces; the browser fetches only the slices holding characters the title uses (2–3 slices for 我想你了, the one Latin slice for "Miss you"). Used by the recipient title, the send-sheet title and the poster headline (which awaits its slices). Registered ranges exclude non-ASCII emoji-capable bases and sequence marks so emoji can use platform fallback; ordinary ASCII and non-emoji symbols retain serif coverage. |
| Desktop stage: backgrounds aligned, one radius and shadow, no seam | `--stage-radius` (10 px) + `--stage-frame` (hairline ring and soft shadow) on the editor stage and the framed recipient stage; the stage backdrop carries the theme's horizon haze at 7%, the canvas pre-paints with the theme's sky. The recipient slot keeps padding so the shadow is never clipped (layout subtracts it). No frame where the stage meets the screen edge (phone dock layout, fullscreen, U9 bleed). |
| Chrome accent follows the theme | `src/app/chromeTheme.ts`: one hand-picked accent / on-accent / hover per theme (gold, neon cyan, moon blue, winter cool white, harbor amber, noir silver) set as CSS variables by the editor (on every theme change) and the recipient page (letter's theme). All hard-coded accent colours in the CSS now use the variables. |
| Optional ambient sound and a soft note per lit unit; muted by default, started by a user gesture | `src/app/sound.ts`: Web Audio, synthesized (no files). Sound buttons in the editor transport (shortcut **M**) and the recipient bar; off on every load, the `AudioContext` is created in the click. A theme-keyed bed plays while the show plays and fades when paused/hidden; each newly lit unit rings a pentatonic note in the theme's key (fireworks an octave lower). It reads the stage clock, so seek/speed/loop/replay need no wiring; enabling mid-unit or paused scrubbing never rings. Not in the config, links, posters, exports or recordings. |

## Decisions

- **Subset by slices, not by a server.** The site is static (Cloudflare Pages) with a same-origin CSP, so a per-title subset is not generated; unicode-range slices give the same effect — a title downloads only the slices its characters live in — and reuse the tested stage-font path (runtime-cached by the service worker, immutable headers).
- **Overlapping slices.** Noto's slices overlap (basic Latin sits in two). Coverage now merges ranges before the binary search (also for the stage font's `bundledCovers`, which could otherwise miss a code point), and `letterFontFiles` resolves an overlap to the face registered last, as browsers do; the e2e test compares that prediction with the real requests.
- **Accents are chosen, not derived from the text colour.** A custom text colour could be unreadable as chrome; the six accents are each ≥ 7:1 on every chrome surface with ≥ 7:1 button text (unit-tested).
- **Room for Sound.** The recipient's fullscreen control became an icon button like its neighbours, keeping 「回一封信 ✦」 / "Write one back ✦" on one line at 390 px. At an editor stage inline width of 420 px or less the clock gives its place to the Sound button (seek bar still shows the position), including narrow landscape layouts.

## Verification

Typecheck, production build (JS 93.3 KiB gzip), unit tests (`tests/unit/u10-polish.test.ts`: font table vs package, coverage with overlapping slices, emoji excluded, per-title slice prediction, CSS/canvas stack parity; accent table, contrast, defaults, no stray hard-coded accent; shared frame rules; pentatonic notes, cue rules, one cue per unit per loop pass on a real schedule), full Playwright suite including the new `tests/e2e/u10-polish.spec.ts` (title in the serif with exactly the predicted slices; accent follows the theme in the editor and for the recipient; same unclipped frame in editor and recipient; no AudioContext before the click, notes follow lit units, M toggles; phone recipient bar ≥44 px targets and the reply on one line).

Screenshots inspected (1440×900 and iPhone 13, zh-CN and en-US): editor in midnight-gold, neon-future, winter-letter, minimal-noir; send sheet (desktop harbor, phone moonlit); recipient mid-show and after the reveal; phone transport and recipient bar with sound on. No console errors.

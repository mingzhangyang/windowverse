# U6–U10 · Plan: the recipient moment and English words

Base: `3e0370b` (U1–U5 merged). This plan comes from a hands-on review of
the running app (desktop 1440×900, iPhone 13 emulation) after U5. Each
milestone is one branch, one PR, one session; a new session starts by
reading this file. Do not parallelise U7 and U8 (both change
`src/engine/renderer/renderer.ts`); U10 may run beside U9.

| Milestone | Scope | Size |
| --- | --- | --- |
| **U6** | Quick fixes: no spoiler on the play page, remove debug text, safe Reset, mobile send sheet, slim mobile transport | S |
| **U7** | English words: ≤8 letters lit as a whole word across buildings, longer words bloom as fireworks | L |
| **U8** | Letter prominence: city dims while text is lit, stronger glow, reflection shimmer | M |
| **U9** | Recipient full-bleed on phones, ending scene | M |
| **U10** | Polish: serif subset, stage frame, theme-adaptive chrome accent, optional sound | M |

## Review findings this plan answers

- Lit glyph windows are barely brighter than ambient windows; when a
  glyph fades during the loop, the facade shows almost nothing (U8).
- Portrait phone recipient: the 16:9 stage occupies about 40% of the
  screen; the rest is empty (U9).
- The recipient header prints the whole message before the city reveals
  it (U6).
- Debug text in the product UI: transport `unitLine`
  ("Lighting: s · hold"), always-on "10 chars · 10/500", a large shortcut
  paragraph at the top of the Write pane (U6).
- `btnReset` sits beside Send in the header and deletes the draft with no
  confirmation or undo (`src/main.ts`, `btnReset` click handler) (U6).
- Mobile send sheet: a full-width QR on the phone that would scan it; the
  native share action is not primary; the raw encoded URL is prominent;
  "Copy link" is a small left-aligned button under a full-width field (U6).
- Mobile transport card is ~200 CSS px tall with five controls and a
  debug line; the focus-mode icon is ambiguous (U6).
- The serif title falls back per platform (`Georgia, "Songti SC", serif`):
  Times on Linux/Android, SimSun on Windows (U10).
- Desktop stage: a visible seam between canvas colour and page background
  (U10).

## U6 · Quick fixes

1. **No spoiler.** During the show the play header shows only the kicker
   ("A letter from the city" / 「来自城市的一封信」). When the first full
   pass ends, the message fades in under it in the serif style together
   with the creation CTA, relabelled "Write one back" / 「回一封信」. With
   loop on, later passes keep the revealed state. Reduced motion: no fade.
   Screen readers get the message through the existing accessible name,
   so nothing is hidden from them.
2. **Debug text.** `unitLine` is no longer visible; its content goes to a
   visually hidden live region. The character count shows only from 450
   code units. The shortcut paragraph moves behind a small "?" button
   (popover / `<details>`), keyboard reachable.
3. **Safe Reset.** Reset leaves the header (moved into the Scene pane's
   "More settings" or a header overflow). After reset an "Restored
   defaults · Undo" toast keeps the previous state and draft for 5 s;
   Undo restores both state and URL.
4. **Mobile send sheet.** On coarse pointers the QR block is collapsed
   behind a "Show QR code" button; when `navigator.share` exists, native
   share is the primary button; the link field and Copy sit on one row;
   the raw URL is visually de-emphasised.
5. **Mobile transport.** One row: thin seek bar, play/pause, fullscreen;
   focus mode moves next to fullscreen with a text label or is reachable
   from the dock. Touch targets stay ≥44 px.

Acceptance: existing e2e updated for the new behaviour (no test is
skipped or deleted to get green); screenshots at 390, 430 and 1440 wide in
both locales, each inspected.

## U7 · English words

### Decisions (confirmed with the owner)

- Applies in **per-char** and **per-word** modes. `whole`, `per-line`
  and `scroll` are unchanged.
- A Latin word is a run of Latin letters and digits, including inner
  `'`, `’` and `-` (don't, well-being). Trailing `! ? . ,` stay with the
  word but are not counted. Digits count as letters ("2026" = 4).
- **≤ 8 letters** (6 in the first draft; raised to 8 with the owner before
  release, see [U7-PR-NOTES.md](U7-PR-NOTES.md)): one unit, lit as a whole word. Letters may spread over
  several buildings, **2–3 letters per building**; a word does not need to
  fit on one building. A letter is never cut by a street.
- **> 8 letters:** a firework unit — the word is written in the sky above
  the skyline by firework sparks.
- CJK, emoji and symbols keep per-grapheme units. Mixed text works:
  「我 love 你 wonderful」→ 我, love (word), 你, wonderful (firework, 9 letters).
- **Old links replay unchanged.** The new behaviour is gated by a new
  config field (e.g. `playback.latinUnits: "word"`) that new shows get by
  default; configs without it keep letter-by-letter. Update the codec,
  `SHOW-CONFIG.md` and link-format tests accordingly.

### Measurements (bundled "SkyLetter Sans", 700, 13 px = 16-row matrix)

| | Facade columns |
| --- | --- |
| Display buildings, default city (seed 20261129, 18 buildings, skyline) | 4 buildings: 19, 16, 18, 19 cols; rows 22–25 |
| `auto` layout for short text | twin-towers, only 2 display buildings (16, 16) |
| Narrowest letters (i, l, 1) | ~4 |
| Median letter | ~8 |
| Widest (m 12.5, W 11.9, w 11.2, M 11.1) | 11–12.5 |
| Whole words | Miss 28 · you 24 · Missed 44 · Wonder 50 · MWMWMW 69 · forever 47 · Congratulations 103 |

So: two ordinary letters per building, three narrow ones, one wide one. A
6-letter word usually needs 3 buildings, worst case 6. Today every glyph
is a 16-column square and each display building holds exactly one, which
is why per-word mode falls back to per-char for English.

### Design

1. **Tokenizer** (`animation/schedule.ts` `segmentSceneText`): emits
   typed units `{ text, kind: "glyph" | "word" | "firework" }`.
2. **Proportional letter glyphs** (`glyph/glyph.ts`): rasterize each
   letter, trim empty columns, keep the 16-row height and a shared
   baseline. 1 column between letters on the same building.
3. **Packing** (`mapping/mapper.ts`): greedy, in reading order, whole
   letters per display building, each building's letters centred, same
   world height on every building (`rows.ts`). The street gap is the word
   spacing between buildings.
4. **Enough buildings** (`city/city.ts`, `resolveLayout`): when the text
   has word units, `auto` must give at least the number of display
   buildings the widest word needs. If the aspect (9:16 especially) still
   cannot hold the word, that word becomes a firework unit and the editor
   says so (`autoFallbackNote`).
5. **Lowercase size check:** lowercase x-height is ~7 lit rows of 16 and
   may read smaller than CJK. Ship at the measured size, compare
   screenshots, then decide whether a ~15% larger Latin scale is worth one
   letter per building more often.
6. **Firework unit** (new renderer layer, drawn before weather so it
   reflects):

   | Phase | Picture | Time |
   | --- | --- | --- |
   | launch | shell rises from the street with a trail | ~0.6 s |
   | burst | one flash, radial sparks; nearby facades and water briefly lit | ~0.4 s |
   | form | sparks decelerate onto the word's dot targets in the sky | ~1.0 s |
   | hold | gentle twinkle and droop | configured hold |
   | exit | willow fall and fade, reflection follows | configured exit |

   - Closed-form in time with seeded randomness (show seed, unit index,
     dot index) — no simulation state, so seek, frame export, poster and
     recording are exact. Extend the "seek away and back → identical
     frame" tests to fireworks.
   - Word longer than ~12 letters: smaller dot pitch if the sky width
     allows, otherwise split at a syllable/midpoint into two successive
     shells.
   - Colour follows the theme text colour (or the custom text colour).
   - Reduced motion: no launch or flash; the word fades in place. Flash
     stays under `MAX_FLASH_HZ` (3 Hz).
   - Budget: ~300–600 sparks per word, reusing glow sprites; no new
     render loop.
7. **Editor:** one line under the message field: "English words light
   up whole; words over 8 letters bloom as fireworks." / 「英文单词会整词点亮，超过 8 个字母的单词以烟花绽放。」
8. **Docs:** `ANIMATION.md`, `SHOW-CONFIG.md`, `RENDERING.md`.

### Tests

Unit: tokenizer (mixed text, punctuation, digits, hyphen, apostrophe,
8 vs 9 letters); packing never cuts a letter and keeps one baseline;
`auto` layout supplies enough buildings; aspect fallback to firework;
firework determinism across seek; reduced motion; old config without the
field is letter-by-letter and frame-identical; `effectiveTimelineMs`
matches the built schedule. E2E: default English show "Miss you ♡" lights
Miss, you, ♡ as three units; "wonderful" blooms. Screenshots: four aspects ×
two locales, inspected.

## U8 · Letter prominence

- **City holds its breath:** while a unit is in enter/hold, other windows
  ease to 45–60% over ~300 ms and return on exit; per-theme strength in
  `themes/artDirection.ts`.
- Stronger glow radius/intensity for lit glyph windows, a soft warm spill
  on the wall (reuse glow sprites; no per-window `shadowBlur`).
- Light shimmer on the text reflection.
- Acceptance: during hold, mean brightness of glyph windows ≥ 3× the mean
  of other windows (unit test); per-theme screenshots; poster and frame
  export match the screen.

## U9 · Recipient full-bleed

- Keep the sender's composition (exact replay) and fill the viewport by
  extending sky upward and water downward (cover), never moving text or
  buildings.
- Header overlays the sky; controls float translucently over the water.
- U6's ending reveal works in full-bleed and native fullscreen.

## U10 · Polish (optional)

- Serif subset for the letter title (only the characters used), loaded on
  demand, same on every platform.
- Desktop stage: canvas and page backgrounds aligned, one radius and
  shadow, no seam.
- Chrome accent follows the theme (neon cyan, winter cool white, …).
- Optional ambient sound and a soft note per lit unit; muted by default,
  started by a user gesture.

## Visual acceptance method

Run the dev server and capture with Playwright (Chromium is preinstalled):
desktop 1440×900 editor (each pane), send sheet, recipient play page
mid-show and at the end; iPhone 13 editor (dock, each pane), send sheet,
recipient. Inspect every image for legibility, overflow, clipping, focus
and spacing. Unit tests and typecheck must pass; CI runs the full suite.

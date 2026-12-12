# U7 · English words (SkyLetter)

Base: `9dee04f` (main with U6 merged). Plan:
[U6-U10-PLAN.md](U6-U10-PLAN.md).

| Plan item | Change |
| --- | --- |
| Gate for old links | New `playback.latinUnits` (`"word"` / `"letter"`). Absent = letter by letter, as every pre-U7 show: same units, same city, identical frames (unit-tested). v3 binary field 34 (appended, enum), z. JSON carries it as a key. The editor sets it when the message is written/edited and has Latin words (removes it otherwise, so Chinese links stay as short as before); unrelated edits keep what the show had. The English starter carries it. |
| Tokenizer | `glyph/latinWords.ts` `tokenizeLatin` + `schedule.ts` `segmentSceneUnits` → `{ text, kind: "glyph" \| "word" \| "firework" }`. Latin letters + ASCII digits, inner `'` `’` `-`, trailing `! ? . ,` kept but uncounted. Whitespace separates units. per-char and per-word only. |
| Proportional letters | `trimGlyphColumns` (square glyph minus empty side columns; 16 rows and baseline kept). Glyph snapshots in links are unchanged (still square). |
| Packing | `mapper.ts` `mapWord`: greedy for the fewest buildings, then letters spread evenly over them ("Jen nif er", not "Je nnif e r"), whole letters per building, 1 column between letters, centred per building, one world height across buildings (`rows.ts`), best-centred run wins. Never cuts a letter. |
| Enough buildings | `auto`: facade words of 3+ letters → `continuous-group`; 1–2 → `twin-towers` (or `skyline` when the show has fireworks — twin towers leave almost no sky). Word shows get display towers of ≥19 columns (`WORD_DISPLAY_COLS`) so two ordinary letters share a tower. A word that still does not fit becomes a firework; `engine.skyFallbackWords` → localized status note 「这座城市的楼放不下「…」，改以烟花在夜空绽放。」 |
| Firework unit | `renderer/fireworks.ts`: `planFirework` (layout once per load) + `fireworkAt` (closed-form, seeded by show seed / unit / shell / dot). Launch → one flash → round burst → sparks ease onto the dots → slow twinkle + droop → willow fall. Drawn in the display layer behind the towers; flash lights the facades (`lighter`); mirrored in the water before the mirrored towers; camera clamp includes the word. ≤600 sparks. Split words: up to 4 stacked lines/shells 450 ms apart; flashes suppressed when they would come faster than 3 Hz of wall-clock time at the current speed. Reduced motion: fade in/out in place. Colour = text colour. |
| Editor | One line under the message field: 「英文单词会整词点亮，超过 8 个字母的单词以烟花绽放。」 / "English words light up whole; words over 8 letters bloom as fireworks." (also in the field's `aria-describedby`). |
| Docs | ANIMATION.md (English words), SHOW-CONFIG.md (`latinUnits`), RENDERING.md (firework words), EDITOR.md (starter + hint). |

## Decisions and deviations

- **Threshold 8, not 6** (decided with the owner before release). In a
  159-name sample (common US names + pinyin + a few others; not frequency
  weighted) ≤6 letters covered 73%, ≤8 covered 96%. With the bundled font,
  every 7-letter and 12 of 14 8-letter names fit four 19-column towers; all
  fit the 5-tower `continuous-group` that `auto` picks. Names like Michael,
  Jennifer, Benjamin, Xiaoming stay on the facade; 9+ letters (Mingzhang,
  Elizabeth, Christopher) bloom. Cost: an 8-letter word spans four towers.

- **Timing.** Ordinary units retain the configured phases. Potentially
  paginated words reserve hold time using a raster-independent page-count
  bound (at least 300 ms wall-clock per possible page at 4×); facade and
  sky words share that rule so `effectiveTimelineMs` stays exact.
  A non-paginated firework's launch+burst+form uses
  `max(enter, min(2000 ms, enter + hold/2))`, borrowing from the hold.
  At the defaults (900/1400/700) an ordinary word is fully formed for
  ~0.7 s before the willow exit.
- **Firework placement** goes beyond the plan: candidate positions (centre,
  sides, either side of the moon) and 1–4 lines are scored so a larger dot
  pitch, one line, the centre and a clear moon win — on 9:16 "Congratulations"
  otherwise ran across the moon.
- **Wider display towers** (≥19 columns) for word shows: with 16-column
  towers two median letters (8 + 1 + 8) never shared a facade, so "new"
  read as "n e w". Gated by `latinUnits`, so old cities are unchanged.
- **Lowercase size (plan item 5):** shipped at the measured size. In the
  1440×900 and 390×844 screenshots lowercase reads clearly next to capitals
  and CJK; no Latin scale-up. Brightness of lit words vs ambient windows is
  U8's job.
- U6's `aria-describedby="textError"` assertion now accepts the extra
  `wordHint` id (behaviour kept: the error still describes the field).

## Verification

Typecheck, production build, 251 unit tests (25 new in
`tests/unit/u7-english-words.test.ts`: tokenizer, 8 vs 9 letters, 7–8-letter names on the facade, even letter spread, typed
units per mode, packing never cuts a letter / one baseline / ≤3 per tower,
auto layout, aspect fallback to firework, firework above every roof,
phases, seek-away-and-back and fresh-engine determinism, reduced motion,
flash rate at 1×/2×/4×, old config frame-identical, `effectiveTimelineMs` ==
built schedule, codec round-trip, editor gating) and the full Playwright
suite (122 passed, incl. new `tests/e2e/u7-english-words.spec.ts`: English
starter = Miss · you · ♡, "wonderful" lights the sky, hint in both locales,
old English link stays letter by letter).

Screenshots inspected (Chromium, dev server): 1440×900 and 390×844, zh-CN
(「我 love 你 forever」) and en-US ("Miss you forever ♡"), 16:9, 9:16, 1:1,
4:5, each at a facade word hold, the firework burst and the firework hold.
No clipping of words or bursts, the moon kept clear, no status notes.

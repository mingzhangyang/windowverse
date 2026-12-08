# Animation Engine (M2, spec §6–§7)

## One interface, no per-effect render logic

Every effect is a pure function with a single signature
(`src/engine/animation/effects.ts`):

```ts
type EffectFn = (ctx: WindowContext, progress: number, timeMs: number) => { m: number; color?: string };
```

`WindowContext` carries everything an effect may key on: facade key,
building index (and 0..1 normalized), row/col, glyph-space coords (`gx/gy`,
normalized `nx/ny`, `ny` = 0 at top), radial distance from the glyph-space
center (`dist`), reading-order position (`order`, row-major), a seeded
per-window random (`rand`, stable for a given show seed — see `windowRand`),
and the window's glyph brightness (`lit`). The result multiplies the
window's brightness (`m`) and may override its color.

`src/engine/animation/animator.ts` is the ONLY consumer: it builds contexts
for a segment's facade map, applies the phase's effect to every placement,
and hands the transformed map to the renderer's pure `computeFrame`.
Enter/exit effects share one threshold model — each window gets a start
delay in [0, 0.78] derived from its context and an eased local progress —
so lit counts are monotonic in phase progress by construction.

Two exits additionally transform positions, inside the animator:
**gravity-fall** sinks the lit pattern by whole rows (quadratic in
progress, fading as it falls; rows that leave the building are dropped)
and **particle-disintegrate** scatters each window by a seeded offset that
grows with progress while it fades.

## Effects

Enter (§7.1): `fade-in` (uniform), `city-awakens` (bottom-up by height),
`sunrise` (height diffusion, soft span), `radar-scan` (left→right sweep,
crisp edge), `random-converge` (seeded random order), `domino` (by column),
`ripple` (radial from center), `starfall` (top-down), `current`
(reading-order propagation — the documented approximation of stroke order;
true stroke-order data is font data we do not ship), `city-relay`
(building by building).

Hold (§7.2): `static`, `breathe` (one sine cycle per hold), `gradient-flow`
(brightness wave across glyph space), `twinkle` (sparse seeded sparkle,
time-driven), `heartbeat` (two gaussian pulses per hold), `color-cycle`
(slow rotation inside the warm-gold palette bounds, returns per-window
color), `stroke-flow` (highlight band travelling along reading order),
`building-wave` (wave travelling between buildings).

Exit (§7.3): `fade`, `random-dissolve`, `reverse-scan` (right→left),
`gravity-fall`, `ripple-contract` (edges first, contracting to center),
`particle-disintegrate`, `layer-off` (floor by floor, top first), `morph`.

## Morph

Morph is computed from two facade maps, not by an effect function.
`analyzeMorph(a, b)` identifies windows by `building:row:col` with
brightness > 0.1: **shared** strong windows stay lit through the transition,
with their endpoint brightness restored exactly. Other windows blend the
A and B contributions continuously, including faint antialiased overlaps.
Morph applies to
a segment's exit into the next segment (wrapping to the first when
looping); with no next segment — or under reduced motion — it degrades to
`fade`. `morphPlacements(a, b, 0)` reproduces A's key set and
`morphPlacements(a, b, 1)` reproduces B's (tested).

## Playback modes and the schedule (§6)

`segmentSceneText` splits scenes per mode: **per-char** = grapheme
clusters; **per-word** = user separator when present in the text, else
whitespace (EN words), else graphemes (ZH without markers); **per-line** =
newlines, then separator; **whole** and **scroll** keep the scene intact.
Static segments that cannot fit **whole glyphs on real facades** degrade to
per-char segments of the same text with the reason surfaced in
`engine.autoFallbackNote` — glyphs are never silently shrunk or split by a
street (§5.2, U16a). The mapper, effective timeline and compact-stage demand
use the same whole-glyph capacity rule.

### English words (U7)

With `playback.latinUnits: "word"` (every show written since U7; see
docs/SHOW-CONFIG.md), **per-char** and **per-word** treat Latin words as
units. `segmentSceneUnits` (`animation/schedule.ts`) emits typed units
`{ text, kind: "glyph" | "word" | "firework" }` from `tokenizeLatin`
(`glyph/latinWords.ts`):

- A Latin word is a run of Latin letters and ASCII digits, including inner
  `'`, `’` and `-` (don't, well-being). Trailing `! ? . ,` stay with the word
  but are not counted. "2026" counts 4.
- **≤ 8 letters → `word`**: one unit, lit whole on the facade. Letters are
  proportional (`trimGlyphColumns`: the square glyph minus its empty side
  columns; the 16 rows and the shared baseline are kept), packed greedily in
  reading order by `mapWord` (`mapping/mapper.ts`): whole letters per display
  building, one column between letters on a facade, the street between two
  buildings is the word space. A letter is never cut by a street; every
  letter sits at one world height (`rows.ts`). Shows with facade words get
  display towers of at least 19 columns (`WORD_DISPLAY_COLS`), so two
  ordinary letters share a tower (2–3 per building).
- **> 8 letters → `firework`**: the word is written in the sky
  (`renderer/fireworks.ts`, docs/RENDERING.md). A `word` the facade cannot
  hold (e.g. a 9:16 stage) becomes a firework too; the engine records it in
  `autoFallbackNote`/`skyFallbackWords` and the editor says so. Before that,
  trailing punctuation gives way (`facadeWordCandidates`): "there!!!" tries
  "there!!!", then "there!", then "there", so marks that are not counted as
  letters never push a short word into the sky by themselves. The unit keeps
  the word as written (its text and timing are unchanged).
- Whitespace separates units (it is not a blank unit); CJK, emoji and
  symbols keep per-grapheme units in per-char and their segment in
  per-word. 「我 love 你 forever, wonderful」 → 我 · love · 你 · forever · wonderful (firework).
  The plan said 6; 8 was chosen before release so most names (Michael,
  Jennifer, Xiaoming…) stay on the facade: in a 159-name sample ≤6 covered
  73%, ≤8 covered 96%, and every 7-letter and 12 of 14 8-letter names fit
  four 19-column towers (all fit the 5-tower group).
- `auto` layout: facade words of 3+ letters → `continuous-group` (4–5
  towers); 1–2 letters → `twin-towers`, or `skyline` when the show also has a
  firework (more sky).
- Units keep their configured timing unless a Latin word may require
  multiple pages. A grapheme-count upper bound reserves at least 300 ms
  wall-clock per page at 4×, adding only the necessary hold time. Both
  facade and sky words use it, so `effectiveTimelineMs` remains exact
  without rasterization and speed changes do not alter the schedule.

Firework phases inside the unit's time: launch ~30%, burst ~20%, form ~50%
of the build time `max(enterMs, min(1500, enterMs + 0.4 × holdMs))`; the hold
twinkles slowly (per-spark periods 1.7–2.6 s) with a small droop; in the first
40% of the exit the formed word only dims (by 15%), then a willow fall and
fade. Sparks settle with a quintic ease-out and their swirl dies out as they
arrive. (Acceptance fix: the build was `min(2000, enterMs + holdMs/2)`, the
swirl peaked mid-form and the fall began at once; at the default phases the
word was fully readable for ~0.78 s of 3 s, now ~1.2 s — unit-tested.) Split shells prefer a 450 ms stagger, compressed
when needed so every shell forms before exit. Flash permission is separate:
flashes must be at least 333 ms apart in wall-clock time, including the gap
from a segment’s final flash to its end, protecting adjacent units and loops.
Reduced motion and oversized-word pages use no burst flashes. Pages divide
the reserved unit duration equally and fade only at the outer edges.

Configs without `latinUnits` (all links made before U7) keep letter by
letter: same units, same city, identical frames (tested).

`buildSchedule` lays segments back-to-back on one show-time axis with
explicit enter/hold/exit durations (preset `timingScale` × configured
durations; a scene's `durationMs` overrides its hold). `scheduleAt` is a
pure lookup; the frame at time t never depends on the wall clock or the
seek path (tested: seek away and back → identical lit maps).

**Scroll** (§6.5): the scene's glyphs form one virtual strip
(`mapping/scroll.ts`). Horizontal scroll flows through the mapper's
gap-preserving logical column space across all display buildings;
vertical scroll stacks glyphs on the widest display building. The strip
offset is a pure function of segment progress (`scrollOffsetAt`), so the
placement shift between two times is exact in logical coordinates
(tested). Scroll speed is 9 facade columns/second at speed 1. A scene
whose glyphs are larger across than the facade offers degrades to
per-char with a note, like other modes.

Scroll is the **default playback mode** (`createDefaultShowConfig`: the
single scene 「我想你了♡」, `mode: "scroll"`). Share links diff against a
frozen base that still holds the original per-char show, so every older
link keeps its mode.

**Proportional scroll** (shows with `latinUnits: "word"`, horizontal
directions): `latinScrollPlan` lays out the strip — Latin word graphemes
are trimmed like facade words (`trimGlyphColumns`) with one column between
letters of a word, whitespace becomes a word space of 0.375 × the matrix
size (6 columns at 16), CJK/emoji/symbols keep their square glyph and the
configured letter spacing. The duration uses a raster-independent nominal
length (Latin letter = 0.5 × size), shared by the engine and
`effectiveTimelineMs`, so the timeline stays exact; the strip's real
length only sets how far it travels. Without the field (older links) and
for vertical scroll the strip is unchanged.

## Presets (§7.4)

`animation/presets.ts` is pure data: 8 presets （浪漫来信 Romantic Letter,
城市苏醒 City Awakens, 未来脉冲 Future Pulse, 午夜告白 Midnight Confession,
星光祝福 Starlight Blessing, 节日庆典 Festival, 静默纪念 Silent Memorial,
诗意夜晚 Poetic Night), each `{enter, hold, exit, colorway, timingScale}`.
Resolution order per phase (`resolveTriple`): per-scene override →
config-level effect id → preset.

## Transport (§7/§13)

Engine transport is in show-time: `play / pause / seek(t) / replay`,
`setSpeed(0.25–4)` (rebases the running clock so speed changes never jump
the position), `durationMs`, and `transportAt(t)` for segment/phase
without computing a frame. `seek(t)` accepts cumulative show-time when
looping; the scrubber seeks within the current cycle, while Replay resets
to time zero. `frameAt(t)` remains the pure frame function.

## Motion safety (§7)

- Hold-effect flash guard: the real-time frequency limit is **3 Hz**
  (`MAX_FLASH_HZ`). Twinkle uses a 1500 ms show-time period (2.67 Hz at
  4x). Progress-driven effects use the effective hold duration and current
  speed; unsafe intervals fall back to static, including the tighter
  spacing between heartbeat pulses.
- Reduced motion — from `prefers-reduced-motion` (harness wires it to
  `engine.lowMotion`) or the config's `playback.lowMotion`:
  `sanitizeForReducedMotion` swaps converge/disintegrate-class effects to
  fade-class (enter → `fade-in`/`sunrise`, hold → `static`/`breathe`,
  exit → `fade`, morph → `fade`) and the animator damps remaining hold
  oscillation amplitude to 35%.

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
Static segments that cannot fit the facade degrade to per-char segments of
the same text with the reason surfaced in `engine.autoFallbackNote` —
glyphs are never silently shrunk (§5.2).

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

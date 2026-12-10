# U18a · The City Holds Its Breath
Interactive editor and recipient playback share a deterministic presentation
envelope: 1.4 s bustling city, 0.7 s hush, 0.3 s silence, the existing
letter schedule, then a 1.6 s return to the city for non-looping shows.
During the letter, ambient windows retain the existing theme/text-relative
ceiling without repeated city-wide pulses. Other scene layers are unchanged.
Looping repeats only the content; explicit Replay starts the prologue again.
The current-frame exporter uses the same presentation settings as the stage;
poster/sample/raw engine consumers keep the content timeline. Video captures
one pass including the return, even for looped shows. Reduced motion uses a
gentler continuous ramp on the same timeline; the recipient retains manual
play when reduced motion is requested. The recipient can skip the opening,
and editor parameter reloads bypass it. Optional sound quiets during the
hush, with the existing first-unit cue at reveal. No new audio files or dependencies.

## U18a-2 · 灯火通明 (renderer 0.4.21)
The first cut only scaled the existing ambient windows: their count did not
change and the frame lost about 1% of its luminance, so the hush read as a
pause. The prologue now opens on a bustling city, and the hush turns its
lights off:

- **Extra lights** (`bustleWeight` in `renderer.ts`): unlit windows light
  up in clusters, by floor (busy and quiet floors) and by suite (three
  columns), with a few dark panes inside a lit suite. Every ambient window
  is forced on and lifted to the bustle brightness. Theme share and level
  live in `ART_DIRECTION[theme].bustle` (Minimal Noir keeps 12%), scaled by
  the ambient slider. Default show: 319 → ~1,350 lit windows.
- **Lights out**: during the hush the bustle level falls linearly from 1 to 0, and
  each extra light goes out (over 7% of the hush) as the level passes its
  own seeded threshold. Suites mostly go dark together, a few panes later.
  The lit count never rises (unit-tested in all eight themes).
  Reduced motion dims all extra lights together instead.
- **City glow**: while busy, a warm sky dome rises behind the skyline,
  each tower gets one soft glow sprite weighted by its lit share, and the
  quality-0 facade bloom doubles. Water reflections follow the windows.
- **Photo reference pass.** Night photographs of Victoria Harbour, Lujiazui
  and Manhattan (Wikimedia Commons, used only as reference) showed what
  was missing. Office towers light whole floors in cool fluorescent white,
  and those floors are the brightest light in the skyline. Homes and hotels
  glow warm in scattered rooms. The far city is a carpet of tiny lights
  down to a dense band of street and shore lights. So:
  - Office building types light `FULL_FLOOR_SHARE` × occupancy of their
    floors end to end. During the hush such a floor goes out as one; rooms
    and suites go out one by one.
  - Extra lights on `coolShare` of office floors (a quarter of that
    elsewhere) take the theme's `bustle.cool` colour. Painterly themes stay
    warm gold. Only extra lights change hue, and they fade out fully, so a
    window never changes colour while it stays lit.
  - Busy panes reach brightness 1.2 (≈0.9 alpha), and full-floor panes
    1.15× more. A floor lit end to end adds a soft horizontal light band.
  - `paintDistantLights` (cinematography) bakes the far towers' rooms and
    the horizon light band into one cached layer, drawn at the bustle level.
- Raw engines (posters, samples, tests) never see the bustle. A bustling
  frame costs about the same as a lit-letter frame (headless at 1280×720:
  27–31 ms vs 27–28 ms).

## Acceptance
- Deterministic time boundaries, seek/replay and loop wrapping; no text or
  fireworks in the prologue; test both static and scrolling modes.
- Confirm the eight themes, portrait/landscape, reduced motion and 0.25–4×
  speed with continuous playback; confirm water reflections and silhouettes.
- Verify pause/resume, background recovery, skip focus, title reveal,
  silent and audible playback, image/export parity and one-pass video.
- Run npm test, npm run build and Playwright, compare performance with U16
  baseline; true mobile hardware and visual acceptance remain separate.

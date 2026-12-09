# U18a · The City Holds Its Breath
Interactive editor and recipient playback share a deterministic presentation
envelope: 1.2 s normal city, 0.6 s smooth hush, 0.2 s silence, the existing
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

## Acceptance
- Deterministic time boundaries, seek/replay and loop wrapping; no text or
  fireworks in the prologue; test both static and scrolling modes.
- Confirm the eight themes, portrait/landscape, reduced motion and 0.25–4×
  speed with continuous playback; confirm water reflections and silhouettes.
- Verify pause/resume, background recovery, skip focus, title reveal,
  silent and audible playback, image/export parity and one-pass video.
- Run npm test, npm run build and Playwright, compare performance with U16
  baseline; true mobile hardware and visual acceptance remain separate.

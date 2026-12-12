# U1 — Cinematic editor shell

U1 makes the canvas the focal point and keeps the existing deterministic engine,
configuration, draft, link codec, export and recipient routes intact. It adds no
framework or dependency. The three panes are Write, Scene and Motion. On desktop,
only the selected pane is shown and sharing lives in the header. On mobile, a
four-item dock opens one pane at a time; the same share button moves into the dock.
The layout uses normal grid flow rather than a translated offscreen form, so
collapsed controls are hidden and cannot receive focus. The stage keeps its
aspect ratio and reserves room for the transport. Advanced controls are present
exactly once and retain their original IDs and state wiring.

## Verification

- Pinned base: c7fe12cbc85bc9dfae61c0841b81e9db929caa82.
- Source transformations checked original control IDs are preserved, no duplicate
  IDs exist, and every Chinese static body label has an English translation.
- Full local checkout/build/Playwright unavailable (network/DNS limitation).
  Existing public-repo CI must run normally; results and real-device visuals
  remain review gates. No assertion of passing tests before CI reports results.
- Review desktop 1440x900 / 1280x800 and mobile 320x640 / 390x844, both languages,
  keyboard-open, all four aspects, and landscape orientation.
- Verify visible phone targets >=44px, inactive panes are not focusable,
  keyboard focus survives collapse, and fullscreen/immersive/recipient layout
  does not reserve editor chrome space.
- Verify existing links, drafts, hash navigation, recorder, export, reduced
  motion and offline PWA remain intact.

U2 covers engine-rendered theme thumbnails and animation previews; U3 covers
scene art; U4 covers recipient/share experience. They are explicitly out of scope.

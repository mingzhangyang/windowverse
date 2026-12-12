# U3 — Cinematic city art direction

Base: a9e4e7fbec44006a029c5e296a359b46e5f96486 (merged U2 #13). Art refresh, not a new engine or a new
set of controls.

- Six theme-specific art profiles, with deliberately differentiated
  atmospheres and restrained decorative color.
- Two seeded, bounded distant architectural layers: skyline rhythm,
  varied stepped roof/mast forms, sparse distant lamps, aerial haze.
- Scale-aware stars, moon disc/halo, building side faces, roof rims,
  facade sheen and foreground detailing. No geometry remapping.
- Broken surface glints, theme-tinted fog/rain, intensity-scaled rain
  alpha, with the existing reflection and weather safety contracts intact.
- Rebuild U2 real-engine covers automatically, and generate a high-res
  landscape/portrait visual review for all six themes in CI.

## Boundaries and acceptance

No changes to the city generator, glyph mapper, ShowConfig, codec baseline,
theme IDs, text colors, preset IDs, timing, camera defaults, water geometry,
main playback or controls. No new full-size cache, runtime dependency,
remote assets or continuous animation. Existing links and drafts still
decode with their original content and will render the updated art;
this is not pixel-level preservation of older visual revisions.

Source inspection checked that computeGeom, the entire drawLitWindows
method, and the lit-window reflection pass remain byte-for-byte unchanged.
New tests exercise deterministic aspect-relative planning (including
extreme seeds), actual engine pixels across six themes/two aspects/three
quality levels and cache reuse. Existing M1–M6 and U2 tests remain required,
including weather/contrast/clamp, reflection ratios and 40 KiB cover caps.

Local clone failed because github.com DNS is unavailable. Full local
typecheck/build/Playwright and actual visual review are not claimed.
Normal CI on this public repository runs existing checks and saves the
`u3-art-direction` artifact (12 PNG frames + contact sheet + counters).
Inspect those actual images, including portrait text legibility, before
merging. No production deployment is part of this PR.

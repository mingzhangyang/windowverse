# U15 · Immersion — artwork-first studio

Status: implementation candidate, acceptance not yet complete. Base: main `66dc2abbaf3e4c7af8e36871055448fc691b49e8` (U14h, #43).

## Scope

- Desktop: preserve Write / Scene / Motion, reduce panel width and stage reservation on wide screens, quieter transport and chrome, gallery-style theme cards.
- Dock: preserve the exact fitted aspect and artwork canvas. Reuse U9's edge-extension painter at 1x CSS pixels behind the stage, with no crop or zoom, only for wide artwork in the existing Dock breakpoint; hide it for keyboard editing, recipient, fullscreen and focus mode. The original stage, player, render config and exports remain untouched.
- Themes and animation: preserve the six existing cover assets and selection semantics, use larger gallery cards and a compact single opt-in preview. Do not add automatic sample playback.
- Focus mode and Reset: Reset moves into a native disclosure, with outside click, keyboard Escape, and undo focus return. Escape also exits focus mode. On fine-pointer devices the exit control recedes after idle, but a keyboard-visible focus and touch devices retain access.
- No changes to engine, glyph mapping, share codec, or U14 acceptance thresholds. No new dependencies.

## Verification and acceptance gates

Run `npm ci`, `npm run typecheck`, `npm test`, `npm run build`, and `npx playwright test` on a full checkout. Keep all existing tests and the 150 KiB gzip budget. The new U15 test covers both UI locales at 320/375/390/430/768/1280/1440 widths and 844x390 landscape, scene selection, control/artwork geometry, secondary Reset/undo, Escape and config invariance across presentation changes. Existing U2, U6, U9, U10, responsive, release, and accessibility regressions must continue to pass.

Capture actual screenshots and artwork occupancy before/after against the pinned baseline; inspect mobile keyboard, real iOS/Android touch, 16:9 and all other aspect presets, keyboard accessibility, full-bleed separation, exported frame pixels at fixed size/time, and theme cover fidelity. Record any performance/bundle differences. U15 remains unchecked until these are available. U14's five-repeat cumulative performance and independent art/device gates remain separate, not waived.

Delivery note: full repository clone and dependency retrieval were blocked in the authoring environment. The patch is prepared against inspected GitHub source, not a claim of passing full-repository or physical-device acceptance.

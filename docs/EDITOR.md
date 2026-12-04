# Editor (M4)

The product UI that replaced the M0–M3 debug harness. Vanilla TypeScript +
CSS, no framework. `index.html` carries the markup and the whole stylesheet;
`src/main.ts` is thin DOM wiring; everything testable lives in the DOM-free
state layer `src/app/editorState.ts`.

## Layout

- **Stage** (`#stageWrap`): full-viewport area beside/behind the panel. The
  canvas is sized by the pure `stageBox(availW, availH, aspect)` function —
  the largest box of the chosen aspect (16:9 / 9:16 / 1:1 / 4:5) that fits —
  and centered by CSS grid; the page background (near-black radial) is the
  letterbox. `Player.fit()` then applies the existing DPR logic to the
  canvas CSS size.
- **Panel** (`#panel`): right sidebar (348px) on desktop. On narrow screens
  (≤760px) it becomes a bottom sheet: collapsed it shows only the drag
  handle + the transport bar (`--peek` is sized to exactly that), tapping
  the handle expands it; editor groups are `<details>` accordions (first
  group open on mobile, all open on desktop). Every visible control —
  handle, sliders, checkbox rows (the label is the hit area), group
  headers, colour well, share-sheet buttons — is ≥44×44 CSS px (asserted
  by `tests/e2e/release-regressions.spec.ts` at 390×844). The stage area is
  padded by `--peek` so portrait stages (9:16, 4:5) sit fully above the
  collapsed sheet (not in immersive, play or native fullscreen mode; the
  wrap has `min-height:0` so a tall stage cannot hold it open afterwards). Safe-area insets are
  padded, and nothing scrolls horizontally at 360px.

## State flow

```
controls ──read──▶ EditorState ──configFromState──▶ ShowConfig ──▶ Player/engine
share link / draft / defaults ──stateFromConfig──▶ EditorState ──sync──▶ controls
```

- `EditorState` is the flat UI-level state (text, theme, preset + effect
  triple, phase durations, mode, speed, loop, low-motion, separator, scroll
  direction, layout, seed, building count, weather, camera, aspect, quality,
  text color). `quality` is UI-only (it pins the renderer's adaptive scaler
  via `Player.setQualityOverride`); everything else maps onto ShowConfig.
- `configFromState(state, base)` clamps numerics into the schema ranges and
  validates text with Chinese user-facing messages (empty / >500 code units
  / unsafe). Invalid text is reported inline next to the textarea and the
  running show is never torn down. When text and mode are unchanged, the
  base config's scenes are preserved verbatim (per-scene data from a share
  link survives unrelated edits); a text edit — or a mode change over
  single-grapheme scenes — regroups into one scene for the schedule to
  segment (the M2/M3 harness rule).
- Structural edits rebuild via `Player.load` (180–400ms debounce; text uses
  400ms). Parametric edits apply instantly: speed (`Player.setSpeed`),
  quality (scaler pin), aspect (layout + rebuild, because the city is
  composed for the aspect — see below). Changing theme adopts the theme's
  default preset + effect triple; changing preset adopts its triple.
- Range sliders span the sane editing range (durations 0.2–4s) while the
  schema allows up to 60s: a slider read only adopts its value when the
  user actually moved it since the last sync, so out-of-range values from
  a share link are never silently clamped by an unrelated edit. A
  non-preset speed from a link is added to the speed select for the same
  reason.

## Aspect-aware city composition

`ShowConfig.aspectRatio` drives city generation: `CityGenerator.generate`
accepts the stage aspect and, when the natural skyline is far wider than
`1.45 · aspect · worldHeight / 0.74` (the anisotropy of the proven 16:9
composition), drops outermost non-display buildings until it fits. Display
facades are never dropped or shrunk — they are the physical floor, and the
mapper's insufficient-area fallback (§5.2) covers modes that still cannot
fit. Measured (seed 42, 18 buildings): 16:9 → world 1881 wide / 18
buildings (unchanged from M3), 1:1 → 1195 / 9, 4:5 → 940 / 6, 9:16 → 750 /
4 (display cluster only). Before this, portrait rendered the 16×16 glyph
squeezed into a 36px-wide strip (windows stretched ~4.6× vertically);
after, it spans ~91px with correct proportions.

## Draft autosave & URL sync

- Every applied change debounces (350ms) into both sinks.
- Draft: `localStorage["skyletter.draft.v1"]` (a draft under the pre-rename key `windowverse.draft.v1` is read once and moved) = `{version: 1, savedAt,
  state}` via `serializeDraft` / `parseDraft`. Parsing sanitizes field by
  field (unknown keys and wrong types dropped) and requires the result to
  still produce a valid config; anything corrupt parses to null and the
  caller falls back — never a crash. 「恢复默认」 clears the draft.
- URL: the applied config is encoded with the M0 codec and written with
  `history.replaceState` as `#c=...` (a sequence guard drops stale
  encodes). Refreshing or copying the address bar restores the exact show.
- Load priority: share link (`#c=`, legacy `#s=` also accepted) > draft >
  defaults. A link that fails to decode shows a dismissible warning
  (`role="alert"`, click or Enter/Space/Escape) over the stage and falls
  back to draft/defaults.
- Links pasted into an already-open tab (hash-only navigation, also
  Back/Forward between them) are handled by `hashchange`: pending
  apply/draft/URL writes and any in-flight load are retired first (so a
  stale debounce can never rewrite the hash back), then the new show is
  decoded and applied in place, keeping the local quality choice. A
  corrupt pasted link warns and leaves the current show alone. Switching
  to or between play links (`#p=`, legacy `&play=1`) reloads the page, since the
  recipient view is a separate boot path. Our own URL mirroring uses
  `replaceState`, which never fires `hashchange`, and it only commits while
  the address bar still shows the fragment the editor last wrote or
  processed — so an encode that lands after a paste changed the fragment
  but before its `hashchange` ran cannot overwrite the pasted link. Every
  `hashchange` (a bare or unrelated fragment included) supersedes a link
  still decoding, URL mirroring pauses while one decodes, and a decoded
  link is applied only if it is still the latest navigation and still in
  the address bar.

## Playback polish

- Transport: play/pause toggle, replay, seek bar with time readout,
  current-unit line （正在点亮：X · 入场/停留/退场）, fullscreen and immersive
  buttons. Immersive mode hides the panel; in immersive or fullscreen the
  cursor auto-hides after 2.5s idle.
- Shortcuts (ignored while typing in a control): `Space` play/pause,
  `←`/`→` seek ∓5s, `R` replay, `F` fullscreen, `H` immersive. Double-click
  the canvas toggles fullscreen.
- Loading overlay (brand + tagline + progress shimmer) shows on first load
  and whenever a rebuild takes >180ms.
- OS `prefers-reduced-motion` is OR-ed into the engine's reduced-motion
  flag alongside the config's low-motion toggle.

## Interface language (中文 / English)
- `src/app/i18n.ts` picks the language: a saved choice (`localStorage`
  `skyletter.lang`) wins, otherwise the browser's first preferred language
  (`zh`/`zh-*` → Chinese, anything else → English). Without a DOM (unit tests,
  render scripts) it is Chinese.
- `index.html` stays the Chinese source; `HTML_EN` in `src/app/strings.ts`
  maps each Chinese text node / `aria-label` / `title` / `placeholder` to
  English, and `applyStaticCopy` swaps them (keeping the originals, so
  switching back is exact). Copy built in TypeScript goes through
  `t(key, vars)` with the `MESSAGES` table. `tests/unit/i18n.test.ts` fails if
  index.html gains Chinese copy without a translation or the tables drift.
- The `EN` / `中文` button in the panel header switches in place (static copy,
  selects, theme cards, aspect buttons, status lines) and remembers the choice.
- Starter show (first visit, and Reset): Chinese gets the engine default
  「我想你了♡」; English gets "Miss you ♡" letter by letter
  (`starterShowConfig` in editorState.ts). Switching language swaps an
  untouched starter show for the other language's; edited text and shows
  opened from a link are never replaced.
- Text spanning several display buildings (per-word / whole / per-line,
  horizontal scroll) sits at one world height on every building
  (`src/engine/mapping/rows.ts`): rows count from each building's own top,
  so each building gets the row at the same height as the shortest one's
  centred row, and display heights are trimmed to whole row pitches so the
  rows line up exactly.
- Static text never puts a glyph across a street (`packWhole` in
  `src/engine/mapping/mapper.ts`): each display building takes as many
  whole glyphs as fit, over the run of neighbouring buildings closest to the
  facade centre; only text that cannot be packed that way flows across
  buildings as before. Horizontal scroll still passes glyphs through the
  gaps while they move.
- An untouched starter keeps following the language after a reload or
  Back/Forward: the editor tags the `#c=` it mirrors into the address bar
  in `history.state`, so a reload or a history step can tell its own
  fragment from an opened link.
- Play links carry no UI language: the recipient's browser decides. The
  poster uses the sender's UI language. Share links and the show itself are
  unchanged by the language.
- E2E specs run in a `zh-CN` browser by default (playwright.config.ts);
  `tests/e2e/i18n.spec.ts` covers the English UI with `locale: "en-US"`.

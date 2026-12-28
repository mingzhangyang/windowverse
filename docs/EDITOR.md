# Editor

## 写信首页（U24）

在首页输入正文，点「点亮这座城」再点「寄出」即可生成拆信链接。桌面键盘可以连续用两次 Ctrl / ⌘ + Enter。首次输入使用[鎏金水岸](WATERFRONT.md)和「想念」。城市和情绪均可跳过。寄出面板里的「收件人预览」在新标签打开同一条拆信链接，可验证静音、有声、直接阅读、落款和结尾。关掉预览并关闭面板，继续编辑原段落。

- [书信编辑器](../src/app/composer.ts)的桌面浮动面板和手机抽屉共用同一组控件。旋转屏幕只重新计算舞台尺寸。写信页可新增、移动、删除段落，选择重点、每页停留时间、动画及全信节奏。清空时长恢复自动编排，优先级见[导演说明](LETTER.md)。有段落一屏放不下或整封信是英文时，全信从右侧滑入，每页停留、进场和退场控件不起作用，界面会停用它们并说明原因，情绪卡片也换成滑入时的说明。
- [草稿状态](../src/app/composition.ts)保留完整书信、当前段落、面板和创作步骤。新信在本地使用单独的 `skyletter.composition.v1` 槽位。再次访问首页可点「继续草稿」，直接写新内容会替换此槽位。空段落可以刷新恢复，寄出前必须补全或删除。撤销和恢复历史只在当前页面生效。
- 有书信元数据的编辑链接直接进入段落编辑，修改保存在当前浏览历史条目中。刷新保留修改，原链接与首页草稿保持原样。寄出时重新生成编辑链接。草稿损坏时保留本地原件，存储受限时页面会提示。
- 空白首页铺满窗口，停在开场的一帧：镜头已经拉远，四栋楼的部分窗户刚暗下来，正文还没出现。横窗用 16:9 取景。竖窗（宽不大于高，或宽度不超过 520px）用 6:13 取景，和最长的手机一样长，这样各种手机都能看到完整的四栋楼。取景只影响首页，寄出的画幅由作者选择，默认仍是 16:9。位图规则见[渲染说明](RENDERING.md#canvas-sizing)。
  ![手机首页，左为 `?blueprints=0` 的天际线，右为现在的鎏金水岸](assets/home-waterfront-phone.jpg)

- 首页先显示同一帧的预渲染静态图（[竖](../src/app/landing-tall.webp)、[横](../src/app/landing-wide.webp)），三维画面准备好后在原位淡入。设备用不了三维舞台时一直显示静态图。浏览器只下载当前方向的那一张。两张图不进离线预缓存，收信人不会下载。改动鎏金水岸的画面后要运行 `node scripts/render-world-covers.mjs` 重新生成，[首页用例](../tests/e2e/home-waterfront.spec.ts)会比对静态图和实时画面是否重合。
- 静态图从第一次绘制就在，刷新时不会先闪出加载文字。[boot.js](../src/app/boot.js) 是放在样式前的同源小脚本，在首次绘制前判断这次打开的是不是空白首页（或还没写字的鎏金水岸回信），是就请求静态图。它不能写成内联脚本，内容安全策略会拦截。图片到达前显示一层取自静态图的渐变。其他页面仍用加载文字，但推迟 0.4 秒出现，加载快就看不到。
- 「回一封信」也在这里写：背景是来信的那座城，停在同一帧，输入框直接获得焦点。六座城在竖窗里都用 6:13 取景。左上角的站名回到自己的首页，「返回原信」回到来信。草稿规则见[回信与同款](#reply-and-copy-drafts)。
  ![桌面回信页，左为原来的经典编辑器，右为现在的写信页](assets/reply-page-desk.jpg)
  ![手机回信页，左为原来的经典编辑器，右为现在的写信页](assets/reply-page-phone.jpg)

- 「编辑同款」同样在这里打开，段落、重点、情绪、节奏、收件人、署名和城市都与来信相同。用经典编辑器做的演出除外：播放模式、预设和变速只有经典编辑器能改，所以仍在那里打开。
- `?classic` 打开经典编辑器，也可在首页进入。经典编辑器做的演出，编辑链接和同款也在那里打开。下文的 URL 自动同步、播放模式和草稿规则适用于经典编辑器。
- 新信从「鎏金水岸」开始，换主题会一起换成对应的城市（[六城联动](U30b.md)）。切到绘画主题会临时使用天际线，切回时恢复蓝图。手选「天际线」或其他经典布局会固定选择，再手选一座蓝图城市即可恢复联动。`?blueprints=0` 在当前页面恢复原来的天际线首页和新信，用于对照。

### 验收记录

[浏览器用例](../tests/e2e/u24-compose.spec.ts)从填入「想你 🌙」开始计时，到复制链接按钮可用为止。开发环境 Chromium 首次测得 1090 毫秒，共三次主要操作（填入、点亮、寄出）。自动填入不含真人思考和逐字输入时间。测试还覆盖合成输入事件、跨横竖屏、预览返回、刷新、旧草稿和高级选项。编辑时空段落会阻止寄出，提示包含段号。

离线测试使用已在线预览过的草稿。字体分片按需加载，首次离线输入未缓存的字符可能触发字体请求失败，字形可能与联网时不同。

真人约 15 秒目标待验证。请首次使用者从空白页写一句话并发起分享，记录首次输入至分享面板可用的时间、点击次数、停顿和误触。真机另测中文候选词确认、软键盘遮挡、旋转和跨设备拆信回信。

## Classic editor (M4)

The product UI that replaced the M0–M3 debug harness. Vanilla TypeScript +
CSS, no framework. `index.html` carries the markup and base stylesheet;
`src/app/immersiveStudio.css` refines the artwork-first editor chrome (U15);
`src/main.ts` is thin DOM wiring; everything testable lives in the DOM-free
state layer `src/app/editorState.ts`.

## Layout (U1)

- **Stage** (`#stageWrap`): centered aspect-preserving canvas, sized by
  `stageBox` from the available content box; the compact transport now lives
  below the stage. Immersive mode, fullscreen and the recipient view have no
  editor chrome reservation.
- **Header** (`#editorHeader`): brand, language, reset and share on desktop.
- **Panel** (`#panel`): 328px desktop sidebar with three exclusive panes
  (Write, Scene, Motion). Each contains a few primary controls and a closed
  advanced section. Original control IDs and state mapping are retained.
- **Mobile** (≤760px): four-entry dock (Write, Scene, Motion, Share), collapsed
  by default; opening a pane uses normal grid flow and one scrollable panel,
  rather than placing hidden controls offscreen. Re-tap the active entry,
  use the close handle or press Escape to collapse. The one share button is
  reparented at the breakpoint, never duplicated.
- `src/app/editorChrome.ts` owns pane visibility, focus return, responsive
  reparenting and ARIA state, without mutating EditorState or ShowConfig.
- Safe-area bottom padding and at least 44px touch targets remain requirements.

The Write pane includes an optional signature. Changing only the signature preserves the preview clock. It is included in autosaved drafts and shared configurations. New letters stop at the signature unless the author enables looping in Motion.

## Reply and copy drafts

The two recipient actions create separate history entries, each with its own random identifier. The tab stores input in `sessionStorage` under `skyletter.letter.v1.#reply=<id>` or `skyletter.letter.v1.#copy=<id>`. The entry holds the starting configuration. Both open the letter composer. A reply entry holds a new letter with only the filtered scenery and an empty paragraph, a copy entry the whole letter as its author wrote it. A copy of a show made in the classic editor goes back to that editor and holds the show. Keystrokes are saved before the preview debounce. Reload, Back followed by Forward, and reopening the action on the same letter entry recover the input. If session storage is unavailable, the current history entry holds the input for reload and Back/Forward.

The composer has Undo and Redo. In the classic editor, Reset returns to the starting show and supports Undo. Neither touches the drafts of the home page or the classic editor. These private draft addresses work only within their history entries. Use Send before closing the tab to keep a portable link. The normal editor rules below apply outside these drafts.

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
- Draft: `localStorage["skyletter.draft.v1"]` = `{version: 1, savedAt,
  state}` via `serializeDraft` / `parseDraft`. Parsing sanitizes field by
  field (unknown keys and wrong types dropped) and requires the result to
  still produce a valid config; anything corrupt parses to null and the
  caller falls back. An unreadable current draft pauses local autosave and
  shows a recovery notice. The editor URL still works. A pre-rename draft
  is removed only after a successful migration into an empty current slot. 「恢复默认」 clears the draft; for 6 s an 「已恢复默认 · 撤销」 toast can restore the previous state, config, address and draft (U6).
- URL: the applied config is encoded with the M0 codec and written with
  `history.replaceState` as `#c=...` (a sequence guard drops stale
  encodes). Refreshing or copying the address bar restores the exact show.
- Load priority: share link (`#c=`) > draft >
  defaults. A link that fails to decode shows a dismissible warning
  (`role="alert"`, click or Enter/Space/Escape) over the stage and falls
  back to draft/defaults.
- Links pasted into an already-open tab (hash-only navigation, also
  Back/Forward between them) are handled by `hashchange`: pending
  apply/draft/URL writes and any in-flight load are retired first (so a
  stale debounce can never rewrite the hash back), then the new show is
  decoded and applied in place, keeping the local quality choice. A
  corrupt pasted link warns and leaves the current show alone. Switching
  to or between recipient links (`#p=`, `#l=`) reloads the page, since the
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
  「我想你了♡」, scrolling; English gets "Miss you ♡", scrolling with
  proportional letters, and carries word units so that switching to 逐字 /
  逐词 lights Miss · you · ♡ whole (U7, `starterShowConfig` in editorState.ts).
- Under the message field one line explains English words: 「英文单词会整词点亮，
  超过 8 个字母的单词以烟花绽放。」 It shows (and describes the field) only in
  per-char and per-word, the modes where word units apply. A word the facade cannot hold is reported
  in the status note (`wordsToSky`). Switching language swaps an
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
  facade centre. If whole glyphs cannot fit, U16a switches the segment to
  per-character playback without shrinking or discarding it. Horizontal
  scroll still passes glyphs through the gaps while they move.
- An untouched starter keeps following the language after a reload or
  Back/Forward: the editor tags the `#c=` it mirrors into the address bar
  in `history.state`, so a reload or a history step can tell its own
  fragment from an opened link.
- Play links carry no UI language: the recipient's browser decides. The
  poster uses the sender's UI language. Share links and the show itself are
  unchanged by the language.
- E2E specs run in a `zh-CN` browser by default (playwright.config.ts);
  `tests/e2e/i18n.spec.ts` covers the English UI with `locale: "en-US"`.


## U2 creative choices

Theme buttons use six genuine engine-rendered 384×216 JPEG covers with
bilingual mood captions. `build/themeCovers.ts` renders them from a fixed
seed and embedded heart snapshot, serves the same generated covers in Vite
development, and emits fingerprinted assets in production. No image
generation, external URLs, user text, or runtime native dependency is needed.
All covers are included in the existing service-worker asset graph; each JPEG
is capped at 40 KiB.

Motion offers eight selectable preset cards; the original hidden preset
select remains the canonical control behind the existing state change event.
Custom effect triples are indicated without altering the base preset, and
reselecting a preset restores its default triple. One optional sample canvas
renders the selected triple with a standard heart, fixed scene, normalized
durations and the current theme; this is not a preview of the entire user's
show. It runs once at at most 15 fps, respects reduced motion (a still),
and cancels on hidden/offscreen pane, modal, tab visibility, immersive mode,
fullscreen, selection change, or explicit stop. The main player's position
and all persisted show data remain independent.

Scroll direction and segment separator appear only in the modes that use
them. Their values remain in EditorState when the controls are hidden.


## U5 finishing details

Chrome uses one token set in index.html, distinct from the six artwork palettes.
The obsolete fixed mobile sheet / peek rules are removed. Narrow portrait uses the
dock; short wide screens from 600px use the side panel (same DOM and state).
The visual viewport is consulted only for a focused compact editable field and a
contracted viewport, not pinch zoom. On a keyboard-sized viewport the editor can
scroll instead of squeezing the stage and fields into unusable rows.
Canvas dimensions are never animated by CSS. Pane visibility and focus update
synchronously; brief entry and feedback transitions are disabled under system
reduced motion, including the loading shimmer. Icons share a stroke family and
retain the existing accessible labels. Aspect buttons display the ratio with
a localized descriptive accessible name. See U5-PR-NOTES for acceptance gates.

## U6 chrome notes

- `#unitLine` (the lit unit and phase) is visually hidden: it stays in the DOM for tests and assistive tech, not as visible chrome. The transport is one 44 px row.
- The character count appears only from 450 code units.
- Keyboard shortcuts sit behind a 「键盘快捷键」 disclosure in Write, hidden on touch-only devices and phone widths.
- The header holds only a settings button (gear) and Send. The settings menu has the language switch (named in the other language: English / 中文) and Reset, which is undoable.

## U10 polish

- **Theme accent.** The chrome accent follows the show's theme (`src/app/chromeTheme.ts`): gold, neon cyan, moon blue, winter cool white, harbor amber, noir silver. One table sets `--accent`, `--on-accent`, `--accent-hover` and `--accent-wash`; every accent is ≥ 7:1 on the chrome surfaces and its button text ≥ 7:1 on it (unit-tested). The recipient page takes the accent of the letter's theme.
- **One stage frame.** Editor and framed recipient stage share `--stage-radius` (10 px) and `--stage-frame` (hairline ring + soft shadow); the stage sits on a backdrop tinted with the theme's horizon haze, and the canvas pre-paints with the theme's sky, so there is no seam between canvas and page. The frame drops where the stage meets the screen edge (phone dock layout, fullscreen, the U9 full bleed). The recipient's stage slot keeps padding so the shadow is never clipped.
- **Sound (optional).** The composer, classic transport and recipient player start muted. Choose Sound to enable Web Audio. The classic editor also supports **M**. The share sheet has separate ambience, city, light and music levels for preview and recording. Levels stay local to this page. Video remains silent unless you [include show audio](EXPORT.md#u25).

## U18d letter detail (字形精细度)

「更多设置」 has a 字形精细度 select: 经典（16×16）, 细腻（24×24）, the default, and 极细（32×32）. A larger matrix gives finer strokes on proportionally smaller windows, so the towers and the glyph keep their size. When the size changes, `configFromState` scales letter and line spacing with it (2 → 3 → 4 cells) and drops glyph snapshots, which belong to one matrix size. A share link with a size the editor does not offer (8, 48) keeps its typography untouched. The city stays the same: one seed builds the same skyline at every matrix size (docs/RENDERING.md).

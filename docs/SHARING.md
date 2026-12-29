# Sharing (M5, spec §11)

## Link format
Everything travels in the URL fragment (nothing is sent to a server):
- **Editor link**: `<origin><path>#c=<codec>` — opens the show in the editor (M4 behavior, unchanged).
- **Letter link** (default): `<origin><path>#l=<codec>` — waits for the recipient to open or read the letter.
- **Direct play**: `<origin><path>#p=<codec>` — keeps the original playback policy. All three variants carry the same payload.
- No other route is read. The app had no users before share-link v4, so the older `#p=<codec>&letter=1`, `#c=<codec>&play=1` and `#s=<codec>` forms were dropped together with the v2 `z.` decoder (owner decision, 2026-12-13).

### Codec (`src/sharing/codec/codec.ts`, `src/sharing/codec/binary.ts`)
Links are kept short so they don't look suspicious. The encoder builds every candidate below and ships the **shortest**; the decoder accepts all of them.

**v4 letter stream — `n.` (plain) / `m.` (deflate-raw)** — `binary.ts`, share-link v4
- The v3 stream below, read against a second frozen base: the letter a new author starts from, in 鎏金水岸 (with the text 「我想你了♡」 that letter is `n.AAA`). The field order puts what authors change first (text, title, mood and recipient, sender, seed, theme, snapshots; then the city, frame and weather), so a typical letter's masks are one or two bytes each.
- Appended fields, v4 only: `sender`, `replyWindow`, `finale` and the letter direction `skyLetter` (version, director and city versions, mood index, overrides; a recipient equal to the title is one flag bit), then `keepsake`, the words [hidden in a window](KEEPSAKES.md). A letter without them has the same link as before; an app cached from before the field existed cannot open a link that has them.
- Paragraphs (scene form 4) carry id and emphasis; the n-th paragraph's id `p<n>` costs nothing. A title that is the start of the text costs two bytes (the letter title is its first paragraph, capped at 80 code units).
- Paragraph text, sender and recipient pick UTF-8 or UTF-16 per string, whichever is shorter: Chinese costs two bytes a character instead of three.
- Before v4, every U23 letter fell back to the v2 JSON form (the classic field table had no letter fields), so a one-line letter was 319–351 characters.

**v3 numeric byte stream — `b.` (plain) / `d.` (deflate-raw)** — `binary.ts`
- Every setting is a number: a fixed, append-only field table; enumerated settings (theme, effects, preset, camera, weather, aspect…) are an index into a **frozen** list (unknown values fall back to a literal string); integers are varints; unit values are thousandths, speed hundredths; `textColor` is one 24-bit number.
- Header: a varint bitmask of fields that differ from the frozen base show, and one of base fields that are absent. The default show is `b.AAA`.
- Scenes: one string split by code point when every scene is a single character; otherwise a list. The title costs one byte when it equals the scene text (what the editor produces).
- Glyph snapshots: each char is an (offset, length) reference into the scene text; default metadata is one flag; cells are one byte each (16 levels, see below) at the end of the stream.
- The encoder decodes its own output and compares it with the expected config; anything neither v3 nor v4 can represent exactly (e.g. a non-integer seed, an unknown key) falls back to v1 `gz.`.
- v4 left v3 unchanged: still 34 fields, the same scene forms and title modes, so older clients keep reading every `b.`/`d.` link. Ties between v3 and v4 go to v3.
- Base64url is used rather than hex: it carries 6 bits per character, hex only 4 (hex would make links 1.5× longer).

**v2 JSON diff — `z.`**: removed. It was the form U23 letters fell back to before v4; no such links needed to keep opening.

**JSON fallback — `gz.` / `raw.`**: gzip'd (or plain) full ShowConfig JSON. Only produced for a config neither byte stream can carry exactly (e.g. a non-integer seed).

**Never edit the frozen base or reorder the field/enum tables** — old links would change meaning. Append only.

The v4 base, its field order and the director and layout tables were set again on 2026-12-28, before the app opened to the public, so that a first letter costs only its text: 「我想你了」 is 22 characters in 鎏金水岸 and 26–28 with any other theme. Links made before that day are not supported: some open with another city, some not at all. From the public opening on, the rule above holds without exception.

Glyph cells (v3 and v4) are quantized to 16 levels. The quantizer keeps the mapper's lit threshold (≤0.05 stays dark, anything brighter stays lit), so recipients light exactly the sender's windows; brightness error ≤ 1/30. (Tried and rejected: nibble packing and row-delta coding — both came out longer after deflate.)

## U23 versioned letters

See [Letter and director](LETTER.md) for the opt-in author document, classic client fallback, measured URLs and rollback check. The envelope flag is independent of the document version.

## Recipient play view
The recipient view (`src/app/playView.ts`) leaves the editor and its draft untouched.

- **U22a** — A letter opens on a static city with a single lit window. Focus starts on 「有一封信寄给你」. The recipient can start the show silently or with sound (when Web Audio is available). Only that explicit sound choice or the playback sound button starts audio. The player and message-specific font requests wait for playback.
- 「直接阅读」 opens a static, keyboard-accessible dialog containing the title, full text and signature. It works before playback, during the show (pauses it), and after a rendering failure. Escape or the close button returns to the previous view. Reading alone never starts the player.
- Direct play links autoplay silently. Either `prefers-reduced-motion` or the config's `lowMotion` starts these links paused. On a letter, both preferences still allow explicit playback with reduced motion or reading without animation.
- U4 letter chrome: a restrained header and a separate footer outside the measured canvas slot (desktop; phones and fullscreen use the U9 full bleed below); tap the stage to play/pause, replay, fullscreen, accessible progress, small branding + the show title (`document.title` becomes `<title> · 天际来信`).
- Direct links keep the existing early edit shortcut and retain the title after replay. Paused direct links reveal the title immediately. A corrupt link shows a full-screen recovery action.

### U22b · First pass and signature

Letter links use the U18a clock. The prologue wakes the city. The first entrance lights the letter, followed by the body. The climax starts halfway through the last hold, then the last exit and return form the afterglow. A scrolling strip uses the midpoint of its travel for the climax and up to one second at each edge for entrance and exit. These cues use actual schedule times, including per-scene overrides. No separate timer runs while paused or hidden.

- Skip works during the opening, including while paused. The range control supports pointer and keyboard seeking. During a drag, playback pauses and a preview at the end keeps the signature hidden until release. A paused show stays paused.
- At the first completed pass, the page title, accessible canvas label, sender (anonymous when omitted), replay, save and reply become available. Direct reading is always an explicit alternative. Anyone with the URL can decode it.
- New letters stop at the signature. Explicit loops keep playing without repeating the opening and retain the signature. Replay starts from the prologue, conceals the signature again and skips the waiting screen.
- Save renders a 1080 × 1350 PNG using the climax frame, headline, optional signature and a QR code for the letter when it fits. This leaves the playback position untouched. The QR code grants access to the entire letter.

### U22c · Reply and edit a copy

After the first reveal, 「回一封信 ✦」 opens an empty reply. 「编辑同款」 starts with the received letter, including its text, paragraphs, mood and signature. A show made in the classic editor opens there again, since only that editor has its settings. The static reader offers both choices without starting playback. Direct play links keep early access to both.

A reply is a new letter, written in the [composer](EDITOR.md) over the city of the one received. It keeps the seed, recognized city layout, building count, theme, lighting, weather, optional text color and supported aspect ratio. Mood, camera, type and timing start as in any new letter. On the envelope the reply arrives in, the lit window and its reflection move to the other pane of the tower. The reply has no original title, sender, scenes, glyph snapshots, custom separator or other playback settings. Its first message supplies its own title. A blank reply cannot be sent.

Each received history entry has a separate reply and copy. The editor uses a random tab-local draft address. Use Send to share a normal letter, direct play or editor URL. These URLs contain only the current show. 「返回原信」 goes back to the source. The site name opens the home page with its own draft. In the classic editor, 「我的草稿」 opens the draft kept there. See [editor storage](EDITOR.md) for the lifetime of each draft.

## Cross-device glyph determinism
### Bundled font (primary)
The site ships its own glyph font — **Noto Sans SC Bold** (SIL OFL 1.1, from `@fontsource/noto-sans-sc`), registered as `"SkyLetter Sans"` and first in the canvas font stack (`src/engine/glyph/bundledFont.ts`). Sender and recipient rasterize the same outlines, so glyphs it covers need **no snapshot** in the link.
- 101 unicode-range slices (~15.6k code points: common/GB2312 CJK, Latin, punctuation, ♡★☺…; ~24 KB per slice, 2.5 MB in all) under `dist/fonts/noto-sans-sc-700-<version>/`, with the OFL text as `LICENSE.txt`. A show downloads only the slices its text needs (`loadBundledGlyphs`, awaited in `engine.load` before rasterizing; bounded at 4 s).
- Outside `/assets/` on purpose: the service worker does not precache them at install; they are runtime-cached (stale-while-revalidate) once used, so a show seen online also plays offline. `_headers` marks `/fonts/*` immutable (the directory name carries the package version).
- The coverage table is generated: `node scripts/gen-bundled-font.mjs` writes `src/engine/glyph/bundledFontData.ts` (~11 KB gzip in the bundle). `vite.config.ts` copies the slices from `node_modules` and fails the build if the package version and the table disagree — rerun the script after bumping the package.
- All six blueprint cities ([WATERFRONT.md](WATERFRONT.md), [WINTER.md](WINTER.md), [HARBOR.md](HARBOR.md), [LAKESIDE.md](LAKESIDE.md), [NEON.md](NEON.md) and [NOIR.md](NOIR.md)) draw the towers' writing with a third font, **Fusion Pixel 12px Monospaced SC** (SIL OFL 1.1, from `@fontsource/fusion-pixel-12px-monospaced-sc`), under `dist/fonts/fusion-pixel-12px-monospaced-sc-400-<version>-<hash>/`. The package keeps all Han characters in one 729 KB file, so `scripts/slice-pixel-font.py` cuts it into 45 slices of 10–30 KB, committed under `assets/fonts/pixel/`, and writes the table. Only those shows request it, links never depend on it, and its table lives in their own chunk.
- The share sheet freezes what the stage actually drew (`engine.drawnGlyph(g)`, recorded per load): it skips a snapshot only for glyphs the stage drew from the loaded bundled font — one code point the font covers, with `document.fonts.check` true **at rasterization time**. A glyph drawn while its slice was missing (offline, slow network, the 4 s timeout) keeps the stage's own matrix in the link even if the slice finished loading afterwards, so recipient, poster and frame export match the stage.
- Privacy note: the show text still never leaves the device, but the *slice* requests do reach the (same-origin) server, so its logs could show which ~100–200-character slices a show needed — a coarse hint, not the text.
- Caveat: browsers anti-alias the same outline slightly differently; after 4× supersampling and the threshold curve this can at most flip a faint edge cell. Snapshots remain the exact mechanism for everything else.

### Letter serif (U10)
The letter's title — recipient header, send sheet, poster headline — is set in **Noto Serif SC 500** (SIL OFL 1.1, from `@fontsource/noto-serif-sc`), registered as `"SkyLetter Serif"` (`src/app/letterFont.ts`), so it reads the same on every platform instead of Times / SimSun / Songti.
- Same machinery as the stage font: `scripts/gen-bundled-font.mjs` also writes `src/app/letterFontData.ts`; `vite.config.ts` ships the slices to `dist/fonts/noto-serif-sc-500-<version>/` with the OFL text and checks the version.
- A subset, on demand: all faces are registered with their unicode ranges, and the browser downloads only the slices holding characters the title uses — typically 2–4 slices (~20–50 KB each) for a Chinese title, the one Latin slice for an English one. `letterFontFiles(text)` predicts exactly those files (overlapping slices resolve to the face registered last, as browsers do); the e2e test compares it with the real requests.
- Emoji are cut out of the serif's ranges, so they keep the platform's colour emoji. `font-display: swap`: local serifs display while slices load. A page opened offline uses the system serif stack until an online font request registers the faces. This affects titles and signatures only. The stage uses its own glyphs. The poster awaits the slices (`loadLetterFont`, ≤3 s) before drawing.

### Glyph snapshots (fallback)
Glyphs outside the bundled font (emoji, rare CJK) — or any glyph whose slice did not load — travel as **serialized glyph snapshots** (`ShowConfig.glyphSnapshots`, M1 machinery): one rasterization per distinct grapheme, produced by the same canvas glyph source the engine prefers. On load, the engine consults the snapshots **before** any local glyph source, so the recipient sees the sender's exact glyphs regardless of installed fonts. Snapshots an incoming link already carries are kept when re-sharing.

Wire packing (codec layer): in `n.`/`m.`/`b.`/`d.` links, snapshot cells are binary, quantized to 16 levels (see Codec above). The `gz.`/`raw.` fallback carries them as base64url `data64` (one byte per cell); a raw `data` array is also accepted on decode. Either way decoding restores the canonical `data: number[]` before validation. Editing the text in the editor drops the snapshots (they described the shared text); unrelated edits keep them.

### Length guard (never silent)
`buildShareLinks` measures the **letter URL** (as long as the play URL): if it would exceed **2000 characters** with snapshots, the snapshot is omitted and the share sheet shows 「链接过长，已省略字形快照，不同设备字体可能略有差异」. Play URL lengths on `https://skyletter.orangely.xyz` (Node canvas glyph source: Latin text rendered with a real anti-aliased font, CJK with the embedded fallback, so real CJK fonts in a browser come out somewhat longer):

| show | v1 `gz.` + `&play=1` | v2 `z.` | v3 `b.`/`d.` |
| --- | --- | --- | --- |
| default 我想你了♡, with snapshots | 1715 | 571 | 495 |
| 生日快乐, with snapshots | 1426 | 492 | 420 |
| "Happy birthday to you", with snapshots | 1894 | 670 | 582 |
| default show, no snapshots | 664 | 42 | 39 |
| 生日快乐 + ten changed settings, no snapshots | — | ~430 | 100 |

With the bundled font, links carry snapshots only for uncovered characters. The table above and the U18d figures were measured before U23; the default homepage now writes versioned letters. Letter URLs before and after share-link v4, with seed 20261129. The browser column types the text into the homepage composer in headless Chromium and reads the share sheet. The Node column uses `buildLetterLinks`, with the bundled font covering everything except astral emoji, which travel as `EmbeddedGlyphSource` snapshots.

| letter | before (`#p=z.…&letter=1`) | v4 (`#l=n.…` / `m.…`) |
| --- | ---: | ---: |
| 今晚月色很美，想你了。 (browser) | 351 | 75 |
| 106-character paragraph (browser) | 673 | 315 |
| default 我想你了♡ (Node) | 319 | 39 |
| 今晚月色很美，想你了。, sender 小北, recipient 小南 (Node) | 381 | 98 |
| 北京今天下雪了。／突然想起那年冬天。／我想你了。, last emphasised (Node) | 416 | 111 |
| the same three paragraphs, custom theme, weather, ink, 9:16, camera, timings, signature (Node) | 688 | 162 |
| Hi 🌙／晚安♡, one emoji snapshot (Node) | 457 | 156 |
| "Happy birthday, Sam!"／"Wish you all the best.", sender Alex (Node) | 340 | 119 |
| five paragraphs, ~120 characters (Node) | 739 | 372 |

The origin `https://skyletter.orangely.xyz/` is 31 of those characters. What remains is mostly the text itself, at about 2.7 characters per Chinese character (two UTF-16 bytes in base64url). The next step would be a frequency-ranked character table (two characters each), which costs bundle bytes the first-load budget does not have.

**Compatibility.** The app had no users before share-link v4, so nothing older is read. Clients from before v4 cannot open `#l=` or `n.`/`m.` links; the v4 decoder shipped one release before the encoder (#79, then #74), so a rollback by one release still opens them (see [sharing and rollback](LETTER.md#分享和回滚)).

## QR code
`src/sharing/qr/qr.ts` is a vendored, dependency-free QR encoder (byte mode, ECC level M, automatic version 1–40, penalty-scored mask selection). The level-M RS block table and alignment positions are QR-spec data transcribed from qrcode-generator 1.4.4 (MIT, Kazuhiko Arase) with attribution in the file header. Verification: structural tests (finder/timing/format-info BCH/version-info BCH), zero-syndrome checks on every RS block, and an authoring-time independent decode of rendered codes with jsQR — including the full-length 1707-char default play link (version 34), which decoded byte-exact. If a link ever exceeds V40-M capacity, the share sheet hides the QR and says so (「链接过长，二维码不可用，请复制链接分享」).

## Poster
「保存海报」 composes the fixed stage capture shown at the top of the Send dialog into 1080×1350 (4:5) or 1080×1080 (1:1). A restrained gallery preserves the complete original aspect instead of cropping it; the first-line headline, tagline, brand, public site host and optional white recipient QR card are laid out below. Layout is pure and unit-tested for bounds/overlaps; export is PNG via canvas.toBlob. iPhone and iPad save it through the system share sheet, other devices download it ([EXPORT.md](EXPORT.md)).

## Meta / OG
`index.html` carries static OG/Twitter meta (title/description/theme-color) with `og:image` → `/og-image.jpg` (plus `og:image:type/width/height/alt`), a branded 1200×630 JPEG (q85, ~76 KB — CI fails the build above 200 KiB) generated from a real engine frame by `scripts/render-m5.mjs` and committed under `public/` (Vite copies it to the dist root). Crawlers need absolute URLs: `vite.config.ts` rewrites both image tags to absolute URLs on the production origin (`https://skyletter.orangely.xyz`, overridable with `SITE_URL`) and adds `og:url` plus `<link rel="canonical">`, as the preferred host for search engines. Canonical is a signal, not an exclusion: the `*.pages.dev` host is also kept out with `X-Robots-Tag: noindex` (`public/_headers`) and a 301 redirect (docs/DEPLOY.md). `robots.txt` and `sitemap.xml` are generated at build time from the same origin.


## U4 — send a letter

The Send dialog defaults to a letter. Copy and system share use the selected
letter, direct play or editor URL. Recipient preview follows the selected
recipient mode and uses the letter for editable copies. The on-screen and
poster QR codes always open a letter.
No account, delivery receipt, server posting or access restriction is added.
The original link/snapshot length warning and QR fallback remain.

Current stage pixels are captured once when link generation completes.
That same canvas is the preview and poster source and is released on close;
current-frame image and recording exports retain their existing semantics.
Posters keep the entire frame and contain the public host, not the encoded
message in the footer. Maximum-version QR has room for two physical pixels
per module including the quiet zone; if no QR is encodable the text uses
the full available width and no empty QR card is printed.

Direct links retain autoplay and reduced-motion paused startup. A dedicated
measured stage slot keeps header/footer outside the artwork, including
portrait screens and fullscreen. The edit CTA retains the exact payload;
a render failure shows a friendly error. All original routes and codecs
remain compatible.


## U9 full bleed (phones and fullscreen)

On phones, tablets and short landscape screens
(`(max-width: 760px), (max-height: 500px), (pointer: coarse)`) and in native
fullscreen everywhere, the recipient letter fills the screen
(`body.play-bleed`, `src/app/fullBleed.ts`):

- **The composition is the sender's.** `#stage` keeps the show's aspect and
  is rendered exactly as before (same pixels as the editor, the poster and
  frame export); nothing in the city or the text moves.
- **Sky up, water down.** `#playBleed`, a 1× canvas behind the stage, is
  repainted after every stage frame (`engine.afterRender`): the stage's top
  edge continues upward and its bottom edge downward, melting within a short
  distance into one averaged colour (no streaks from stars or reflections),
  deepening toward the screen edges, with seeded stars in the extended sky.
  Landscape side margins continue the side edges and fall into shadow.
  No pixel read-back; a few tiny down-samples and stretched blits per frame.
- **A painting is painted further.** Stretched colour beside brushwork shows
  as a ruled line, so in 夜色油画 and 星月夜 the picture itself goes on over
  the whole screen (`Painting.reaches` / `surround`,
  [PAINTINGS.md](PAINTINGS.md#画框以外)). `#playBleed` then has the stage's
  pixel density, at most 4.3 million pixels. The stretched edges stand in
  until that part is painted, and stay if the worker cannot run.
  `data-edges` on the canvas says which of the two is shown. The editor's
  phone preview does the same.
- **Chrome over sky and water, never over text.** The header overlays the
  top with a soft scrim; the controls float in a translucent, blurred bar
  above the safe area. `engine.textExtent()` gives the vertical band that
  ever carries text in this show (facade windows, scroll facades, firework
  words incl. pages), proportional to the canvas height.
  `fullBleedLayout()` picks the largest stage that stays fully on screen
  with the header only above that band and the controls only below it
  (plus a 4% camera margin), centred between the two. A width-bound letter
  (16:9 on a portrait phone) is enlarged, up to 2×, when its text is
  narrower than the frame: `textExtent()` also gives the text's horizontal
  span, which stays on screen with the camera margin and 5% (≥16 px) side
  padding; only text-free outer buildings run off the sides, never the top
  or bottom. The enlarged stage is centred on its text as far as it can
  while still covering both screen edges. The pixels are still the
  sender's — the stage is only scaled and positioned. Its backing store is
  capped at 1.5× the actual pixels of the unenlarged stage and never above
  the global canvas ceiling (`MAX_CANVAS_PIXELS`) (`enlargedPixelBudget`), so the cost
  stays close to U9; on phones each window still gets more device pixels
  than before, on a high-DPR tablet already at the ceiling the pixel count
  stays the same. If the measured bars
  cannot leave a readable stage, the recipient switches to a scrollable
  three-row layout (title, artwork, controls) until the viewport can fit
  full bleed again.
- **Ending scene.** Fullscreen now takes the header with it, so the U6
  reveal (title fades in, 「回一封信」 turns primary) happens in fullscreen
  as on the page. Tapping the extended sky or water plays/pauses like the
  stage.
- Desktop windows keep the framed stage (U10 polishes that frame).

## U5 finishing details

The send surface retains U4's exact recipient link and fixed capture. Narrow
export rows stack without compressing the QR code; integer-module width and the
copy-only fallback are unchanged. Closing returns the capture and QR backing
stores to 1×1; the temporary poster canvas is released after Blob creation.
A brief entry transition is used; closing is synchronous so focus, inertness
and recorder cleanup are not delayed. Recipient titles wrap rather than truncate,
and corrupt-link errors focus the recovery action. No link schema, poster geometry,
recording format or delivery backend changes.

## U6 send sheet

- The link field and 「复制链接」 share one row; the raw URL is muted.
- On touch devices (`(hover: none) and (pointer: coarse)`) with `navigator.share`, 「系统分享…」 is the primary, full-width action above the link row (`#shareSheet.native-first`), and the QR is folded behind 「显示二维码」 (`#qrToggle`, `aria-expanded`): the phone that would scan it is the one in hand. Desktop keeps the QR open and Copy primary.

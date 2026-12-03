# Sharing (M5, spec §11)

## Link format
Everything travels in the URL fragment (nothing is sent to a server):
- **Editor link**: `<origin><path>#c=<codec>` — opens the show in the editor (M4 behavior, unchanged).
- **Play link**: `<origin><path>#c=<codec>&play=1` — opens the recipient play view.
- The legacy `#s=<codec>` fragment is still accepted on read (both modes).

`<codec>` is the M0 codec (gzip + base64url, `raw.` fallback) over the ShowConfig JSON.

## Recipient play view
Boots when the route carries the play flag (`src/app/playView.ts`):
- No editor panel; the show autoplays immediately (there is no audio, so no muted-autoplay constraint applies).
- `prefers-reduced-motion` (or the config's own `lowMotion`) starts it **paused** behind a big play button.
- Minimal chrome: tap the stage to play/pause, replay, fullscreen, a progress hairline, small branding + the show title (`document.title` becomes `<title> · 天际来信`).
- CTA 「我也来点亮一座城 ✦」 reopens the **same** config in the editor (strips the play flag, keeps the payload — including its glyph snapshots).
- A corrupt/incomplete payload lands on a friendly full-screen error with a button into a fresh editor — never a blank page.

## Cross-device glyph determinism
Share links created in the editor embed **serialized glyph snapshots** (`ShowConfig.glyphSnapshots`, M1 machinery): one rasterization per distinct grapheme, produced by the same canvas glyph source the engine prefers. On load, the engine consults the snapshots **before** any local glyph source, so the recipient sees the sender's exact glyphs regardless of installed fonts.

Wire packing (codec layer): snapshot cell data is quantized to one byte per cell (max error 1/510) and base64url-packed as `data64`; decoding restores the canonical `data: number[]` before validation. A raw `data` array is also accepted on decode. Links without snapshots (all M0–M4 links) decode exactly as before. Editing the text in the editor drops the snapshots (they described the shared text); unrelated edits keep them.

### Length guard (never silent)
`buildShareLinks` measures the **play URL**: if it would exceed **2000 characters** with snapshots, the snapshot is omitted and the share sheet shows 「链接过长，已省略字形快照，不同设备字体可能略有差异」. Measured on `https://windowverse.pages.dev` — the pre-rename origin; production `https://skyletter.orangely.xyz` is one character longer — with the canvas glyph source (the browser path):

| show | play URL | snapshot |
| --- | --- | --- |
| default 我想你了♡ (5 unique) | 1714 | included |
| 生日快乐 (4 unique) | 1425 | included |
| "Happy birthday to you" (12 unique) | 1893 | included |
| 27-unique-char CN scroll text | 882 | **omitted by the guard** (would exceed 2000) |

## QR code
`src/sharing/qr/qr.ts` is a vendored, dependency-free QR encoder (byte mode, ECC level M, automatic version 1–40, penalty-scored mask selection). The level-M RS block table and alignment positions are QR-spec data transcribed from qrcode-generator 1.4.4 (MIT, Kazuhiko Arase) with attribution in the file header. Verification: structural tests (finder/timing/format-info BCH/version-info BCH), zero-syndrome checks on every RS block, and an authoring-time independent decode of rendered codes with jsQR — including the full-length 1707-char default play link (version 34), which decoded byte-exact. If a link ever exceeds V40-M capacity, the share sheet hides the QR and says so (「链接过长，二维码不可用，请复制链接分享」).

## Poster
「保存海报」 composes the **current stage frame** into 1080×1350 (4:5) or 1080×1080 (1:1): frame cover-cropped on top, then the show text's first line (serif), the tagline, the brand, and a white QR card (play link) with 「扫码看灯光秀」. Layout is a pure function (`src/sharing/poster.ts`, unit-tested for bounds/overlaps); export is a PNG download via `canvas.toBlob`.

## Meta / OG
`index.html` carries static OG/Twitter meta (title/description/theme-color) with `og:image` → `/og-image.jpg` (plus `og:image:type/width/height/alt`), a branded 1200×630 JPEG (q85, ~76 KB — CI fails the build above 200 KiB) generated from a real engine frame by `scripts/render-m5.mjs` and committed under `public/` (Vite copies it to the dist root). Crawlers need absolute URLs: `vite.config.ts` rewrites both image tags to absolute URLs on the production origin (`https://skyletter.orangely.xyz`, overridable with `SITE_URL`) and adds `og:url` plus `<link rel="canonical">`, as the preferred host for search engines. Canonical is a signal, not an exclusion: the `*.pages.dev` host is also kept out with `X-Robots-Tag: noindex` (`public/_headers`) and a 301 redirect (docs/DEPLOY.md). `robots.txt` and `sitemap.xml` are generated at build time from the same origin.

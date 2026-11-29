# M0 PR Notes — WindowVerse · 天际来信

## Repo status (updated 2026-11-29)
- GitHub repo `mingzhangyang/windowverse` now EXISTS and is confirmed EMPTY (GitHub 409 "Git Repository is empty", PR list []). Muse's GitHub App can access it.
- This work was done locally only, on branch `m0-foundation`. NOT pushed.
- Parent bootstrap plan: README-only initial commit on `main` first (empty-repo bootstrap), then push `m0-foundation`, then open PR #1.

## Scope (M0 only, spec §17 M0 + §18)
Project skeleton, ShowConfig v1 spec, glyph readability validation, facade window mapping + fallback, glow-perf smoke, test framework, docs. No M1–M7 features beyond M0 verification needs. Morph transition is a documented stub (shared-lit count helper) for M2.

## File map
- Skeleton: package.json, tsconfig.json (strict), vite.config.ts, vitest.config.ts, playwright.config.ts, .gitignore, README.md, index.html
- Docs: docs/ARCHITECTURE.md, docs/SHOW-CONFIG.md, docs/ROADMAP.md (M0 checked, M1–M7 open), docs/RENDERING.md
- src/engine/config/showConfig.ts — ShowConfig types, createDefaultShowConfig() (§19 demo: 我想你了+♡ scenes, midnight-gold, per-char), validateShowConfig() strict limits, migrateShowConfig() stub
- src/engine/glyph/glyph.ts — Intl.Segmenter grapheme segmentation, EmbeddedGlyphSource (hand bitmaps 我/想/你/了/A/♡/★/☺ at 16×16, scaled to 8/16/24/32/48), CanvasGlyphSource (browser canvas + sampling, embedded fallback), patterns ♡★☺
- src/engine/city/city.ts — mulberry32 seeded RNG (FNV-1a seed hash, documented), CityGenerator (8 building types, display buildings forced ≥300px tall so ≥16 window rows)
- src/engine/mapping/mapper.ts — FacadeMapper: sequential logical columns across display buildings (gaps preserved — placements only reference real building cols/rows), centering, insufficient-area fallback (per-char/paginate/scroll) with reason, never silently shrinks
- src/engine/animation/timeline.ts — Enter/Hold/Exit phaseAt(), easing, deterministic renderAt semantics, morphSharedCount stub
- src/engine/renderer/renderer.ts — Canvas 2D layered renderer (cached sky/moon/skyline static layer, display buildings, ambient windows, text windows via pre-rendered glow sprite — no per-window shadowBlur), mirrored alpha-attenuated water reflection using same lit map, pure computeFrame() for tests/bench, CityLightEngine interface
- src/sharing/codec/codec.ts — base64url encode (CompressionStream gzip when available, `gz.` prefix; plain `raw.` fallback), decode+validate, 20,000-byte decoded guard, 30,000-char encoded guard
- src/app/player.ts + src/main.ts — minimal preview harness (canvas, text input, play/pause/replay, share button → /#s=..., player mode on fragment); NOT the M4 editor
- tests/unit/m0.test.ts (15 tests), tests/unit/bench.test.ts (1 bench test), tests/e2e/smoke.spec.ts (Playwright config + smoke spec, run optional)
- scripts/bench.mjs — segmentation smoke bench

## Commands run + real outputs
- `npm install` — added 47 packages in 22s
- `npm run typecheck` (also `lint` = tsc --noEmit) — PASS, exit 0
- `npm test` — Test Files 2 passed (2), Tests 16 passed (16)
  - Glyph occupancy (16×16): 我 29.3%, 想 37.5%, 你 26.6%, 了 13.7%, A 17.2%, ♡ 37.1% — all in readable 5–85% band, none empty/full
- `npm run build` — PASS: dist/index.html 1.23 kB (gzip 0.83 kB), dist/assets/index-*.js 13.27 kB (gzip 5.13 kB) — well under 150 KiB gzip budget
- Bench (vitest bench test, seed 42, 18 buildings, 2859 windows): rasterize+map+computeFrame ×100 = 33.0 ms total, avg 0.33 ms/frame, lit=75 windows for 我
- `node scripts/bench.mjs` — Intl.Segmenter ×10,000 on "我想你了♡": 157.0 ms total, 50,000 graphemes

## Visual check status
- Preview server verified serving HTTP 200 locally (vite preview on 127.0.0.1:5173).
- Screenshot: NOT obtained — `npx playwright install chromium` failed in this VM ("Failed to download Chrome for Testing 159.0.8154.6 (playwright chromium v1255), Download failure, code=1") and no system chromium/firefox exists on the VM. So `m0-preview.png` does NOT exist and the frame forming 我 has NOT been visually verified here. This is a known limitation for MZ/parent to verify in a real browser (run `npm run dev`, default demo auto-plays 我→想→你→了→♡). Playwright e2e likewise not run for the same reason.

## Known limitations
- Embedded glyph bitmaps are hand-drawn verification silhouettes, not production font data; real Chinese font rasterization (CanvasGlyphSource) needs browser verification + a deterministic font/glyph snapshot strategy in M1/M5.
- Renderer regenerates city+glyphs per frame in the harness (M0 simplicity); caching belongs to M1.
- Only Midnight Gold is wired; other 5 themes are type-level only.
- Short-link Worker+D1, PNG/GIF/video export, full editor: not in M0 (M4–M6).
- Playwright e2e not run as part of unit suite.

## Next steps (M1)
Cache city/glyph/mapping per config, wire CanvasGlyphSource with loaded-font detection, expand building rendering/materials, DPR cap + visibility pause, visual regression screenshots with fixed seed/time.

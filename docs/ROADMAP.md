# Roadmap
- [x] M0 Architecture & tech validation — skeleton, ShowConfig v1, glyph readability (embedded 16×16), window mapping + fallback, glow perf smoke, test framework. Acceptance: tests pass, build passes, bench recorded, default demo renders 我→想→你→了→♡ (visual check status in M0-PR-NOTES.md).
- [x] M1 Core city renderer — full building model (materials/facades/roofs/antennas, §4.1), 4 layout modes + auto recommendation (§4.3), 8-layer parallax scene with static/structure caches (§4.2), CanvasGlyphSource as primary browser path with font detection + fallback and serializable glyph snapshots (§5.1), engine load-once caching + DPR cap + visibility pause + adaptive quality (§14), seeded ambient window life, headless PNG visual verification via @napi-rs/canvas (我 and ♡ frames inspected — glyphs complete on one hero facade, reflections synced). Acceptance: 39/39 tests pass (16 M0 + 23 M1), build gzip 12.06 KiB, details in M1-PR-NOTES.md.
- [ ] M2 Animation & playback engine
- [ ] M3 Visual art upgrade (6 themes, weather, camera)
- [ ] M4 Editor & mobile
- [ ] M5 Sharing system (short links optional Worker+D1)
- [ ] M6 Export & release (PNG/GIF/video, PWA)
- [ ] M7 Creative extensions (multi-scene timeline, SDK)

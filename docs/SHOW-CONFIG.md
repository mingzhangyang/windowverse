# ShowConfig v1
Fields: schemaVersion, rendererVersion, glyphVersion, seed, title, scenes[{text,durationMs?}], theme, city{layout,buildingCount}, typography{matrixSize,letterSpacing,lineSpacing}, lighting{brightness,glow,ambient}, weather{kind,intensity}, camera{mode}, playback{mode,loop,enterMs,holdMs,exitMs}, aspectRatio.
Limits: text total ≤500, scenes ≤32, matrix ≤48, buildings ≤64, title ≤80. Validation rejects unsafe/oversize. Migration: `migrateShowConfig` stub — unknown versions return default (M0); real migrations in M5.
Modes: per-char, whole, per-word, per-line, scroll.

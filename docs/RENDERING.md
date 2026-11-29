# Rendering (draft, M0)
Layers: 1 sky/celestial 2 distant skyline 3 mid buildings 4 display buildings 5 foreground/street (M3) 6 water/reflection 7 atmosphere/particles (M3) 8 post glow.
Glow: pre-rendered radial sprite drawn with drawImage; NO per-window shadowBlur in hot loop.
Static layer cached to offscreen canvas (sky+moon+skyline), invalidated on resize/theme.
Reflection: same frame lit-map, mirrored geometry, alpha attenuation, vertical squash.
Perf budgets: desktop 60fps, mobile 30fps target; ≤150KiB gzip initial JS goal (M6 verification); cap DPR; pause on hidden tab (M1).

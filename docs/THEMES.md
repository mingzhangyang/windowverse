# Themes (§9)

A theme is a **complete configuration**, not a color swap: sky + celestial,
building-material treatment, window palettes, water, weather default,
camera default, default animation preset, and post processing. All six
themes run on the same engine; switching a theme only changes data in
`src/engine/themes/themes.ts` (plus cache invalidation keyed by theme id
in the renderer — static/structure caches rebuild once per switch, glow
sprites are bounded and shared).

## The eight themes

| Theme | Sky | Text | Ambient | Water (band / refl / squash) | Weather default | Camera default | Preset | Post (bloom / vig / grain) |
|---|---|---|---|---|---|---|---|---|
| `midnight-gold` 午夜鎏金 | deep-night, small crescent moon | `#ffe9b0` warm gold | warm palette ×1.0 | 0.22 / 0.42 / 0.55 | clear | slow-zoom-out ×1.0 | romantic-letter | 0.80 / 0.35 / 0.05 |
| `neon-future` 未来霓虹 | midnight purple, no moon | `#7df9ff` cyan | neon palette (cyan/magenta/green) ×0.8 | 0.24 / 0.52 / 0.60 | light-rain 0.6 | push-in ×0.8 | future-pulse | 1.25 / 0.45 / 0.08 |
| `moonlit-city` 月下之城 | midnight silver, **large moon** (r×1.5, phase 0.3), thin clouds | `#eef2ff` silver-white | cool desaturated ×0.7 | 0.22 / 0.46 / 0.55 | fog 0.3 | rise ×0.6 | silent-memorial | 0.60 / 0.40 / 0.06 |
| `winter-letter` 雪夜来信 | **dusk** (rose horizon `#57404a`), small moon | `#ffd9a0` hearth warm | warm residential ×1.15 | 0.24 / 0.40 / 0.50 | **snow 0.8** | slow-zoom-out ×0.7 | poetic-night | 0.75 / 0.38 / 0.05 |
| `harbor-lights` 海港灯火 | deep-night, moon left | `#ffdf9e` harbor gold | mixed warm/blue/pink ×1.0 | **0.34 / 0.60 / 0.62** | clear | pan ×0.8 | city-awakens | 0.95 / 0.30 / 0.04 |
| `minimal-noir` 极简黑夜 | pure black, no moon/clouds | `#ffffff` white | grey ×0.45 | 0.18 / 0.30 / 0.50 | clear | fixed | silent-memorial | 0.35 / 0.55 / 0.03 |
| `painted-night` 夜色油画 | **teal dusk**, brushwork + gold flecks, no moon | `#ffd27a` lamp gold | amber ×1.1 | 0.26 / 0.54 / 0.50 (wet cobblestones) | clear | pan ×0.6 | starlight-blessing | 0.92 / 0.42 / 0.06 |
| `starry-night` 星月夜 | **cobalt swirl**, two spirals, haloed stars, crescent moon | `#ffe27a` star gold | gold/amber ×1.05 | 0.24 / 0.60 / 0.62 (river) | clear | slow-zoom-out ×0.6 | poetic-night | 0.95 / 0.36 / 0.05 |

Distinctness is structural, not just hue: noir flattens buildings to
silhouettes (`silhouette: true` — facade gradients, mullions and sheen are
skipped; windows only), harbor widens the water band to 0.34 of the frame
with the richest reflections, winter is the only dusk sky, moonlit has the
only featured moon, neon is the only rain-default theme with a neon
ambient palette.

## How a theme maps to engine parameters

| Theme field | Consumed by |
|---|---|
| `sky.{variant,top,upper,horizon,bottom}` | static layer gradient (4 stops) |
| `stars.{count,maxAlpha}` | static layer starfield (seeded positions and per-star alpha, baked into the static cache) |
| `moon.{visible,x,y,radius,color,haloAlpha,phase}` | static layer moon: halo radial, disc, one surface spot, phase shadow **clipped to the disc** |
| `clouds.{count,alpha,tint}` | dynamic pass: 3 pre-rendered tinted sprites (192/256/320 px), seeded drift; drawn with 3-arg `drawImage` |
| `haze.{rgb,alpha}` | static layer horizon light-pollution band |
| `farSkyline` | static layer far-silhouette color |
| `water.{top,bottom,band,reflectionAlpha,squash}` | static water gradient; scene horizon = `H × (1 − band)`; reflection strength = `reflectionAlpha / 0.5` relative to the calibrated mid value; `squash` = vertical reflection scale |
| `materials.{glass,concrete,metal}.{top,bottom,glass,overlay}` | structure layer per-material facade gradient, unlit glass tint, mullion/banding overlay tint |
| `silhouette` | structure layer: flat near-black bodies, no glass/sheen/banding; dynamic: no glass sheen on lit windows |
| `textColor` | engine text color (see precedence below) |
| `ambientPalette` / `ambientScale` | `computeFrame` remaps the city's seeded ambient colors through the palette and scales ambient brightness |
| `glowColor` | post-glow radial behind the display facade |
| `aviationColor` | obstruction-light blink color |
| `weather` | effective weather when the config's weather is `auto` |
| `camera.{mode,amount}` | effective camera when the config's camera mode is `auto` |
| `preset` | harness adopts it on theme switch; engine uses it for the text-color precedence rule |
| `post.{bloom,vignette,grain}` | bloom = `post.bloom × (0.35 + 0.65 × lighting.glow)` at render; vignette/grain are cached full-screen overlays (quality 0 only) |
| `foreground.{fill,shore}` | foreground shore band + silhouette fill |

## Text color precedence (§9 vs §7.4)

The theme's `textColor` wins, **unless** the user deliberately picked an
animation preset that is neither the theme's own default nor the factory
default (`romantic-letter`) — that deliberate choice keeps its M2 preset
colorway. This keeps "switch theme → text recolors" true for share
configs and the harness, while preserving M2's preset-colorway behavior
for explicit preset picks.

## Config resolution

`ShowConfig.theme` selects the theme; `weather.kind: "auto"` (the
default) and `camera.mode: "auto"` defer to the theme's defaults. An
explicit weather kind always wins, including `{kind: "clear", intensity: 0}`.
The §19 default show uses `camera.mode: "auto"`, resolving to midnight-gold's
slow-zoom-out, so the demo still ends on a slow pull-out as specified.
Explicit camera modes remain unchanged when switching themes.


## U3 art direction

The six existing themes retain their IDs, default effects, text colors,
water band/squash, weather kinds, and camera modes. Their new art profiles
describe scene finishing, not user-facing parameters.

| Theme | Direction |
| --- | --- |
| Midnight Gold | Ink-blue night, restrained champagne-lit horizon, warm distant lights |
| Neon Future | Plum-indigo depth, cool cyan edges, restrained ambient accent palette |
| Moonlit City | Silver-blue aerial perspective, softly modelled moon, quiet water |
| Winter Letter | Slate and mauve dusk, warm sparse lamps, soft snow atmosphere |
| Harbor Lights | Deep petroleum blue and teal, broad water with broken reflections |
| Minimal Noir | Near-monochrome skyline, almost no decorative lamps or surface detail |

Distant architecture and detailing scale by aspect/height, rather than
fixed screen pixels, and are independently seeded. Art direction applies
to the editor, recipient, export, preview canvas and generated theme
covers through the common renderer; no new user settings or codec fields.

## U8 hush and wall spill

Each art profile also sets `hush` (ambient level while text is lit:
neon 0.58, harbor 0.60, winter 0.55, midnight and moonlit 0.50, noir 0.45)
and `wallSpill` (warm light on the tower around lit text: 0.14 noir to
0.28 midnight/winter). See RENDERING.md, "U8 · Letter prominence".


## U10 chrome accent

Each theme also names a UI accent (`CHROME_ACCENTS` in `src/app/chromeTheme.ts`), applied to the editor and recipient chrome — not to the artwork: midnight-gold `#e5c38c`, neon-future `#7ee8f2`, moonlit-city `#c3cff0`, winter-letter `#d8e4f0` (cool white, against the theme's warm text), harbor-lights `#f0b878`, minimal-noir `#e4e4e6`. The stage backdrop takes the theme's `haze.rgb` at 7% and the canvas background its `sky.top`. Sound (optional, `src/app/sound.ts`) keys each theme to a pentatonic root: D, A minor, E, G, C, B minor.

## Facade direction (renderer 0.4.18)

`FACADE_DIRECTION` (`src/engine/themes/facadeDirection.ts`) decides what each theme is built from. Message towers are glass where the theme is a modern skyline; the other themes keep a material that carries their identity.

| Theme | Message towers | Rest of the city | Crown light |
| --- | --- | --- | --- |
| Midnight Gold | glass (blue / indigo coatings, champagne mullions) | dark Art Deco stone | gold, strongest of all themes |
| Neon Future | glass (teal / violet coatings) | city mix | cyan |
| Moonlit City | glass, value 0.8 so the silver-white message keeps contrast | city mix | silver |
| Winter Letter | warm stone (residential) | city mix | warm |
| Harbor Lights | glass (sea-green coatings) | city mix | warm harbour gold |
| Minimal Noir | silhouette, unchanged | silhouette | none |

Stone and metal walls in every theme except Noir are graded toward the sky's hue and a night value (`stone.cool`, `stone.darken`) with a warm street bounce at the foot (`stone.bounce`).

> **Since 2026-12-29** Painted Night and Starry Night are drawn stroke by
> stroke as flat pictures, without relief, bloom or parallax; see
> [重画成一幅画](PAINTINGS.md). The two sections below and
> [Painterly repaint](#painterly-repaint-painted-night-starry-night) describe
> the earlier look: `?painting=0` shows it, and so does a page that cannot
> load the painter. Light colour, weather, camera moves and sound are unchanged.

## Painted Night (夜色油画)

The seventh theme is an oil-painting evening in an old town: a teal-blue
sky and stucco walls, amber windows, bare plane trees holding their last
gold leaves, and a square of wet cobblestones that carries the lamps'
reflections. It is the only theme whose finish is painterly rather than
photographic. All of it lives in `src/engine/renderer/paintedNight.ts` and
is decoration only:

| Element | Where | Guard |
| --- | --- | --- |
| Sky brushwork: short dabs along a smooth seeded flow field, plus gold / pale-green flecks | static layer, after the celestial pass, before the distant skyline | baked once per (seed, size, theme) |
| Wet cobblestones: rows of stones shrinking toward the horizon, a few warmed by the lamps | static layer, over the water base | reflections are still drawn per frame on top |
| Wall brushwork: mostly vertical dabs, warm near the street | structure cache, `source-atop` (bodies only) | under every lit window, so glyph colour and brightness are unchanged |
| Facade details: cornice bands every 3–4 floors, balcony rails, wall lamps with a pool of yellow light | structure cache, in the gaps between window rows | never over a pane; lamps only on buildings that do not carry the message |
| Café tables and chairs on the square, each group in warm light | foreground cache | beside the message only (same span as the trees) |
| Bare trees: recursive branches, gold leaf dabs at the twig tips | foreground cache (replaces the leafy crown) | clipped to the space outside the message's keep-clear span plus a parallax margin; none on compact stages |
| Falling leaves | per frame, quality 0 (replaces the blue motes) | closed-form in time (seekable); skipped inside the live text bounds |

The city reuses Winter Letter's old-town houses (`planWinterHouse`, on its
own `painted-night` seed stream) and paints their roofs without snow, with
a warm lamp-lit eave line instead. Message towers and the city are stucco
(`concrete`), graded strongly toward the sky's teal (`stone.cool` 0.45)
while the materials stay inside the U14f night-value guard (top luma ≤ 58,
bottom ≤ 32) so lit text keeps its separation; the measured local text
separation (`scripts/u14f-text-separation.mjs`, seed 42, 「我想你」 hold)
stays within the range of the existing themes. Chrome accent `#f2b866`;
sound root F major.

## Starry Night (星月夜)

The eighth theme is an homage to Van Gogh's swirling night skies, over a
village by a river. Code: `src/engine/renderer/starryNight.ts`; like Painted
Night it is decoration only.

| Element | Where | Guard |
| --- | --- | --- |
| Sky: short parallel dashes following a seeded swirl field (westerly wind bent around two vortices and every star); pale banding reveals the spirals | static layer, after the sky gradient | baked once per (seed, size, theme) |
| Stars: 4–10 (fewer on a narrow sky), each a ring halo of tangential dashes and a bright core | static layer | kept apart from each other and from the moon |
| Crescent moon in a large halo, cut from a gold disc so the sky shows through | static layer | — |
| Star pulse: a soft glow that swells and fades per star | per frame, drawn right after the static layer | the city covers it like the sky; closed-form in time |
| Rolling hills, river surface in horizontal dashes | static layer | reflections still drawn per frame on top |
| Walls in short blue dashes | structure cache, `source-atop` | under every lit window |
| Village spire over one small neighbour | structure cache | never on or over a tower that carries the message |
| Cypress: a dark flame of curling green strokes | foreground cache (replaces the leafy crown) | clipped beside the message; none on compact stages |

Village houses as in Painted Night (`planWinterHouse`, own seed stream,
no snow). Chrome accent `#f5d36a`; sound root E-flat major.

## Painterly repaint (Painted Night, Starry Night)

Without it the two painterly themes showed flat, ruler-straight towers laid
over a brushwork sky. `src/engine/renderer/painterly.ts` makes the city part
of the painting: after the structure layer is built, the city is painted
over with brush strokes whose colours are sampled from a **softened copy of
the layer itself** (about one stroke wide, small hue/value jitter), so the
walls become clean paint in their own colours instead of a smudge of
whichever pane or mullion pixel a stroke landed on.

- **Brush** (`brush.ts`): every stroke is a filled brush shape — blunt
  where the loaded brush lands, tapering where it lifts — with a darker
  bristle groove (two on wide strokes) and a lighter ridge highlight,
  placed per stroke from a hash of its position (deterministic). Round-capped
  lines read as vector pills when enlarged; this is the main image-quality
  step. Sky, hills, water, moon, leaves and the repaint all use it.
- **Bodies:** strokes kept on the bodies (`source-atop`). Painted Night lays
  short, mostly horizontal stucco strokes; Starry Night short vertical and
  horizontal strokes, as Van Gogh built his walls.
- **Windows:** after the repaint every window is laid back in as one
  deliberate stroke of shadow (deep teal / navy), so the grid reads as
  painted panes.
- **Silhouettes:** strokes straddle every skyline and vertical edge,
  breaking the straight line; Starry Night adds a broken dark contour.
- **Distant skyline:** the static layer's band above the horizon is
  repainted the same way (no edges, lower density).
- **Roofs:** the modern setback crowns become old-town mansards with
  dormers, some lit; crown light is turned down.
- **Recesses:** unlit windows are shallow and coloured rather than
  near-black, so the dense grid no longer turns the wall into a dark mass.
- **Trees:** branches that would reach into the message's cleared span are
  mirrored back or dropped while planning, so no crown is cut by a straight
  clip edge; limbs get a cool rim of sky light, leaves are brush strokes.
- **Moon:** Starry Night's crescent is laid in curved strokes following its
  rim, not a smooth gradient.
- **Reflections** use the cached structure, so the water mirrors the
  painted city too.

The lit windows are drawn afterwards, on top, so the message keeps its
crisp light. Measured local text separation (seed 42, 「我想你」 hold,
16:9 / 9:16 medians, p10 in brackets) is 18 / 15 (−6 / −12) for Painted
Night and 25 / 26 (−5 / 0) for Starry Night, inside the range of the
existing themes (medians 9–67, Noir 129; p10 down to −13). Painted Night's
portrait p10 is close to the edge of that range: its walls should not get
any brighter.

Cost: the repaint and the brushwork run only when the static/structure
caches are rebuilt (load, resize, theme switch), never per frame. At
1920×1080 on `@napi-rs/canvas`: Painted Night ~0.8 s (static ~0.44 s,
structure ~0.36 s), Starry Night ~1.45 s (static ~0.94 s, structure
~0.51 s); Winter Letter ~25 ms. In headless software Chromium (DPR 2,
1280×800 viewport) a switch shows one long task of ~0.6 s (Painted Night)
and ~0.8 s (Starry Night). Strokes hidden behind the city (hills) are
sparse. The tall trees and the cypress are cached on their own cropped
canvases so the per-frame foreground blit stays as small as the quay's.

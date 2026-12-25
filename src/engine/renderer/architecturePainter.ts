import { bayCells } from "../city/windowGrid";
import { cityGeometrySeed, steppedCrownRise, type City } from "../city/city";
import { ART_DIRECTION } from "../themes/artDirection";
import type { Theme } from "../themes/themes";
import { createCanvas, type CanvasLike } from "./canvasFactory";
import type { SceneGeom } from "./sceneGeometry";
import { grainTilePixels, grainTileSize, type MaterialKind } from "./materials";
import { hash01, hexToRgb } from "./renderMath";
import { paintWinterRoof, paintWinterCornice } from "./winterArchitecturePainter";
import { paintPaintedFacades, PAINTED_THEME } from "./paintedNight";
import { paintSpire, STARRY_THEME } from "./starryNight";
import { repaintAsBrushwork } from "./painterly";
import { brushStroke } from "./brush";
import { paintHarborRoof, paintHarborCornice } from "./harborArchitecturePainter";
import { paintMoonlitRoof, paintMoonlitPiers } from "./moonlitArchitecturePainter";
import { paintNeonRoof, paintNeonFacade, neonCrownHeightAt } from "./neonArchitecturePainter";
import { paintNoirVolume } from "./noirArchitecturePainter";
import { architectureLight, facadeSheen, noirLight, LIGHTING_PROFILES, type ArchitectureLight } from "./lighting";
import type { StoneProfile } from "../themes/facadeDirection";
import { paintDecoRoof, paintDecoFacade } from "./decoArchitecturePainter";
import { paintGlassBody, paintGlassPane, paintGlassFrame, glassTones } from "./glassPainter";
import { FACADE_DIRECTION, resolveFacadeStyle } from "../themes/facadeDirection";

/** Facade clarity: stone and metal walls at night take the sky's hue and
 *  a night value. Applied to the light's colours (not as an overlay), so
 *  walls, side faces and crowns stay one material. */
export function gradeStone(light: ArchitectureLight, theme: Theme, stone: StoneProfile): ArchitectureLight {
  if (stone.cool <= 0 && stone.darken <= 0) return light;
  const sky = hexToRgb(theme.sky.upper);
  const grade = (hex: string) => {
    const c = hexToRgb(hex);
    return "#" + c.map((v, i) => Math.round((v + (sky[i]! - v) * stone.cool) * (1 - stone.darken))
      .toString(16).padStart(2, "0")).join("");
  };
  return { ...light, top: grade(light.top), bottom: grade(light.bottom), side: grade(light.side), roof: grade(light.roof) };
}

function mixHex(hex: string, rgb: string, t: number): string {
  const a = hexToRgb(hex), c = rgb.split(",").map(Number);
  return "#" + a.map((v, i) => Math.round(v + (c[i]! - v) * t).toString(16).padStart(2, "0")).join("");
}

/** A mansard roof: steep slate slope, a narrow flat top and a few dormers,
 *  some lit warm. Contained in [x, x + w] and [top - rise, top]. */
function paintMansard(s: any, x: number, top: number, w: number, rise: number, slate: string, idx: number): void {
  if (w <= 0 || rise <= 0) return;
  const inset = Math.min(w * 0.12, rise * 0.45);
  s.fillStyle = slate;
  s.beginPath();
  s.moveTo(x, top);
  s.lineTo(x + inset, top - rise);
  s.lineTo(x + w - inset, top - rise);
  s.lineTo(x + w, top);
  s.closePath();
  s.fill();
  s.fillStyle = "rgba(0,0,0,0.28)";
  s.fillRect(x, top - Math.max(1, rise * 0.06), w, Math.max(1, rise * 0.06));
  const n = Math.max(1, Math.floor((w - inset * 2) / (rise * 0.9)));
  const dw = rise * 0.32, dh = rise * 0.42;
  for (let i = 0; i < n; i++) {
    const cx = x + inset + (w - inset * 2) * (i + 0.5) / n;
    const lit = hash01(idx * 31 + i * 7 + 1) < 0.45;
    s.fillStyle = lit ? "rgba(255,196,96,0.85)" : "rgba(8,14,22,0.7)";
    s.fillRect(cx - dw / 2, top - rise * 0.72, dw, dh);
  }
}

/** Paint a crown's receding side: its silhouette in the side-face tone,
 *  swept toward the side face, under the crown itself. The silhouette
 *  comes from the crown's own paint routine via a small scratch canvas.
 *  The sweep (one copy per pixel of depth) joins the front and back
 *  outlines, so a pointed roof keeps one apex instead of a detached
 *  second tip where it is narrower than the depth. */
export function paintCrownSide(s: any, paint: (c: any) => void, x0: number, x1: number, y0: number, y1: number,
  shift: number, side: string, shadow: number): void {
  if (shift < 0.5 || x1 <= x0 || y1 <= y0) return;
  const ox = Math.floor(x0) - 1, oy = Math.floor(y0) - 1;
  const w = Math.ceil(x1) + 1 - ox, h = Math.ceil(y1) - oy;
  const m = createCanvas(w, h);
  const c = m.getContext("2d");
  // Minimal stub contexts (tests, exotic hosts) simply get no side face.
  if (typeof c?.setTransform !== "function" || typeof s.drawImage !== "function") return;
  c.translate(-ox, -oy);
  paint(c);
  c.setTransform(1, 0, 0, 1, 0, 0);
  c.globalCompositeOperation = "source-in";
  c.fillStyle = side;
  c.fillRect(0, 0, w, h);
  c.globalCompositeOperation = "source-atop";
  c.fillStyle = `rgba(0,0,0,${shadow})`;
  c.fillRect(0, 0, w, h);
  const steps = Math.ceil(shift);
  for (let i = 1; i <= steps; i++) s.drawImage(m, ox + (shift * i) / steps, oy);
}

function shadeHex(color: string, k: number): string {
  const m = color.match(/\d+/g)!.slice(0, 3).map(Number);
  return "#" + m.map((v) => Math.round(v * k).toString(16).padStart(2, "0")).join("");
}

/** U19a: a tower's night accents — LED corner lines and/or a lit crown
 *  band — chosen per tower from the seed (`edge` share of the towers). */
export function paintNightAccents(s: any, life: { edge: number; edgeRgb: string; accentRgb: string }, idx: number, seed: number,
  rect: { x: number; top: number; w: number; h: number }, sideW: number, lightRight: boolean, H: number): void {
  if (life.edge <= 0 || rect.w < 4 || rect.h < 12) return;
  const pick = hash01((idx + 1) * 92821 + (seed % 9973) * 31);
  if (pick >= life.edge) return;
  const kind = hash01((idx + 1) * 7841 + (seed % 7919));
  const line = Math.max(1, Math.round(H * 0.0011));
  const { x, top, w, h } = rect;
  const bottom = top + h;
  if (kind < 0.62) {
    // LED strip up one or both corners; a faint glow either side.
    const both = kind < 0.24;
    const corners = both ? [x, x + w - line] : [lightRight ? x : x + w - line];
    const grad = s.createLinearGradient(0, top, 0, bottom);
    grad.addColorStop(0, `rgba(${life.edgeRgb},0.85)`);
    grad.addColorStop(0.7, `rgba(${life.edgeRgb},0.55)`);
    grad.addColorStop(1, `rgba(${life.edgeRgb},0.2)`);
    for (const cx of corners) {
      s.fillStyle = `rgba(${life.edgeRgb},0.12)`;
      s.fillRect(cx - line * 2, top, line * 5, h);
      s.fillStyle = grad;
      s.fillRect(cx, top, line, h);
    }
  }
  if (kind >= 0.38) {
    // A lit band under the roofline, washing the top floors with its light.
    const band = Math.max(1, Math.round(H * 0.0017));
    const wash = Math.min(h * 0.12, H * 0.03);
    const g = s.createLinearGradient(0, top, 0, top + wash);
    g.addColorStop(0, `rgba(${life.accentRgb},0.2)`);
    g.addColorStop(1, `rgba(${life.accentRgb},0)`);
    s.fillStyle = g;
    s.fillRect(x, top, w + sideW, wash);
    s.fillStyle = `rgba(${life.accentRgb},0.82)`;
    s.fillRect(x, top + line, w, band);
    s.fillStyle = `rgba(${life.accentRgb},0.4)`;
    s.fillRect(x + w, top + line - sideW * 0.25, sideW, band);
  }
}

/** U12: the colour of the air near the horizon — the sky's horizon tone
 *  lifted toward the theme's haze light. */
export function airRgb(theme: Theme): [number, number, number] {
  const [hr, hg, hb] = hexToRgb(theme.sky.horizon);
  const [lr, lg, lb] = theme.haze.rgb.split(",").map(Number) as [number, number, number];
  const mix = (a: number, b: number) => Math.round(a * 0.75 + b * 0.25);
  return [mix(hr, lr), mix(hg, lg), mix(hb, lb)];
}

/** Material grain is noise evaluated per texel, a third of the work of
 *  building a city. Every saved image and video starts a fresh engine for the
 *  city already on the stage, so the last two cities' tiles are remembered
 *  (one material is at most 0.6 MB). Same inputs, same bytes. */
const GRAIN_MEMORY = 6;
const grainMemory = new Map<string, Uint8ClampedArray>();
function sharedGrain(kind: MaterialKind, seed: number, size: number, strength: number): Uint8ClampedArray {
  const key = `${kind}|${seed}|${size}|${strength}`;
  const pixels = grainMemory.get(key) ?? grainTilePixels(kind, seed, size, strength);
  grainMemory.delete(key);
  grainMemory.set(key, pixels);
  if (grainMemory.size > GRAIN_MEMORY) grainMemory.delete(grainMemory.keys().next().value!);
  return pixels;
}

/** Cached static architecture only: no mapping, animation, or light effects.
 * Draw in the original city order, with geometry supplied by sceneGeometry.
 * The caller owns the structure-layer cache and invalidation. */
export class ArchitecturePainter {
  // -- Layers 3+4 structure: bodies, materials, roofs, unlit glass (§8.2) --
  /** `supersample` k > 1 paints the same 1× scene into a k× canvas (every
   *  coordinate, rounding and hairline stays in stage pixels), so the
   *  camera can scale it down by drawing instead of blowing a 1× bitmap up. */
  buildStructureLayer(city: City, geom: SceneGeom, W: number, H: number, theme: Theme, supersample = 1): CanvasLike {
    const k = supersample > 1 ? supersample : 1;
    const sc = createCanvas(Math.round(W * k), Math.round(H * k));
    const s = sc.getContext("2d");
    if (k !== 1 && typeof s?.scale === "function") s.scale(k, k);
    const { scaleY, horizon } = geom;
    const art = ART_DIRECTION[theme.id];
    const winter = theme.id === "winter-letter";
    const painted = theme.id === PAINTED_THEME;
    const starry = theme.id === STARRY_THEME;
    const harbor = theme.id === "harbor-lights";
    const moonlit = theme.id === "moonlit-city";
    const neon = theme.id === "neon-future";
    const deco = theme.id === "midnight-gold";
    // Facade clarity: at stage sizes hairlines are whole pixels (a 1.6 px
    // line straddles three pixels and reads as a blur); tiny covers keep
    // the sub-pixel weight so their trim does not double in strength.
    const hairline = H >= 480 ? Math.max(1, Math.round(H * 0.0011)) : Math.max(0.45, H * 0.0015);
    const px = (v: number) => (H >= 480 ? Math.round(v) : v);
    // U12 materials: one seamless grain tile per material, as a pattern.
    const grain = theme.silhouette || art.grain <= 0 ? null : this.grainPatternsFor(s, cityGeometrySeed(city), H, art.grain);
    // U12 aerial perspective: the air colour and a low mist band at the
    // foot of the city (alpha, so independent of the frame resolution).
    const [ar, ag, ab] = airRgb(theme);
    const mistTop = horizon - H * 0.075;
    const mistAlpha = art.atmosphere * 0.5;
    const mist = s.createLinearGradient(0, mistTop, 0, horizon);
    mist.addColorStop(0, `rgba(${ar},${ag},${ab},0)`);
    mist.addColorStop(1, `rgba(${ar},${ag},${ab},${mistAlpha.toFixed(3)})`);
    let bIndex = 0;
    for (const b of city.buildings) {
      const rect = geom.buildingRects.get(b.id)!;
      const { x: bx, top, w: bw, h: bh } = rect;
      // Facade clarity (direction B): each theme chooses what its message
      // towers and the rest of its city are built from.
      const facadeDir = FACADE_DIRECTION[theme.id];
      const style = resolveFacadeStyle(city, b, theme.id);
      const material = style.material;
      const mat = theme.materials[material];
      const center = (bx + bw / 2) / W;
      const glassy = !theme.silhouette && material === "glass";
      const baseLight = architectureLight(theme, material, center, b.isDisplay);
      // Glass towers: roofs and side faces follow the reflected-sky shaft.
      // Glass crowns are a shade darker than the shaft's reflected sky so
      // they read as solid silhouettes, never as a pale cap or a hole.
      const tones = glassy ? glassTones(theme, facadeDir.glass, bIndex, b.isDisplay).tones : null;
      const light = tones ? { ...baseLight, side: tones.side, top: shadeHex(tones.top, 0.9), roof: shadeHex(tones.top, 0.78) }
        : gradeStone(baseLight, theme, facadeDir.stone);
      // Facade clarity: crowns are floodlit from below — the foot of every
      // crown tier takes the theme's crown light and fades to the dark
      // silhouette at its tip, so tops separate from the night sky.
      const crown = facadeDir.crown;
      const crownFoot = crown.amount > 0
        ? mixHex(light.top, crown.rgb, crown.amount * (b.isDisplay ? 1 : crown.city))
        : light.top;
      const facing: -1 | 1 = b.neonRoof?.facing ?? (bIndex % 2 ? -1 : 1);
      const neonPlot = neon && b.neonRoof && b.fireworkRoofSpan
        ? { x: geom.offsetX + b.fireworkRoofSpan.x * geom.scaleX, w: b.fireworkRoofSpan.width * geom.scaleX }
        : undefined;
      if (theme.silhouette) {
        // Minimal Noir: pure rectangular volumes, one secondary plane,
        // no antennae or decorative window detail. The display grid stays
        // intact and its message is drawn by the existing light pass.
        paintNoirVolume(s, rect, b.isDisplay, b.noirVolume, geom.scaleX, scaleY,
          b.windows[0]?.x ?? 4, b.windows[0]?.y ?? 5, noirLight(center, b.isDisplay, b.noirVolume === "monolith"));
        // Keep the aerial separation inside the actual new silhouette.
        const hz = geom.haze.get(b.id) ?? 0;
        if (hz > 0 && typeof s.globalCompositeOperation === "string") {
          s.globalCompositeOperation = "source-atop";
          s.fillStyle = `rgba(${ar},${ag},${ab},${hz.toFixed(3)})`;
          s.fillRect(bx, top, bw, bh);
          s.globalCompositeOperation = "source-over";
        }
        bIndex++;
        continue;
      }
      // side face (pseudo-depth shading, §8.2)
      // Scale side depth with the frame and facade width. Fixed pixel
      // extrusion overwhelmed narrow buildings in mobile/theme covers.
      const sideLimit = neonPlot ? Math.max(0, neonPlot.x + neonPlot.w - bx - bw) : Infinity;
      const sideW = Math.min(bw * 0.18, Math.max(H * 0.003, b.depth * H * 0.018), sideLimit);
      s.fillStyle = light.side;
      s.beginPath();
      s.moveTo(bx + bw, top + sideW * 0.5);
      s.lineTo(bx + bw + sideW, top);
      s.lineTo(bx + bw + sideW, horizon);
      s.lineTo(bx + bw, horizon);
      s.closePath();
      s.fill();
      s.fillStyle = `rgba(0,0,0,${light.sideShadow})`;
      s.fill();
      // A dark, subdued lateral edge; no stroke/glow on text windows.
      s.fillStyle = `rgba(${art.edgeRgb},${art.edgeAlpha * light.sideRim})`;
      s.fillRect(bx + bw + Math.max(0, sideW - hairline), top + sideW * 0.25, Math.min(hairline, sideW), Math.max(0, bh - sideW * 0.25));
      // body with material gradient
      const g = s.createLinearGradient(0, top, 0, top + bh);
      g.addColorStop(0, light.top);
      g.addColorStop(1, light.bottom);
      s.fillStyle = g;
      s.fillRect(bx, top, bw, bh);
      // U14c: the broad key-facing plane replaces the old fixed sheen.
      s.fillStyle = facadeSheen(s, bx, top, bw, bh, light);
      s.fillRect(bx, top, bw, bh);
      // U12 grain: mottled concrete, uneven glass, brushed metal. The
      // pattern is shifted per building so neighbours never repeat.
      if (glassy) paintGlassBody(s, theme, facadeDir.glass, {
        x: bx, top, w: bw, horizon,
        pitchY: (b.windowHeight + b.windowGapY) * scaleY, gapY: b.windowGapY * scaleY,
        unit: geom.scaleX, idx: bIndex, W, lightRight: light.right, display: b.isDisplay,
      });
      const pat = glassy ? null : grain?.[material as MaterialKind];
      if (pat) {
        const ox = Math.floor(hash01(bIndex * 7 + 3) * 997);
        const oy = Math.floor(hash01(bIndex * 13 + 5) * 991);
        s.save();
        s.translate(ox, oy);
        s.fillStyle = pat;
        s.fillRect(bx - ox, top - oy, bw, bh);
        // side face: only inside its sloped quadrilateral, never the
        // transparent wedge above it
        s.beginPath();
        s.moveTo(bx + bw - ox, top + sideW * 0.5 - oy);
        s.lineTo(bx + bw + sideW - ox, top - oy);
        s.lineTo(bx + bw + sideW - ox, horizon - oy);
        s.lineTo(bx + bw - ox, horizon - oy);
        s.closePath();
        s.fill();
        s.restore();
      }
      if (!glassy && facadeDir.stone.bounce > 0) {
        // Warm street light bounced onto the foot of the wall.
        const footTop = horizon - bh * 0.22;
        const foot = s.createLinearGradient(0, footTop, 0, horizon);
        const bounceRgb = hexToRgb(LIGHTING_PROFILES[theme.id].bounce).join(",");
        foot.addColorStop(0, `rgba(${bounceRgb},0)`);
        foot.addColorStop(1, `rgba(${bounceRgb},${facadeDir.stone.bounce})`);
        s.fillStyle = foot;
        s.fillRect(bx, footTop, bw, horizon - footTop);
      }
      if (!glassy && H >= 480) {
        // A cool rim on the corner turned toward the key light.
        s.fillStyle = `rgba(${art.edgeRgb},${Math.min(0.3, art.edgeAlpha * (0.8 + light.sideRim * 2))})`;
        s.fillRect(light.right ? bx + bw - hairline : bx, top, hairline, bh);
      }
      // Rooftops read as dark architecture with a slim rim, not bright
      // triangles or thick neon outlines. Mapped facade geometry is unchanged.
      // Each crown is one paint routine so it can also cast its own side
      // face; masts are drawn afterwards, from the crown's roofline.
      const rimStyle = `rgba(${art.edgeRgb},${art.edgeAlpha * light.roofRim})`;
      const stepped = b.roof === "stepped" || b.type === "stepped";
      const painterly = painted || starry;
      let paintCrown: ((c: any) => void) | null = null;
      let crownLeft = bx, crownRight = bx + bw, crownRise = 0;
      let mastBase = top;
      // The oil paintings are old towns: no modern masts or beacons.
      const mast = !painterly && b.antennaHeight > 0 && (b.roof === "spire" || b.roof === "antenna");
      if ((winter || painterly) && b.winterRoof) {
        const roof = b.winterRoof;
        crownRise = roof.rise * scaleY;
        paintCrown = (c: any) => paintWinterRoof(c, bx, top, bw, scaleY, roof, light.roof, crownFoot, winter);
      } else if (harbor && b.harborRoof) {
        const roof = b.harborRoof;
        crownRise = roof.rise * scaleY;
        paintCrown = (c: any) => paintHarborRoof(c, bx, top, bw, scaleY, roof, light.roof, crownFoot);
      } else if (moonlit && b.moonlitRoof) {
        const roof = b.moonlitRoof;
        crownRise = roof.rise * scaleY;
        paintCrown = (c: any) => paintMoonlitRoof(c, bx, top, bw, scaleY, roof, light.roof, crownFoot);
      } else if (neon && b.neonRoof) {
        const roof = b.neonRoof;
        crownRise = roof.rise * scaleY;
        if (neonPlot && roof.kind === "cantilever") { crownLeft = Math.min(bx, neonPlot.x); crownRight = Math.max(bx + bw, neonPlot.x + neonPlot.w); }
        paintCrown = (c: any) => paintNeonRoof(c, bx, top, bw, scaleY, roof, light.roof, crownFoot, neonPlot);
      } else if (deco && b.decoRoof) {
        const roof = b.decoRoof;
        crownRise = roof.rise * scaleY;
        paintCrown = (c: any) => paintDecoRoof(c, bx, top, bw, scaleY, roof, light.roof, crownFoot);
      } else if (stepped && painterly) {
        // Painterly themes: an old-town mansard with lit dormers instead
        // of the modern setbacks (same height budget as the setbacks).
        crownRise = steppedCrownRise(b) * 0.9 * scaleY;
        paintCrown = (c: any) => paintMansard(c, bx, top, bw, crownRise, starry ? "#1e2c60" : "#18343f", bIndex);
      } else if (stepped && neon && b.isDisplay) {
        // Two low stepped tiers replace the old rooftop volume.
        crownRise = steppedCrownRise(b) * 0.7 * scaleY;
        paintCrown = (c: any) => paintNeonRoof(c, bx, top, bw, scaleY, { kind: "split", rise: crownRise / scaleY, facing }, light.roof, crownFoot);
      } else if (stepped && deco && b.isDisplay) {
        // Keep the original highest setback; the glyph-bearing body is exact.
        crownRise = steppedCrownRise(b) * scaleY;
        paintCrown = (c: any) => paintDecoRoof(c, bx, top, bw, scaleY, { kind: "setback", rise: steppedCrownRise(b) }, light.roof, crownFoot);
      } else if (stepped) {
        // The setbacks are a crown: lit from below like the others. Both
        // tiers stand on the facade top, each with a slim rim.
        crownRise = steppedCrownRise(b) * scaleY;
        const lower = crownRise * 0.6;
        paintCrown = (c: any) => {
          const g3 = c.createLinearGradient(0, top - crownRise, 0, top);
          g3.addColorStop(0, light.roof);
          g3.addColorStop(1, crownFoot);
          c.fillStyle = g3;
          c.fillRect(bx + bw * 0.14, top - lower, bw * 0.72, lower);
          c.fillRect(bx + bw * 0.3, top - crownRise, bw * 0.4, crownRise - lower);
          c.fillStyle = rimStyle;
          c.fillRect(bx + bw * 0.30, top - crownRise, bw * 0.40, hairline);
          c.fillRect(bx + bw * 0.14, top - lower, bw * 0.72, hairline);
        };
      } else if (b.roof === "crown") {
        crownRise = Math.min(bw * 0.24, 12 * scaleY);
        if (neon && b.isDisplay) {
          paintCrown = (c: any) => paintNeonRoof(c, bx, top, bw, scaleY, { kind: "blade", rise: crownRise / scaleY, facing }, light.roof, crownFoot);
        } else if (deco && b.isDisplay) {
          paintCrown = (c: any) => paintDecoRoof(c, bx, top, bw, scaleY, { kind: "lantern", rise: crownRise / scaleY }, light.roof, crownFoot);
        } else {
          paintCrown = (c: any) => {
            c.beginPath();
            c.fillStyle = light.roof;
            c.moveTo(bx, top);
            c.lineTo(bx + bw * 0.30, top - crownRise);
            c.lineTo(bx + bw * 0.70, top - crownRise);
            c.lineTo(bx + bw, top);
            c.closePath();
            c.fill();
            c.fillStyle = rimStyle;
            c.fillRect(bx + bw * 0.30, top - crownRise, bw * 0.40, hairline);
          };
        }
      } else if (mast && neon && b.isDisplay) {
        // A low blade under the mast; the mast rises from its roofline.
        const rise = b.antennaHeight * 0.64;
        crownRise = rise * scaleY;
        paintCrown = (c: any) => paintNeonRoof(c, bx, top, bw, scaleY, { kind: "blade", rise, facing }, light.roof, crownFoot);
        mastBase = top - crownRise * neonCrownHeightAt("blade", facing, 0.5);
      } else if (mast && deco && b.isDisplay) {
        // A tiered crown beneath the old mast tip. Keep its beacon aligned.
        const rise = b.antennaHeight * 0.82;
        crownRise = rise * scaleY;
        paintCrown = (c: any) => paintDecoRoof(c, bx, top, bw, scaleY, { kind: "finial", rise }, light.roof, crownFoot);
        mastBase = top - crownRise;
      }
      if (paintCrown && crownRise > 0) {
        // The crown's receding side, in the same plane as the body's side
        // face, never past the plot reserved for a neon deck.
        const shift = neonPlot ? Math.min(sideW, Math.max(0, neonPlot.x + neonPlot.w - crownRight)) : sideW;
        paintCrownSide(s, paintCrown, crownLeft, crownRight, top - crownRise - hairline, top, shift, light.side, light.sideShadow);
        paintCrown(s);
      }
      if (mast) {
        // Keep the actual mast and its aviation beacon aligned. On a themed
        // crown the mast starts at its roofline and has no cross-arm.
        const mastTop = top - b.antennaHeight * scaleY;
        s.fillStyle = `rgba(${art.edgeRgb},${Math.min(0.42, art.edgeAlpha * 2.2)})`;
        if (mastBase - mastTop > 0) s.fillRect(bx + bw / 2 - hairline / 2, mastTop, hairline, mastBase - mastTop);
        if (b.roof === "antenna" && mastBase === top) {
          const crossW = Math.min(bw * 0.28, H * 0.014);
          s.fillRect(bx + bw / 2 - crossW / 2, top - b.antennaHeight * scaleY * 0.6, crossW, hairline);
        }
      }
      s.fillStyle = `rgba(${art.edgeRgb},${art.edgeAlpha * light.roofRim})`;
      s.fillRect(bx, top, bw, hairline);
      if (winter) paintWinterCornice(s, bx, top, bw, scaleY);
      if (harbor) paintHarborCornice(s, bx, top, bw, scaleY);
      // unlit window glass with seeded per-window reflection variation
      // (§8.1: subtle glass reflection differs window to window)
      let wIndex = 0;
      for (const win of b.windows) {
        const g = geom.winGeom.get(`${b.id}:${win.row}:${win.col}`)!;
        const jitter = hash01((bIndex + 1) * 100003 + wIndex * 131);
        // Unlit glass is mostly dark: a uniform pale grid read as wallpaper
        // and flattened the city. Whole floors vary (blinds, tint, sky
        // reflection) and a few panes catch the sky, so the facade has
        // grain and the lit message has real darkness to stand against.
        const floor = hash01((bIndex + 1) * 7919 + win.row * 104729);
        const catchLight = jitter > 0.93 ? 0.35 : 0;
        // Values above 1 are ignored by Canvas2D, causing stale alpha.
        if (glassy) {
          paintGlassPane(s, facadeDir.glass, g.x, g.y, g.w, g.h, (bIndex + 1) * 100003 + wIndex * 131, b.isDisplay);
          wIndex++;
          continue;
        }
        // Facade clarity: a window in a stone or metal wall is a recess,
        // darker than the wall around it; floors still vary and a few panes
        // catch the sky. Large panes get a lintel shadow above and a faint
        // lit sill below, which is what makes the wall read as thick.
        // Painterly themes: shallow, coloured recesses (curtains, shutters)
        // so the wall keeps its colour instead of turning into a dark grid.
        s.globalAlpha = painted ? Math.min(1, 0.24 + floor * 0.16 + jitter * jitter * 0.1)
          : starry ? Math.min(1, 0.3 + floor * 0.18 + jitter * jitter * 0.12)
          : Math.min(1, 0.34 + floor * 0.22 + jitter * jitter * 0.14);
        s.fillStyle = painted ? "#062430" : starry ? "#060c2a" : "#03060c";
        s.fillRect(g.x, g.y, g.w, g.h);
        if (catchLight) {
          s.globalAlpha = Math.min(1, 0.25 + floor * 0.2 + catchLight);
          s.fillStyle = mat.glass;
          s.fillRect(g.x, g.y, g.w, g.h);
        }
        if (g.h >= 4 && g.w >= 3 && H >= 480) {
          s.globalAlpha = 0.32;
          s.fillStyle = "#000000";
          s.fillRect(g.x, g.y, g.w, 1);
          s.globalAlpha = 0.1;
          s.fillStyle = `rgb(${light.keyRgb})`;
          s.fillRect(g.x, g.y + g.h, g.w, 1);
        }
        wIndex++;
      }
      s.globalAlpha = 1;
      // facade treatments: mullion grid for curtain glass, floor banding
      // for banded facades and concrete (§8.2)
      if (glassy) {
        const cols: [number, number][] = [], rows: [number, number][] = [];
        for (const win of b.windows) {
          const g = geom.winGeom.get(`${b.id}:${win.row}:${win.col}`)!;
          if (win.row === 0) cols.push([g.x, g.w]);
          if (win.col === 0) rows.push([g.y, g.h]);
        }
        cols.sort((p, q) => p[0] - q[0]);
        rows.sort((p, q) => p[0] - q[0]);
        paintGlassFrame(s, facadeDir.glass, bx, top, bw, horizon - top, cols, rows, hairline, light.right, b.isDisplay);
      }
      if (!glassy && !moonlit && !neon && !deco && b.facade === "curtain-glass") {
        s.fillStyle = mat.overlay;
        for (let c = 0, step = bayCells(3, b.windowWidth); c <= b.windowCols; c += step) {
          const gx = px(bx + (4 + c * (b.windowWidth + b.windowGapX)) * geom.scaleX);
          s.fillRect(gx, top, hairline, bh);
        }
      }
      if (!moonlit && !neon && !deco && (b.facade === "banded" || (!city.blueprint && b.material === "concrete"))) {
        s.fillStyle = mat.overlay;
        for (let r = 0, step = bayCells(4, b.windowWidth); r <= b.windowRows; r += step) {
          const gy = px(top + (5 + r * (b.windowHeight + b.windowGapY)) * scaleY);
          s.fillRect(bx, gy, bw, hairline);
        }
      }
      // U12 floor slabs: a faint shadow under every spandrel, so floors
      // read as horizontal courses rather than a printed grid.
      if (!glassy && !moonlit && !neon && !deco && grain && b.windowRows > 1) {
        s.fillStyle = "rgba(0,0,0,0.16)";
        const pitchY = (b.windowHeight + b.windowGapY) * scaleY;
        const slab = Math.max(0.5, Math.min(hairline, b.windowGapY * scaleY * 0.45));
        for (let r = 1; r < b.windowRows; r++) {
          const gy = top + (5 + r * (b.windowHeight + b.windowGapY)) * scaleY - slab;
          if (gy > horizon - pitchY * 0.2) break;
          s.fillRect(bx, gy, bw, slab);
        }
      }
      if (moonlit) paintMoonlitPiers(s, bx, top, bw, bh, geom.scaleX, scaleY,
        b.windows[0]?.x ?? 4, b.windowCols, b.windowWidth, b.windowGapX);
      if (neon) paintNeonFacade(s, bx, top, bw, bh, geom.scaleX, scaleY, {
        firstX: b.windows[0]?.x ?? 4, firstY: b.windows[0]?.y ?? 5,
        cols: b.windowCols, rows: b.windowRows, winW: b.windowWidth, winH: b.windowHeight,
        gapX: b.windowGapX, gapY: b.windowGapY,
      }, facing);
      if (deco && style.decoTreatment !== "none") paintDecoFacade(s, bx, top, bw, bh, geom.scaleX, scaleY, {
        firstX: b.windows[0]?.x ?? 4, firstY: b.windows[0]?.y ?? 5,
        cols: b.windowCols, rows: b.windowRows, winW: b.windowWidth, winH: b.windowHeight,
        gapX: b.windowGapX, gapY: b.windowGapY,
      }, style.decoTreatment === "bands");
      // U19a: architectural night lighting on the mid-ground, as on real
      // skylines: LED lines up a corner and a lit band under the crown.
      // Static (structure cache), hazed and reflected with the tower; never
      // on the message towers, whose light belongs to the letter.
      if (!b.isDisplay && !painted && !starry && H >= 240) paintNightAccents(s, art.nightLife, bIndex, city.seed, rect, sideW, light.right, H);
      // U12 aerial perspective: mid-ground towers sit back in the air —
      // lighter, flatter, nearer the sky — the farther back they stand.
      // source-atop keeps the haze on the tower (roof included), never on
      // the sky around it. Display towers get no haze over their windows.
      const hz = geom.haze.get(b.id) ?? 0;
      const roofReach = Math.max(b.antennaHeight * scaleY + bh * 0.2, (b.winterRoof?.rise ?? 0) * scaleY, (b.harborRoof?.rise ?? 0) * scaleY, (b.moonlitRoof?.rise ?? 0) * scaleY, (b.neonRoof?.rise ?? 0) * scaleY, (b.decoRoof?.rise ?? 0) * scaleY) + hairline * 2;
      if (typeof s.globalCompositeOperation === "string") s.globalCompositeOperation = "source-atop";
      if (hz > 0) {
        const air = s.createLinearGradient(0, top - roofReach, 0, horizon);
        air.addColorStop(0, `rgba(${ar},${ag},${ab},${(hz * 0.72).toFixed(3)})`);
        air.addColorStop(1, `rgba(${ar},${ag},${ab},${hz.toFixed(3)})`);
        s.fillStyle = air;
        if (neonPlot && b.neonRoof?.kind === "cantilever") {
          // The upper deck reaches across its reserved plot, not merely the
          // narrow supporting core. Tint the deck as well as the body.
          s.fillRect(neonPlot.x, top - roofReach, neonPlot.w, bh + roofReach);
        } else {
          s.fillRect(bx - hairline, top - roofReach, bw + sideW + hairline * 2, bh + roofReach);
        }
      }
      // low mist at the foot of every tower; on display towers it stays
      // below the window grid (never over a letter).
      let mistFrom = mistTop;
      if (b.isDisplay) {
        let lowest = top;
        for (const win of b.windows) lowest = Math.max(lowest, top + (win.y + win.height) * scaleY);
        mistFrom = Math.max(mistTop, lowest + hairline);
      }
      if (mistAlpha > 0 && mistFrom < horizon) {
        s.fillStyle = mist;
        s.fillRect(bx - hairline, mistFrom, bw + sideW + hairline * 2, horizon - mistFrom);
      }
      if (typeof s.globalCompositeOperation === "string") s.globalCompositeOperation = "source-over";
      // ground shadow line
      s.fillStyle = "rgba(0,0,0,0.35)";
      s.fillRect(bx - hairline, horizon - hairline, bw + sideW + hairline * 2, hairline * 2);
      bIndex++;
    }
    // Painted Night: brushwork on the bodies, under every lit window.
    if (painted) {
      // (the wall brushwork itself comes from the repaint below)
      paintPaintedFacades(s, city.seed, city.buildings, geom.buildingRects, geom.winGeom, H, horizon);
    }
    // Starry Night: the village spire (the walls' strokes come from the repaint).
    if (starry) paintSpire(s, city.buildings, geom.buildingRects, W, H);
    // Both painterly themes: repaint the whole city as brushwork, from its
    // own colours, so it belongs to the painting (lit windows come later).
    if (painted || starry) {
      repaintAsBrushwork(s, W, H, city.seed, starry ? "starry" : "painted", { bottom: horizon + hairline, density: starry ? 0.6 : 0.5, pixelScale: k });
      // then lay each window back in as one deliberate stroke of shadow, so
      // the grid reads as painted panes rather than a smudged pattern
      const [wr, wg, wb] = starry ? [8, 14, 44] : [8, 36, 46];
      for (const b of city.buildings) {
        for (const win of b.windows) {
          const g = geom.winGeom.get(`${b.id}:${win.row}:${win.col}`);
          if (!g || g.w < 1.5 || g.h < 1.5) continue;
          const tall = g.h >= g.w;
          const thick = (tall ? g.w : g.h) * 0.82;
          const len = Math.max(0.1, (tall ? g.h : g.w) - thick * 0.9);
          brushStroke(s, g.x + g.w / 2, g.y + g.h / 2, len, thick, tall ? Math.PI / 2 : 0, wr, wg, wb, starry ? 0.55 : 0.6);
        }
      }
    }
    return sc;
  }

  /** U12: one repeating grain pattern per material, from tiles generated
   *  in code (seeded, resolution-relative). Tiles are cached per
   *  (seed, size, strength); null when the canvas can't make patterns. */
  private grainTiles: { key: string; tiles: Record<MaterialKind, CanvasLike> } | null = null;
  private grainPatternsFor(s: any, seed: number, H: number, strength: number): Record<MaterialKind, unknown> | null {
    if (typeof s.createPattern !== "function") return null;
    const size = grainTileSize(H);
    const key = `${seed}|${size}|${strength}`;
    if (!this.grainTiles || this.grainTiles.key !== key) {
      const tiles = {} as Record<MaterialKind, CanvasLike>;
      for (const kind of ["glass", "metal", "concrete"] as const) {
        const c = createCanvas(size, size);
        const cx = c.getContext("2d");
        if (typeof cx?.createImageData !== "function" || typeof cx.putImageData !== "function") return null;
        const img = cx.createImageData(size, size);
        img.data.set(sharedGrain(kind, seed, size, strength));
        cx.putImageData(img, 0, 0);
        tiles[kind] = c;
      }
      this.grainTiles = { key, tiles };
    }
    const out = {} as Record<MaterialKind, unknown>;
    for (const kind of ["glass", "metal", "concrete"] as const) {
      const p = s.createPattern(this.grainTiles.tiles[kind], "repeat");
      if (!p) return null;
      out[kind] = p;
    }
    return out;
  }

  destroy(): void { this.grainTiles = null; }
}

// Experimental bundle only. The sky plate is decoded before an engine is
// constructed; no fetch, promises or decoding in the renderer's hot loop.
let assets = null, perspective = false;
export function setPilotOptions(value, enablePerspective = false) {
  assets = value;
  perspective = enablePerspective;
}
export function pilotAssets(theme) { return theme.id === "midnight-gold" ? assets : null; }
export function pilotPerspective(theme) { return theme.id === "midnight-gold" && perspective; }

// Prototype: one-point perspective side faces, redrawn every frame so the
// vanishing point follows the camera. All facades share one front plane, so
// side faces are painted first, in the display layer's coordinates, and the
// unchanged cached fronts cover them; they only show in gaps and above lower
// neighbours. Facade rects, windows and glyphs never move.
//
// Physically the vanishing point stays at the screen centre, i.e. it moves
// by -tx/s in layer coordinates. The camera only pans a few per cent, so a
// gain exaggerates that shift (and dolly-in deepens the faces) to make the
// motion read; gain 1 is the literal projection.
export const SIDE_GAIN = { pan: 4, zoom: 6 };
// Quantised so the faces only re-render when they move by ~0.3 px; the camera
// drifts slowly, so most frames (and both reflection passes) reuse the layer.
export function pilotVanishing(W, t) {
  return {
    vpX: Math.round((W / 2 - SIDE_GAIN.pan * t.tx / t.s) / 2) * 2,
    depth: Math.round((1 + (t.s - 1) * SIDE_GAIN.zoom) * 200) / 200,
  };
}
// Sides and the cached fronts are composited into one layer, so a frame
// still blits a single structure image (and the reflection reuses it). The
// layer only spans the band the structure can paint: from the highest roof
// reach (antenna, stepped roof, crown or roof haze, all within
// top - roofReach) down to the ground line just under the horizon. That makes
// a one-off render (export) cheaper to set up, and every blit smaller than
// the full-frame structure image it replaces. When the vanishing point moves,
// only the narrow strips the old and new side faces cover are repainted.
const composites = new WeakMap();
export function structureBand(city, geom, H) {
  const hairline = Math.max(0.45, Math.min(1.6, H * 0.0015)), pad = 4;
  let top = geom.horizon;
  for (const b of city.buildings) {
    const r = geom.buildingRects.get(b.id);
    top = Math.min(top, r.top - (b.antennaHeight * geom.scaleY + r.h * 0.2 + hairline * 2));
  }
  const y0 = Math.max(0, Math.floor(top) - pad), y1 = Math.min(H, Math.ceil(geom.horizon + hairline) + pad);
  return { y0, h: Math.max(1, y1 - y0) };
}
export function drawPilotStructure(owner, ctx, structure, city, geom, theme, W, H, t) {
  if (!structure) return;
  const { vpX, depth } = pilotVanishing(W, t);
  const base = [city.seed, city.layout, theme.id, W, H, geom.horizon].join("|");
  let c = composites.get(owner);
  if (!c || c.base !== base || c.structure !== structure || c.vpX !== vpX || c.depth !== depth) {
    const faces = pilotFaces(city, geom, W, vpX, depth);
    if (!c || c.base !== base || c.structure !== structure) {
      const band = structureBand(city, geom, H);
      const canvas = c?.canvas ?? document.createElement("canvas");
      const fresh = canvas.width !== structure.width || canvas.height !== band.h;
      if (fresh) { canvas.width = structure.width; canvas.height = band.h; }
      const x = canvas.getContext("2d");
      if (!fresh) x.clearRect(0, 0, canvas.width, canvas.height);
      x.save(); x.translate(0, -band.y0);
      drawPilotSides(x, city, geom, theme, W, H, faces);
      x.restore();
      x.drawImage(structure, 0, band.y0, canvas.width, band.h, 0, 0, canvas.width, band.h);
      c = { base, structure, band, canvas };
    } else {
      // One integer-aligned rectangle per changed tower (old and new face).
      // A single device rect clips exactly; a union of rects goes through an
      // antialiased mask whose rounding differs from a full redraw.
      const x = c.canvas.getContext("2d"), y0 = c.band.y0, pad = 2;
      const prev = new Map(c.faces.map(f => [f.b.id, f])), next = new Map(faces.map(f => [f.b.id, f]));
      for (const id of new Set([...prev.keys(), ...next.keys()])) {
        const o = prev.get(id), n = next.get(id);
        if (o && n && o.dx === n.dx && o.ex === n.ex && o.kk === n.kk) continue;
        const g = n ?? o, xs = [o, n].filter(Boolean).flatMap(f => [f.ex, f.ex + f.dx]);
        const x0 = Math.floor(Math.min(...xs)) - pad, x1 = Math.ceil(Math.max(...xs)) + pad;
        const r = [x0, Math.floor(g.top) - pad - y0, x1 - x0, Math.ceil(g.horizon - g.top) + pad * 2];
        x.save();
        x.beginPath(); x.rect(...r); x.clip();
        x.clearRect(...r);
        x.save(); x.translate(0, -y0);
        drawPilotSides(x, city, geom, theme, W, H, faces);
        x.restore();
        x.drawImage(structure, 0, y0, c.canvas.width, c.band.h, 0, 0, c.canvas.width, c.band.h);
        x.restore();
      }
    }
    Object.assign(c, { vpX, depth, faces });
    composites.set(owner, c);
  }
  ctx.drawImage(c.canvas, 0, c.band.y0);
}
// Geometry only: which edge each tower recedes from and how far.
export function pilotFaces(city, geom, W, vpX, depthScale = 1) {
  const faces = [];
  for (const b of city.buildings) {
    const { x: bx, top, w: bw } = geom.buildingRects.get(b.id);
    const right = bx + bw < vpX, left = bx > vpX;
    if (!right && !left) continue;
    const ex = right ? bx + bw : bx;              // front edge the face recedes from
    const k = (.06 + .07 * b.depth) * depthScale; // how far the face recedes toward the VP
    let dx = (vpX - ex) * k;
    const cap = bw * .45;
    if (Math.abs(dx) > cap) dx = Math.sign(dx) * cap;
    faces.push({ b, right, ex, dx, top, horizon: geom.horizon, kk: dx / (vpX - ex) });
  }
  return faces;
}
export function drawPilotSides(s, city, geom, theme, W, H, faces) {
  const { horizon, scaleY } = geom;
  const moonX = W * theme.moon.x;
  const hairline = Math.max(0.45, Math.min(1.6, H * 0.0015));
  const [r, gg, bb] = theme.moon.color.match(/\w\w/g).map(h => parseInt(h, 16));
  const litFill = `rgba(${r},${gg},${bb},.07)`, darkFill = "rgba(140,160,200,.035)";
  for (const { b, right, ex, dx, top, kk } of faces) {
    const at = (t, y) => [ex + dx * t, y + (horizon - y) * kk * t];
    const mat = theme.materials[b.material];
    s.beginPath();
    s.moveTo(ex, top); s.lineTo(...at(1, top)); s.lineTo(ex + dx, horizon); s.lineTo(ex, horizon);
    s.closePath();
    const g = s.createLinearGradient(0, top, 0, horizon);
    g.addColorStop(0, mat.top); g.addColorStop(1, mat.bottom);
    s.fillStyle = g; s.fill();
    // Faces turned toward the moon catch a little light; the others fall away.
    const lit = right ? moonX > ex : moonX < ex;
    const shade = s.createLinearGradient(ex, 0, ex + dx, 0);
    if (lit) { shade.addColorStop(0, `rgba(${r},${gg},${bb},.20)`); shade.addColorStop(1, `rgba(${r},${gg},${bb},.08)`); }
    else { shade.addColorStop(0, "rgba(0,0,0,.45)"); shade.addColorStop(1, "rgba(0,0,0,.70)"); }
    s.fillStyle = shade; s.fill();
    // Floor courses and dim windows converge on the vanishing point; each is
    // batched into one path so a frame costs a handful of calls per tower.
    const rows = [...new Set(b.windows.map(w => w.y))];
    const cols = Math.max(1, Math.min(4, Math.round(Math.abs(dx) / (H * .011))));
    const winH = (b.windows[0]?.height ?? 4) * scaleY;
    s.beginPath();
    for (const y of rows) { const fy = top + y * scaleY; s.moveTo(ex, fy); s.lineTo(...at(1, fy)); }
    s.strokeStyle = "rgba(0,0,0,.28)"; s.lineWidth = hairline; s.stroke();
    s.beginPath();
    for (const y of rows) {
      const fy = top + y * scaleY;
      for (let c = 0; c < cols; c++) {
        const t0 = (c + .25) / cols, t1 = (c + .75) / cols;
        s.moveTo(...at(t0, fy)); s.lineTo(...at(t1, fy)); s.lineTo(...at(t1, fy + winH)); s.lineTo(...at(t0, fy + winH)); s.closePath();
      }
    }
    s.fillStyle = lit ? litFill : darkFill; s.fill();
    // Crisp corner where the two faces meet.
    s.fillStyle = lit ? `rgba(${r},${gg},${bb},.18)` : "rgba(0,0,0,.4)";
    s.fillRect(right ? ex - hairline : ex, top, hairline, horizon - top);
  }
}

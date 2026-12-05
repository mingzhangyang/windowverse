// Experimental bundle only. The sky plate is decoded before an engine is
// constructed; no fetch, promises or decoding in the renderer's hot loop.
let assets = null;
export function setPilotAssets(value) { assets = value; }
export function pilotAssets(theme) { return theme.id === "midnight-gold" ? assets : null; }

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
// still blits a single structure image (and the reflection reuses it). When
// the vanishing point moves, only the narrow strips the old and new side
// faces cover are cleared and repainted; everything else is left in place.
const composites = new WeakMap();
export function pilotStructure(owner, structure, city, geom, theme, W, H, t) {
  if (!structure) return structure;
  const { vpX, depth } = pilotVanishing(W, t);
  const base = [city.seed, city.layout, theme.id, W, H, geom.horizon].join("|");
  let c = composites.get(owner);
  if (c && c.base === base && c.structure === structure && c.vpX === vpX && c.depth === depth) return c.canvas;
  const canvas = c?.canvas ?? document.createElement("canvas");
  const x = canvas.getContext("2d");
  const faces = pilotFaces(city, geom, W, vpX, depth);
  if (!c || c.base !== base || c.structure !== structure || canvas.width !== structure.width || canvas.height !== structure.height) {
    if (canvas.width !== structure.width || canvas.height !== structure.height) { canvas.width = structure.width; canvas.height = structure.height; }
    x.clearRect(0, 0, canvas.width, canvas.height);
    drawPilotSides(x, city, geom, theme, W, H, faces);
    x.drawImage(structure, 0, 0);
  } else {
    // One integer-aligned rectangle per tower (old and new face together).
    // A single device rect clips exactly; a union of rects goes through an
    // antialiased mask whose rounding differs from a full redraw.
    const pad = 2, prev = new Map(c.faces.map(f => [f.b.id, f]));
    const strips = new Map();
    for (const f of [...faces, ...c.faces]) {
      const o = prev.get(f.b.id), n = faces.find(g => g.b.id === f.b.id);
      if (strips.has(f.b.id) || (o && n && o.dx === n.dx && o.ex === n.ex && o.kk === n.kk)) { strips.set(f.b.id, strips.get(f.b.id) ?? null); continue; }
      const xs = [o, n].filter(Boolean).flatMap(g => [g.ex, g.ex + g.dx]);
      const x0 = Math.floor(Math.min(...xs)) - pad, x1 = Math.ceil(Math.max(...xs)) + pad;
      strips.set(f.b.id, [x0, Math.floor(f.top) - pad, x1 - x0, Math.ceil(f.horizon - f.top) + pad * 2]);
    }
    for (const r of strips.values()) {
      if (!r) continue;
      x.save();
      x.beginPath(); x.rect(...r); x.clip();
      x.clearRect(...r);
      drawPilotSides(x, city, geom, theme, W, H, faces);
      x.drawImage(structure, 0, 0);
      x.restore();
    }
  }
  composites.set(owner, { base, structure, vpX, depth, faces, canvas });
  return canvas;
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

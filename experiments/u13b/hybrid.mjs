// Experimental bundle only. The sky plate is decoded before an engine is
// constructed; no fetch, promises or decoding in the renderer's hot loop.
let assets = null;
export function setPilotAssets(value) { assets = value; }
export function pilotAssets(theme) { return theme.id === "midnight-gold" ? assets : null; }

// Prototype: one-point perspective side faces. All facades share one front
// plane, so every side face is painted first and the unchanged fronts cover
// it; side faces only show in gaps and above lower neighbours. The vanishing
// point is the horizon centre. Facade rects, windows and glyphs never move.
export function drawPilotSides(s, city, geom, theme, W, H) {
  const { horizon, scaleY } = geom;
  const vpX = W / 2, moonX = W * theme.moon.x;
  const hairline = Math.max(0.45, Math.min(1.6, H * 0.0015));
  for (const b of city.buildings) {
    const { x: bx, top, w: bw } = geom.buildingRects.get(b.id);
    const right = bx + bw < vpX, left = bx > vpX;
    if (!right && !left) continue;
    const ex = right ? bx + bw : bx;              // front edge the face recedes from
    const k = .06 + .07 * b.depth;              // how far the face recedes toward the VP
    let dx = (vpX - ex) * k;
    const cap = bw * .45;
    if (Math.abs(dx) > cap) dx = Math.sign(dx) * cap;
    const kk = dx / (vpX - ex);                   // keep the slope on the true VP ray
    const backTop = top + (horizon - top) * kk;
    const mat = theme.materials[b.material];
    s.beginPath();
    s.moveTo(ex, top); s.lineTo(ex + dx, backTop); s.lineTo(ex + dx, horizon); s.lineTo(ex, horizon);
    s.closePath();
    const g = s.createLinearGradient(0, top, 0, horizon);
    g.addColorStop(0, mat.top); g.addColorStop(1, mat.bottom);
    s.fillStyle = g; s.fill();
    // Faces turned toward the moon catch a little light; the others fall away.
    const lit = right ? moonX > ex : moonX < ex;
    const [r, gg, bb] = theme.moon.color.match(/\w\w/g).map(h => parseInt(h, 16));
    const shade = s.createLinearGradient(ex, 0, ex + dx, 0);
    if (lit) { shade.addColorStop(0, `rgba(${r},${gg},${bb},.20)`); shade.addColorStop(1, `rgba(${r},${gg},${bb},.08)`); }
    else { shade.addColorStop(0, "rgba(0,0,0,.45)"); shade.addColorStop(1, "rgba(0,0,0,.70)"); }
    s.fillStyle = shade; s.fill();
    // Floor courses converge on the vanishing point.
    s.save(); s.clip();
    s.strokeStyle = "rgba(0,0,0,.28)"; s.lineWidth = hairline;
    const rows = [...new Set(b.windows.map(w => w.y))].sort((a, c) => a - c);
    s.beginPath();
    for (const y of rows) {
      const fy = top + y * scaleY, by = fy + (horizon - fy) * kk;
      s.moveTo(ex, fy); s.lineTo(ex + dx, by);
    }
    s.stroke();
    // Dim side windows on the same floors, foreshortened toward the VP.
    const cols = Math.max(1, Math.min(4, Math.round(Math.abs(dx) / (H * .011))));
    const winH = (b.windows[0]?.height ?? 4) * scaleY;
    s.fillStyle = lit ? `rgba(${r},${gg},${bb},.07)` : "rgba(140,160,200,.035)";
    for (const y of rows) {
      const fy = top + y * scaleY;
      for (let c = 0; c < cols; c++) {
        const t0 = (c + .25) / cols, t1 = (c + .75) / cols;
        const at = (t, yy) => [ex + dx * t, yy + (horizon - yy) * kk * t];
        const [x0, a0] = at(t0, fy), [x1, a1] = at(t1, fy), [, b1] = at(t1, fy + winH), [, b0] = at(t0, fy + winH);
        s.beginPath(); s.moveTo(x0, a0); s.lineTo(x1, a1); s.lineTo(x1, b1); s.lineTo(x0, b0); s.closePath(); s.fill();
      }
    }
    s.restore();
    // Crisp corner where the two faces meet.
    s.fillStyle = lit ? `rgba(${r},${gg},${bb},.18)` : "rgba(0,0,0,.4)";
    s.fillRect(right ? ex - hairline : ex, top, hairline, horizon - top);
  }
}

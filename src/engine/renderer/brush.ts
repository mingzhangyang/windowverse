// One oil-paint brush stroke, shared by the painterly themes.
//
// A flat single-colour dab reads as a digital smudge when enlarged. A real
// stroke carries the marks of its bristles and its ridge of paint, so each
// stroke here is a base stroke plus, when it is wide enough to show them,
// a darker bristle groove and a lighter ridge highlight on one side, with
// their placement varied per stroke (hashed from its position, so it stays
// deterministic). Below ~2 px of width the extra marks would be invisible,
// so narrow strokes stay single.

const parsed = new Map<string, [number, number, number]>();
/** "r,g,b" → numbers (cached; the painterly palettes are small). */
export function rgbOf(rgb: string): [number, number, number] {
  let v = parsed.get(rgb);
  if (!v) {
    const p = rgb.split(",").map(Number);
    v = [p[0] ?? 0, p[1] ?? 0, p[2] ?? 0];
    if (parsed.size > 256) parsed.clear();
    parsed.set(rgb, v);
  }
  return v;
}

const clamp = (v: number) => (v < 0 ? 0 : v > 255 ? 255 : Math.round(v));
function hash(x: number, y: number): number {
  let h = Math.imul(Math.floor(x * 7.3) ^ Math.imul(Math.floor(y * 3.1), 0x27d4eb2d), 0x165667b1);
  h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
}

function line(c: any, x: number, y: number, dx: number, dy: number, bend: number, len: number): void {
  c.beginPath();
  c.moveTo(x - dx * len, y - dy * len);
  c.quadraticCurveTo(x + dy * bend, y - dx * bend, x + dx * len, y + dy * len);
  c.stroke();
}

/** Draw one stroke centred at (x, y). `len` and `wid` in pixels.
 *  The body is a filled brush shape — blunt where the loaded brush lands,
 *  tapering where it lifts — not a round-capped line (which reads as a
 *  vector pill). */
export function brushStroke(
  c: any, x: number, y: number, len: number, wid: number, angle: number,
  r: number, g: number, b: number, alpha: number,
): void {
  const ux = Math.cos(angle), uy = Math.sin(angle);
  const nx = -uy, ny = ux;
  const h = hash(x, y);
  const bend = len * (0.08 + h * 0.1) * (h < 0.5 ? 1 : -1);
  const fill = `rgba(${clamp(r)},${clamp(g)},${clamp(b)},${alpha.toFixed(3)})`;
  if (wid < 2 || len < wid) {
    // too small to show a shape: a plain short line
    c.lineWidth = wid;
    c.strokeStyle = fill;
    line(c, x, y, ux, uy, bend, len * 0.5);
    return;
  }
  // centreline P(t) on a quadratic, half-width profile w(t)
  const N = 6;
  const px: number[] = [], py: number[] = [], pw: number[] = [];
  for (let i = 0; i <= N; i++) {
    const t = i / N, s = t - 0.5;
    const bow = (1 - 4 * s * s) * bend;
    px.push(x + ux * s * len + nx * bow);
    py.push(y + uy * s * len + ny * bow);
    const prof = t < 0.18 ? 0.72 + (t / 0.18) * 0.28 : 1 - Math.pow((t - 0.18) / 0.82, 2) * 0.78;
    pw.push(wid * 0.5 * prof);
  }
  c.fillStyle = fill;
  c.beginPath();
  for (let i = 0; i <= N; i++) {
    const X = px[i]! + nx * pw[i]!, Y = py[i]! + ny * pw[i]!;
    if (i) c.lineTo(X, Y); else c.moveTo(X, Y);
  }
  for (let i = N; i >= 0; i--) c.lineTo(px[i]! - nx * pw[i]!, py[i]! - ny * pw[i]!);
  c.closePath();
  c.fill();
  // bristle grooves (two, darker) and a ridge highlight (lighter), each a
  // polyline along the stroke at its own offset from the centreline
  const along = (off: number, from: number, to: number) => {
    c.beginPath();
    for (let i = from; i <= to; i++) {
      const X = px[i]! + nx * pw[i]! * off, Y = py[i]! + ny * pw[i]! * off;
      if (i === from) c.moveTo(X, Y); else c.lineTo(X, Y);
    }
    c.stroke();
  };
  c.lineWidth = Math.max(0.5, wid * 0.11);
  c.strokeStyle = `rgba(${clamp(r * 0.76)},${clamp(g * 0.76)},${clamp(b * 0.8)},${(alpha * 0.6).toFixed(3)})`;
  along(-0.2 - h * 0.25, 0, N - 1);
  if (wid >= 4) along(0.3 + h * 0.2, 1, N); // a second groove only where it shows
  const lift = 0.24 + h * 0.14;
  c.lineWidth = Math.max(0.5, wid * 0.14);
  c.strokeStyle = `rgba(${clamp(r + (255 - r) * lift)},${clamp(g + (255 - g) * lift)},${clamp(b + (255 - b) * lift)},${(alpha * 0.62).toFixed(3)})`;
  along(h < 0.5 ? 0.62 : -0.62, 0, Math.round(N * 0.6));
}

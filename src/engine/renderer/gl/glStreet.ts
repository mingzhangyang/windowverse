// U20b · Two banks, one decorative clock. All dimensions are scene pixels.
// Lines have round ends, with coincident endpoints for discs. Radius zero
// denotes a box. The same small set of instances works at export resolution.
type RGB = readonly [number, number, number];
export type Stroke = [x: number, y: number, x2: number, y2: number, radius: number, colour: RGB];
const ink: RGB = [0.001, 0.002, 0.006];
const steel: RGB = [0.022, 0.034, 0.059];
const gold: RGB = [1.5, 0.67, 0.19];
const red: RGB = [3.6, 0.035, 0.008];

// Integrate constant acceleration for the two ramps. The bus travels
// exactly one padded width per cycle, wrapping only when wholly offscreen.
export function busAt(ms: number, W: number, H: number, signalX: number, viewX = W / 2) {
  // Keep the loop span independent of the camera. At the display's 0.5x
  // clamp the viewport covers 2W; include the entire bus and AA on either side.
  const speed = H * 0.047, pad = W * 0.5 + Math.max(H * 0.09, H * 41 / 720 + 2);
  const span = W + 2 * pad;
  const stop = 3, go = 5.6, ramp = 1.5;
  const period = span / speed + go - stop + ramp;
  const t = (ms / 1000) % period;
  const delta = t < stop ? t - stop : Math.max(0, t - go);
  const u = Math.abs(delta);
  const distance = speed * Math.sign(delta) * (u < ramp ? u * u / (2 * ramp) : u - ramp / 2);
  const x = signalX - H * 0.012 + distance;
  // Pick an equivalent periodic position around the inverse-projected view
  // centre. Camera pan changes only the offscreen seam, never the phase.
  const front = x + span * Math.round((viewX - x) / span);
  const light = t >= go || t < 0.8 ? "green" : t < 1.8 ? "amber" : "red";
  return { front, light, period };
}

export function transit(ms: number, W: number, H: number, horizon: number, signalX: number, viewX = W / 2): Stroke[] {
  const { front, light } = busAt(ms, W, H, signalX, viewX);
  const s = H / 720, y = horizon - s;
  // Separate transit signal on the river side of the through lanes.
  const out: Stroke[] = [
    [signalX, y, signalX, y - 14 * s, 0.86 * s, ink],
    [signalX, y - 15 * s, signalX, y - 22 * s, 2.3 * s, ink],
    [signalX - 2 * s, y - 24 * s, signalX + 2 * s, y - 24 * s, 0.5 * s, steel],
  ];
  for (const [name, dy, colour] of [["red", 22, red], ["amber", 18.5, gold], ["green", 15, [0.02, 2.6, 0.95]]] as const) {
    const cy = y - dy * s;
    out.push([signalX, cy, signalX, cy, 1.34 * s, light === name ? colour : steel]);
  }

  // Low-floor night bus. The rear door and driver break up the lit saloon.
  const box = (x: number, top: number, w: number, h: number, colour: RGB) =>
    out.push([front + x * s, y + top * s, front + (x + w) * s, y + (top + h) * s, 0, colour]);
  const body: RGB = [0.018, 0.135, 0.17];
  box(-41, -13, 41, 11.5, ink);
  box(-40, -13.5, 39, 1.5, [0.26, 0.34, 0.37]);
  box(-31, -14.5, 12, 1, steel);
  box(-41, -6, 41, 4, body);
  box(-41, -4, 41, 0.8, [0.44, 0.33, 0.19]);
  for (let i = 0; i < 7; i++) {
    const x = -39 + 5 * i;
    box(x, -11, 4, 4.4, i === 2 ? steel : [0.62, 0.42, 0.21]);
    if (i === 2) box(x, -7, 4, 5.5, ink);
    if (i === 1 || i === 4) box(x + 1, -8.5, 2, 2, steel);
  }
  box(-4, -11, 4, 1.7, gold);
  box(-4, -8.5, 4, 3.5, [0.18, 0.32, 0.38]);
  for (const dx of [-33, -8]) {
    const x = front + dx * s;
    out.push([x, y - 2 * s, x, y - 2 * s, 2.45 * s, ink], [x, y - 2 * s, x, y - 2 * s, s, steel]);
  }
  box(-41, -5, 1.6, 2, red);
  box(-2, -4.5, 2, 1.8, [2, 1.6, 0.98]);
  return out;
}

// A pair walking east and a faster lone walker heading west. Phase follows
// distance so partners can share a pace without marching in lockstep.
export function promenade(ms: number, W: number, H: number, shore: number, variation: number): Stroke[] {
  const out: Stroke[] = [];
  // The foreground can pull back much further than the display. A round
  // trip with eased turns avoids teleportation even if the ends are visible,
  // without making walkers wait for a huge offscreen loop to return.
  const pad = W * 0.18 + H * 0.06, span = W + 2 * pad;
  const t = (ms - 4000) / 1000;
  for (let i = 0; i < 3; i++) {
    const initialDir = i === 2 ? -1 : 1;
    const s = H / 720 * [1, 0.91, 1.06][i]!;
    const travel = t * H * (i === 2 ? 0.031 : 0.024);
    const x0 = W * (i === 2 ? 0.83 : 0.145) + (variation - 0.5) * W * 0.04 + (i === 1 ? 17 * s : 0);
    const cycle = 2 * span;
    const u = ((x0 + pad + initialDir * travel) % cycle + cycle) % cycle;
    const p = Math.min(u, cycle - u);
    const d = Math.min(p, span - p), turn = H * 0.012;
    const eased = d < turn ? (d * d / turn + turn) / 2 : d;
    const x = (p < span / 2 ? eased : span - eased) - pad;
    const dir = initialDir * (u < span ? 1 : -1) * Math.min(1, d / turn);
    const y = shore + s * (i === 2 ? 4 : 3);
    const line = (a: number, b: number, c: number, d: number, r: number, colour: RGB) =>
      out.push([x + dir * a * s, y - b * s, x + dir * c * s, y - d * s, s * r, colour]);
    // Smooth the turnaround but keep the planted foot moving backwards
    // at ground speed through the middle of its support phase.
    const phase = travel / (s * 3.8) + 2 * i + variation * 6;
    const swing = Math.sin(phase), bob = 0.7 * swing * swing;
    const hip = 16 - bob, shoulder = 27 - bob;
    const coat: RGB = i === 1 ? [0.085, 0.019, 0.013] : i === 2 ? [0.008, 0.027, 0.042] : [0.012, 0.015, 0.026];
    const rim: RGB = [0.22, 0.125, 0.057];
    line(-10, 0, 7, 0, 1, ink);
    for (const side of [-1, 1]) {
      const foot = side * 3.9 * Math.asin(0.98 * swing);
      const lift = Math.max(0, side * Math.cos(phase));
      const knee = foot * 0.46 + 3 * lift;
      const leg = side === 1 ? [0.004, 0.007, 0.016] as const : ink;
      line(0, hip, knee, 8.6, 1.65, leg);
      line(knee, 8.6, foot, 1.4 + 2.6 * lift, 1.25, leg);
      line(foot, 1 + 2.6 * lift, foot + 2, 1 + 2.6 * lift, 1, leg);
    }
    line(0, hip, 1, shoulder, 3.8, coat);
    line(0, hip + 0.5, 0, hip + 2, i === 1 ? 5 : 4.2, coat);
    line(1.7, shoulder + 1, 2.2, shoulder + 5, 1.8, rim);
    line(1, shoulder + 4, 1, shoulder + 6, 2.9, ink);
    if (i === 1) line(-1, shoulder + 6, -3, shoulder + 1, 1.8, ink);
    line(-0.8, shoulder + 8.2, 2, shoulder + 8.6, 0.5, rim);
    line(-2, shoulder + 1.6, 3, shoulder + 1.2, 1, i === 1 ? rim : steel);
    line(0, shoulder, -2 * swing, hip + 5.5, 1.65, ink);
    line(-2 * swing, hip + 5.5, 1 - 5 * swing, hip + 1, 1.35, ink);
    line(-2, shoulder + 0.8, -2 - 2 * swing, hip + 6, 0.55, steel);
    line(-2.4, shoulder + 1, -3.9, shoulder - 0.7, 0.55, rim);
    if (i === 2) line(-4, shoulder - 2, -5, hip + 3, 2.6, steel);
  }
  return out;
}

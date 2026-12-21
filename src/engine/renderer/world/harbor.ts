// Harbor Lights. Longitudes are measured from +Z, so the beam passes the
// viewer at 0s, east at 2s, inland at 4s and west at 6s (harborBeam.ts).
import type { HarborRoof } from "../../city/harborArchitecture";

export interface Beacon { x: number; y: number; z: number }

export function beaconDirection(ms: number, reduced = false): readonly [number, number] {
  const angle = (reduced ? 6000 : ms % 8000) * Math.PI / 4000;
  return [Math.sin(angle), Math.cos(angle)];
}

// Extra materials in harborShaders.ts. As with the tower facades, all
// positions, including the roof teeth, are independent of the camera.
const SHAFT = 20, METAL = 21, SLATE = 22, GLASS = 23, LENS = 24, RED = 25;

export function harborBuilding(batch: number[], x: number, h: number, z: number,
  w: number, d: number, roof: HarborRoof, scale: number): Beacon | undefined {
  function part(cx: number, base: number, cz: number, width: number, height: number,
    depth: number, kind: number, tone = 0, taper = 0, offset = 0, pitch = 0) {
    batch.push(cx, base + height / 2, cz, kind, width, height, depth, tone,
      taper, offset, pitch, 0, 0, 0, 0, 0);
  }
  const front = z + d / 2;
  part(x, h, z, w + 3, 2, d + 3, METAL);
  part(x, h + 2, z, w + 4, 1, d + 4, SLATE);
  if (roof.kind === "warehouse") {
    // Long slate slope and a steeper glazed north light. Collapse the
    // gable's upper edge to the common ridge, at 74% of the bay width.
    const bay = w / roof.bays, rise = roof.rise - 4;
    for (let i = 0; i < roof.bays; i++) {
      const left = x - w / 2 + i * bay;
      part(left + bay / 2, h + 3, z, bay, rise, d, METAL, .25, 1, bay * .24);
      const ridge = left + .74 * bay;
      part(left + .37 * bay, h + 3 + rise / 2, z, .74 * bay, 1, d + 3, SLATE, 0, 0, 0, rise / (.74 * bay));
      part(ridge + .13 * bay, h + 3 + rise / 2, z, .26 * bay, 1, d + 3, GLASS, i, 0, 0, -rise / (.26 * bay));
      part(ridge, h + 2.9, front, 1.2, rise, 1.5, SLATE);
      part(ridge - .22 * bay, h + 6, front, bay * .29, 4, .9, GLASS, i);
    }
    return;
  }

  // Keep the keeper's house on its authored lot. Its breakwater runs
  // west into the mouth of the harbour so even a narrow lens can frame
  // the light and all four letter facades together.
  const arm = 140 * scale;
  part(x - arm / 2, -7, z, arm, 16, d * .65, METAL);
  x -= arm;
  part(x, -7, z, w * .62, h + 7, d * 1.25, 27);
  const gate = z + d * .625;
  part(x, 0, gate, 18, 25, 2, SLATE);
  part(x, 0, gate + 1, 14, 22, 1, METAL);
  part(x, 22, gate + 1, 19, 2, 6, SLATE);
  part(x, 20, gate + 2, 7, 2, 1, 4, 2);
  for (const level of [39, 68]) for (const dx of [-14, 14]) {
    part(x + dx, level, gate, 8, 13, 2, SLATE);
    part(x + dx, level + 2, gate + 1, 4.5, 9, .5, 4, dx * (level - 54) > 0 ? 1.8 : .24);
  }
  part(x, h - 6, z, w * .66, 6, d * 1.34, SLATE);

  // One closed radial sector per instance, with the rear face collapsed
  // onto the centre line. Inner radius > 0 gives the gallery handrail.
  const count = 16;
  function drum(base: number, height: number, radius: number, top: number, kind: number, inner = 0) {
    for (let i = 0; i < count; i++) {
      const angle = 2 * Math.PI * i / count;
      batch.push(x, base + height / 2, z, kind, 2 * radius, height, 2 * radius, 0,
        Math.sin(angle), Math.cos(angle), top / radius, 1,
        0, inner / radius, Math.sin(Math.PI / count), Math.cos(Math.PI / count));
    }
  }
  const rise = roof.rise, r = w * .27, lens = h + .78 * rise, deck = h + .7 * rise;
  drum(h, 10, r * 1.08, r, METAL);
  drum(h + 10, deck - 22 - h, r, r * .56, SHAFT);
  drum(deck - 12, 8, r * .56, r * .88, METAL);
  drum(deck - 4, 4, r, r, RED);
  drum(deck, 9, r * .64, r * .64, SLATE);
  drum(deck + 9, 2 * (lens - deck - 9), r * .58, r * .58, LENS);
  const cap = 2 * lens - deck - 9;
  drum(cap, 6, r * .68, r * .68, METAL);
  drum(cap + 6, 24, r * .82, 2, RED);
  part(x, cap + 30, z, 1.5, h + rise - cap - 30, 1.5, METAL);
  drum(deck + 10, 1, r * .95, r * .95, METAL, r * .91);
  for (let i = 0; i < count; i++) {
    const a = Math.PI * 2 * i / count, dx = Math.sin(a) * r, dz = Math.cos(a) * r;
    part(x + .93 * dx, deck, z + .93 * dz, 1.2, 10, 1.2, METAL);
    if (i % 2 === 0) part(x + .58 * dx, deck + 9, z + .58 * dz, 2, cap - deck - 9, 2, METAL);
  }
  return { x, y: lens, z };
}

/** Rub rails, paired mooring bitts, timber piles and port/starboard
 * channel markers. Near silhouettes stay well below the track's limit. */
export function harborQuay(batch: number[], cx: number, nearZ: number, beacon: Beacon) {
  function box(x: number, y: number, z: number, w: number, h: number, d: number, kind: number, value = 0) {
    batch.push(x, y, z, kind, w, h, d, value, 0, 0, 0, 0, 0, 0, 0, 0);
  }
  // Two ranks of headlands behind the docks. Their pitched volumes
  // hide the ground plane's far edge as the camera descends.
  for (let row = 0; row < 2; row++) {
    const ridge = (i: number) => 175 + row * 130 + 66 * Math.sin(i * .31 + row)
      + 29 * Math.cos(i * .74 - row) + 13 * Math.sin(i * 1.65) + 6 * Math.sin(i * 3.13);
    for (let i = -46; i < 46; i++) {
      const a = ridge(i), b = ridge(i + 1), height = (a + b) / 2;
      // Adjacent spans share the same endpoint. Bury the bottom edge
      // far enough below ground for a continuous silhouette.
      batch.push(cx + (i + .5) * 100, height / 2 - 25, -1550 - row * 1060, 28,
        100, height + 50, 550, row, 0, 0, (b - a) / 100, 0, 0, 0, 0, 0);
    }
  }
  box(cx, 3, nearZ + 6, 4000, 2, 14, METAL);
  for (let i = -7; i <= 7; i++) {
    const x = cx + 62 + i * 145;
    box(x, 5, nearZ + 6, 18, 2, 8, SLATE);
    box(x, 3, nearZ + 13, 8, 1.2, .8, 4, 1.3);
    for (const s of [-5, 5]) {
      box(x + s, 9, nearZ + 6, 4, 8, 4, METAL);
      box(x + s, 13, nearZ + 6, 6, 1, 6, SLATE);
    }
  }
  for (const side of [-1, 1]) {
    const x = beacon.x + 76 + side * 33;
    box(x, -3, 28, 16, 9, 56, METAL);
    box(x, 5, 51, 4, 14, 4, SLATE);
    box(x, 12, 51, 3, 4, 3, 26, side);
    for (const z of [8, 30, 52]) box(x - side * 8, -2, z, 3, 13, 3, METAL);
  }
}

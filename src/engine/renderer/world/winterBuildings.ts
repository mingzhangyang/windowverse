import type { WinterRoof } from "../../city/winterArchitecture";

// The pane-bearing wall stays in the standard batch. On roof instances the
// four unused grid floats describe taper towards the ridge and panel pitch.
const WALL = 12, SLATE = 13, SNOW = 14, METAL = 15, GLASS = 16, LIGHT = 4;

export function winterBuilding(batch: number[], x: number, h: number, z: number,
  w: number, d: number, roof: WinterRoof, station: boolean, index: number) {
  function part(cx: number, base: number, cz: number, width: number, height: number,
    depth: number, material: number, taperX = 0, taperZ = 0, pitch = 0, energy = 0) {
    batch.push(cx, base + height / 2, cz, material, width, height, depth, energy,
      taperX, taperZ, pitch, 0, 0, 0, 0, 0);
  }
  const front = z + d / 2;
  const snow = 2.5 + (index * 7 % 5) * .28;
  const ridge = h + roof.rise;
  part(x, h, z, w + 3, 1.6, d + 3, METAL);

  if (roof.kind === "hip") {
    // Nested hips leave a dark fascia below the snow. Both end planes
    // incline towards a short horizontal ridge, including from the rear.
    const rise = roof.rise - 3 - snow;
    part(x, h + 1.6, z, w + 5, rise, d + 5, SLATE, .45, 1);
    part(x, h + 1.6 + snow, z, w + 5.6, rise, d + 5.6, SNOW, .45, 1);
    part(x, ridge - 1.6, z, w * .56, 1.6, 3.2, SNOW);
    // Small projecting dormers break up the long snow slope. Each
    // sill sits above the last mapped pane, inside the eaves.
    for (const side of (index % 2 ? [-1, 1] : [0])) {
      const dx = x + side * w * .185;
      const face = front - 3, sill = h + roof.rise * .31;
      part(dx, h + 2, face - 5, 13, sill - h + 8, 10, WALL);
      part(dx, sill, face, 8, 7, .7, GLASS);
      for (const i of [-1, 1]) {
        part(dx + i * 1.9, sill + .6, face + .4, 2.6, 5.6, .3, LIGHT, 0, 0, 0, .45);
      }
      part(dx, sill + 10, face - 5, 15, 1, 12, SLATE);
      part(dx, sill + 11, face - 5, 15, 2, 12, SNOW);
    }
    // Two flues emerging from opposite ends of the rear pitch.
    for (const side of [-1, 1]) {
      const cx = x + side * w * .32, cz = z - d * .25;
      const top = ridge + 2 + 3 * ((index + side + 1) % 3);
      part(cx, h, cz, 6, top - h, 5, WALL);
      part(cx, top, cz, 7.5, 1.6, 6.5, METAL);
      part(cx, top + 1.6, cz, 7.8, 1, 6.8, SNOW);
    }
    return;
  }

  // Extend both roof leaves beyond the gable wall. The outer overhang
  // drops to the cornice, while the inner edges meet along the same line.
  const run = w / 2 + 2.5, peak = station ? h + roof.rise * .62 : ridge;
  const rise = peak - h - 4 - snow;
  part(x, h + 1.6, z, w, rise + .4, d, WALL, w / (2 * run));
  for (const side of [-1, 1]) {
    const cx = x + side * run / 2, slope = -side * rise / run;
    const base = h + 1.6 + rise / 2;
    part(cx, base, z, run, 2, d + 6, SLATE, 0, 0, slope);
    part(cx, base + 2, z, run, snow, d + 6.4, SNOW, 0, 0, slope);
  }
  part(x, peak - 1.6, z, 2.4, 1.6, d + 6.4, SNOW);
  // Recessed attic mullions and a sill above the last row of windows.
  const sill = h + rise * .25;
  part(x, sill, front, 11, 9, 1.2, GLASS);
  for (const side of [-1, 1]) {
    part(x + side * 2.3, sill + 1, front + .65, 3.3, 6.5, .3, LIGHT, 0, 0, 0, index % 3 ? .65 : .19);
  }
  part(x, sill - 1, front + .8, 13, 1.2, 2, SNOW);
  if (station) {
    // A lantern visible from all four sides and a pyramidal steeple.
    part(x, peak - 11, z, 16, 13, 16, WALL);
    part(x, peak + 2, z, 13, 7, 13, LIGHT, 0, 0, 0, .8);
    for (const i of [-1, 1]) for (const j of [-1, 1]) {
      part(x + i * 6.4, peak + 2, z + j * 6.4, 2, 7, 2, METAL);
    }
    part(x, peak + 9, z, 22, 12, 22, SLATE, 1, 1);
    part(x, peak + 11, z, 22, 12, 22, SNOW, 1, 1);
    part(x, peak + 21, z, 1.4, ridge - peak - 21, 1.4, METAL);
    // Covered platform and exposed steel columns.
    part(x, 16, front + 8, w + 4, 2, 16, METAL);
    part(x, 18, front + 8, w + 5, 1.8, 17, SNOW);
    for (const i of [-3, -1, 1, 3]) {
      part(x + i * w * .15, 0, front + 14, 1.6, 16, 1.6, METAL);
    }
  } else if (index % 3 !== 2) {
    const cx = x + (index % 2 ? 1 : -1) * w * .28;
    part(cx, h, z, 5, rise * .9, 6, WALL);
    part(cx, h + rise * .9, z, 6, 1.5, 7, SNOW);
  }
}

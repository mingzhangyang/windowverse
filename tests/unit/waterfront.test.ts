import { describe, expect, it } from "vitest";
import { ASPECTS, LAYOUTS, letterShow } from "../../experiments/u26f-world-city/show";
import { cityForShow } from "../../src/engine/animation/schedule";
import { CityLightEngineImpl } from "../../src/engine/engine";
import type { GlyphSnapshot } from "../../src/engine/glyph/glyph";
import { createTrack, scriptFrom } from "../../src/engine/renderer/world/track";
import { buildWorld, paneRect, stride, worldConfig } from "../../src/engine/renderer/world/world";
import { crownHeight, ferryOffsetAt, planGrid, podiumHeight } from "../../src/engine/renderer/world/waterfront/build";
import { residentialWorld } from "../../src/engine/renderer/world/waterfront/kit";
import { redraw, resample } from "../../src/engine/renderer/world/strokes/pixelGlyphs";
import { shoreFS, solidFS } from "../../src/engine/renderer/world/waterfront/shaders";

/** The comparison letter on the sixteen-cell grid. Without a DOM there is no
 *  pixel font, so a full 11 × 11 block stands in for every character. */
async function residence(text = "我想你了", mode?: "scroll", width = 11, height = 11) {
  const cfg = worldConfig(letterShow());
  cfg.scenes = [{ ...cfg.scenes[0]!, text }];
  cfg.typography.matrixSize = 16;
  if (mode) cfg.playback.mode = mode;
  const engine = new CityLightEngineImpl(undefined, true);
  engine.glyphs = new Map([...text].map((char): [string, GlyphSnapshot] => [char, {
    char, size: 16, fontId: "test", glyphVersion: cfg.glyphVersion, width, height, data: Array(width * height).fill(1),
  }]));
  await engine.load(cfg);
  const { pane } = scriptFrom(engine);
  return { engine, pane, world: residentialWorld(engine.city!, engine.units, pane) };
}
const boxes = (data: Float32Array) => Array.from({ length: data.length / stride }, (_, i) => data.subarray(i * stride, (i + 1) * stride));

describe("residential waterfront", () => {
  it("builds every window that carries writing, level across the towers", async () => {
    const { engine, world } = await residence();
    try {
      const lit = engine.units.flatMap((u) => u.map.placements.filter((p) => p.brightness > 0));
      expect(lit.length).toBe(4 * 121);
      for (const p of lit) expect(world.indices.has(`${p.buildingId}:${p.row}:${p.col}`)).toBe(true);
      // Addresses are dense and unique, and no larger than the authored set.
      const slots = [...world.indices.values()];
      expect(Math.max(...slots)).toBeLessThan(buildWorld(engine.city!).indices.size);
      const grids = planGrid(engine.city!, engine.units);
      const floors = engine.city!.buildings.filter((b) => b.isDisplay).map((b) => {
        const g = grids.get(b.id)!, low = paneRect(world, `${b.id}:${g.row + g.rows - 1}:${g.col}`)!, top = paneRect(world, `${b.id}:${g.row}:${g.col}`)!;
        const f = world.facades.get(b.id)!;
        expect(low.y0).toBeGreaterThan(podiumHeight);
        expect(top.y1).toBeLessThan(f.top);
        // Centred, with room for the corner on both sides.
        const right = paneRect(world, `${b.id}:${g.row}:${g.col + g.cols - 1}`)!.x1;
        expect(low.x0 - f.left).toBeGreaterThan(3);
        expect(low.x0 - f.left).toBeCloseTo(f.left + b.width * world.scale * .935 - right, 3);
        return low.y0;
      });
      expect(Math.max(...floors) - Math.min(...floors)).toBeLessThan(1e-6);
    } finally { engine.destroy(); }
  });
  it("uses larger windows for a page of single characters, all of them for a moving line", async () => {
    const page = await residence(), line = await residence("我想你了", "scroll");
    try {
      const wide = page.world.facades.get("gallery")!, plain = line.world.facades.get("gallery")!;
      expect(wide.pitchX / plain.pitchX).toBeGreaterThan(1.2);
      expect(plain.rows).toBe(line.engine.city!.buildings.find((b) => b.id === "gallery")!.windowRows);
    } finally { page.engine.destroy(); line.engine.destroy(); }
  });
  it("keeps the stone in front of the glass off the writing", async () => {
    const { engine, world } = await residence();
    try {
      for (const tower of engine.city!.buildings.filter((b) => b.isDisplay)) {
        const f = world.facades.get(tower.id)!, g = planGrid(engine.city!, engine.units).get(tower.id)!;
        const start = world.indices.get(`${tower.id}:${g.row}:${g.col}`)!, first = paneRect(world, `${tower.id}:${g.row}:${g.col}`)!;
        const x0 = (first.x0 + first.x1) / 2, y0 = (first.y0 + first.y1) / 2;
        let piers = 0, slabs = 0;
        for (const b of boxes(world.instances)) {
          if (b[3] !== 48 || b[14] !== start) continue;
          // Stone reads the light of the windows around it by this grid.
          expect(b.slice(8, 14)).toEqual(new Float32Array([x0, y0, f.pitchX, f.pitchY, f.cols, f.rows]));
          const [x, y, w, h] = [b[0]!, b[1]!, b[4]!, b[5]!];
          if (w > h) {
            const row = Math.round((y0 - y) / f.pitchY);
            expect(Math.abs(y0 - row * f.pitchY - y)).toBeGreaterThan((h + f.paneH) / 2);
            // From afar the wall paints the ledge: it must know the gap that
            // the ledge lies in, and that it lies in the middle of it.
            expect(b[15]).toBeCloseTo(f.pitchY - f.paneH, 4);
            expect(((y0 - y) / f.pitchY % 1 + 1) % 1).toBeCloseTo(.5, 4);
            slabs++;
          } else if (x > x0 && x < x0 + (f.cols - 1) * f.pitchX) {
            // A bay pier may take a tenth of the window on either side.
            const col = Math.round((x - x0) / f.pitchX), over = (w + f.paneW) / 2 - Math.abs(x0 + col * f.pitchX - x);
            expect(over).toBeLessThan(f.paneW * .1);
            piers++;
          }
        }
        expect(piers).toBeGreaterThan(2);
        expect(slabs).toBeGreaterThan(5);
      }
    } finally { engine.destroy(); }
  });
  it("leaves no ledge on the towers' fronts that would shrink to a flickering line", async () => {
    // Ledges a pixel high come and go as the camera moves. The vertex shader
    // takes them out in time, if they say what they are: kind 48, or 43 with
    // the distance to the floor line.
    const { engine, world } = await residence();
    try {
      let below = 0;
      for (const b of engine.city!.buildings.filter((t) => t.isDisplay)) {
        const f = world.facades.get(b.id)!, right = f.left + b.width * world.scale;
        for (const p of boxes(world.instances)) {
          const [x, y, z, kind, w, h, d] = p as unknown as number[];
          if (kind! >= 50 || x! < f.left || x! > right || Math.abs(z! + d! / 2 - f.z) > 6 || h! > 2.5 || w! < 5 * h! || y! + h! / 2 > f.top - 1) continue;
          expect(kind === 48 || (kind === 43 && p[8] !== 0), `kind ${kind} at ${x!.toFixed(0)}, ${y!.toFixed(0)}`).toBe(true);
          if (kind === 43) below++;
        }
      }
      expect(below).toBeGreaterThan(20);
    } finally { engine.destroy(); }
  });
  it("lets nothing else stand in front of the writing, whatever its height", async () => {
    for (const [text, mode, w, h] of [["我想你了", undefined, 11, 11], ["Love", undefined, 9, 19], ["我想你了", "scroll", 11, 11]] as const) {
      const { engine, world } = await residence(text, mode, w, h);
      try {
        const front = world.plane + .8;
        // A moving line may cross every window of its rows.
        const rows = mode ? engine.city!.buildings.filter((b) => b.isDisplay).flatMap((b) => Array.from({ length: b.windowRows }, (_, r) => `${b.id}:${r}:9`))
          : [...new Set(engine.units.flatMap((u) => u.map.placements.map((p) => `${p.buildingId}:${p.row}:${p.col}`)))];
        const panes = rows.map((k) => paneRect(world, k)!);
        for (const b of boxes(world.instances)) {
          const [x, y, z, kind, bw, bh, bd] = b as unknown as number[];
          if (kind === 48 || z! + bd! / 2 <= front || z! - bd! / 2 > world.lampZ || y! + bh! / 2 < podiumHeight) continue;
          for (const p of panes) {
            const across = Math.min(x! + bw! / 2, p.x1) - Math.max(x! - bw! / 2, p.x0), up = Math.min(y! + bh! / 2, p.y1) - Math.max(y! - bh! / 2, p.y0);
            expect(Math.min(across, up), `kind ${kind} at ${x!.toFixed(0)}, ${y!.toFixed(0)}`).toBeLessThan(.6);
          }
        }
      } finally { engine.destroy(); }
    }
  });
  it("stands every crown on its roof line", async () => {
    // A pier that starts on the roof must not end in mid-air on the floors
    // below it. What runs down to the podium belongs to the tower itself.
    const { engine, world } = await residence();
    try {
      for (const b of engine.city!.buildings.filter((t) => t.isDisplay)) {
        const f = world.facades.get(b.id)!, right = f.left + b.width * world.scale;
        const crown = boxes(world.instances).filter((p) => p[0]! > f.left && p[0]! < right && Math.abs(p[2]! - f.z) < 60 && p[1]! + p[5]! / 2 > f.top + 5 && p[3] !== 8);
        expect(crown.length, b.id).toBeGreaterThan(8);
        for (const p of crown) expect(p[1]! - p[5]! / 2, `${b.id}, kind ${p[3]}`).toBeGreaterThan(f.top - 1);
      }
    } finally { engine.destroy(); }
  });
  it("opens on a window that exists", async () => {
    const { engine } = await residence();
    try {
      const g = planGrid(engine.city!, engine.units).get("atrium")!;
      expect(g.row).toBeGreaterThan(0);
      const missing = `atrium:0:${g.col}`;
      const world = residentialWorld(engine.city!, engine.units, missing);
      const shown = world.standIns!.get(missing)!;
      expect(paneRect(world, missing)).toEqual(paneRect(world, shown));
      expect(world.focus).toBe(world.indices.get(shown));
      const written = new Set(engine.units.flatMap((u) => u.map.placements.map((p) => `${p.buildingId}:${p.row}:${p.col}`)));
      expect(written.has(shown)).toBe(false);
    } finally { engine.destroy(); }
  });
  it("keeps the gardens below the writing and tall trees behind the lamps", async () => {
    const { engine, world } = await residence();
    try {
      let trees = 0;
      for (const b of boxes(world.instances)) {
        if (b[3] !== 8 || b[7]! >= 1) continue; // whole seeds stand on roofs
        if (b[2]! < world.plane - 100) continue; // on the rise behind the towers
        const top = b[1]! + b[5]! / 2;
        expect(top).toBeLessThan(podiumHeight);
        if (top < 25) continue; // lower than a lamp
        expect(b[2]).toBeLessThan(world.lampZ);
        trees++;
      }
      expect(trees).toBeGreaterThan(30);
    } finally { engine.destroy(); }
  });
  it("lights the bank where the lamp posts stand", async () => {
    // The shaders compute the lamps themselves, for pools and reflections.
    const [, swing, turn] = /lamp=centre\+(\d+)\.\*sin\(centre\*(\.\d+)\)/.exec(shoreFS)!;
    expect(solidFS).toContain(`lamp=centre+${swing}.*sin(centre*${turn})`);
    const { engine, world } = await residence();
    try {
      const posts = boxes(world.instances).filter((b) => b[3] === 4 && Math.abs(b[2]! - world.lampZ) < 1e-4);
      expect(posts.length).toBeGreaterThan(20);
      for (const post of posts) {
        const x = post[0]!;
        const centre = (Math.floor(x / world.lampSpacing) + .5) * world.lampSpacing;
        expect(x).toBeCloseTo(centre + Number(swing) * Math.sin(centre * Number(turn)), 2);
      }
    } finally { engine.destroy(); }
  });
  it("centres the four towers in every frame shape", async () => {
    const { engine, world } = await residence();
    try {
      const track = createTrack(world, scriptFrom(engine));
      expect(track.centre).toBe(world.cx);
      for (const aspect of Object.values(ASPECTS)) {
        const b = track.extent(aspect)!;
        expect(Math.min(b.top, b.left, 1 - b.right, 1 - b.bottom)).toBeGreaterThan(0);
      }
      const wide = track.extent(16 / 9)!;
      expect(wide.right - wide.left).toBeGreaterThan(.6);
      expect(wide.bottom).toBeLessThan(.61);
      expect(Math.max(...["west-hall", "atrium"].map((id) => world.facades.get(id)!.top + crownHeight(id)))).toBeLessThan(560);
    } finally { engine.destroy(); }
  });
  it("reconstructs the same scene and boat position after a seek", async () => {
    const a = await residence(), b = await residence();
    try {
      expect(a.world.instances).toEqual(b.world.instances);
      expect(ferryOffsetAt(0)).toBe(0);
      expect(ferryOffsetAt(17000)).toBe(-102);
    } finally { a.engine.destroy(); b.engine.destroy(); }
  });
  it("never touches a city that did not ask for it", () => {
    for (const layout of Object.values(LAYOUTS)) {
      const world = buildWorld(cityForShow(letterShow("16:9", false, layout)));
      expect(world.skin).toBeUndefined();
      expect(world.standIns).toBeUndefined();
    }
  });
});

describe("pixel glyphs", () => {
  const m = (...rows: string[]) => rows.map((r) => [...r].map((c) => c === "#" ? 1 : 0));
  it("doubles a letter without doubling its stroke", () => {
    expect(redraw(m("#.", "##"))).toEqual(m("#..", "#..", "###"));
    // A diagonal is joined through its middle; a corner is not cut.
    expect(redraw(m("#.", ".#"))).toEqual(m("#..", ".#.", "..#"));
    expect(redraw(m("##", "#."))).toEqual(m("###", "#..", "#.."));
    // A crossing of two diagonals stays open rather than guessing.
    expect(redraw(m("##", "##"))).toEqual(m("###", "#.#", "###"));
  });
  it("averages a finer drawing onto the window grid", () => {
    const s = (size: number, data: number[]): GlyphSnapshot => ({ char: "❤", size, fontId: "t", glyphVersion: "1", width: size, height: size, data });
    expect(resample(s(4, [1, 1, 0, 0, 1, 1, 0, 0, 0, 0, 0, 1, 0, 0, 1, 0]), 2)).toEqual([[1, 0], [0, .5]]);
    const even = resample(s(24, Array(576).fill(.5)), 16);
    expect(even).toHaveLength(16);
    for (const row of even) for (const v of row) expect(v).toBeCloseTo(.5, 6);
  });
});

import { describe, expect, it } from "vitest";
import { CityLightEngineImpl } from "../../src/engine/engine";
import { FINDS, KEEPSAKES } from "../../src/engine/renderer/world/keepsakes/pick";
import { CUTS, SHEET, sheetBytes } from "../../src/engine/renderer/world/keepsakes/sheet";
import { scriptFrom } from "../../src/engine/renderer/world/track";
import { worldConfig } from "../../src/engine/renderer/world/world";
import * as lakeside from "../../src/engine/renderer/world/lakeside/kit";
import * as plaza from "../../src/engine/renderer/world/plaza/kit";
import * as port from "../../src/engine/renderer/world/port/kit";
import * as still from "../../src/engine/renderer/world/still/kit";
import * as waterfront from "../../src/engine/renderer/world/waterfront/kit";
import * as winter from "../../src/engine/renderer/world/winter/kit";
import { createLetter } from "../../src/letter/document";
import { directLetter } from "../../src/letter/director";

/** Every city and what it always shows. */
const CITIES = [
  ["midnight-gold", waterfront, "birthday"], ["neon-future", plaza, "katie"], ["moonlit-city", lakeside, "shan"],
  ["winter-letter", winter, "heart"], ["harbor-lights", port, "year"], ["minimal-noir", still, "yi"],
] as const;

/** track: the opening that starts close to one window, as every new letter has. */
async function letterIn(theme: (typeof CITIES)[number][0], seed: number, aspectRatio: "16:9" | "9:16" = "16:9", track?: "2") {
  const letter = createLetter(["我想你了"], seed);
  Object.assign(letter, { cityId: `${theme}-v1`, theme, aspectRatio, textFit: "1" });
  letter.camera.track = track;
  const engine = new CityLightEngineImpl(undefined, true);
  await engine.load(worldConfig(directLetter(letter).config));
  return engine;
}
function finds(engine: CityLightEngineImpl, kit: (typeof CITIES)[number][1]) {
  const pane = scriptFrom(engine).pane, world = kit.dress(engine.city!, engine.units, pane, engine);
  const keys = new Map([...world.indices].map(([key, i]) => [i, key]));
  const list = Array.from({ length: FINDS }, (_, k) => [world.keepsakes![2 * k]!, world.keepsakes![2 * k + 1]!] as const).filter(([at]) => at >= 0)
    .map(([at, what]) => ({ at, key: keys.get(at)!, what: KEEPSAKES[what]! }));
  return { list, pane, world };
}

describe("things to find in the rooms by the opening window", () => {
  it.each(CITIES)("%s: hangs its own nearest, in rooms that are lit while the camera is near", async (theme, kit, own) => {
    const seen = new Set<string>();
    for (const seed of [1, 7, 42, 711, 1984, 20261129]) {
      const engine = await letterIn(theme, seed, "16:9", "2");
      try {
        const { list, pane, world } = finds(engine, kit);
        expect(list[0]?.what).toBe(own);
        expect(list.length).toBeGreaterThanOrEqual(own === "yi" ? 3 : 2);
        const [id, r0] = pane!.split(":");
        for (const { at, key, what } of list) {
          seen.add(what);
          const [building, row, col] = key.split(":");
          expect(building).toBe(id);
          expect(at).not.toBe(world.focus);
          expect(key).not.toBe(pane);
          expect(Math.abs(Number(row) - Number(r0))).toBeLessThanOrEqual(3);
          expect(Math.abs(Number(col) - Number((world.standIns?.get(pane!) ?? pane!).split(":")[2]))).toBeLessThanOrEqual(9);
          for (const ms of [4600, 5400]) {
            const light = engine.frameAt(ms).frame.lit.get(key)!;
            expect(light.isText).toBe(false);
            expect(light.brightness).toBeGreaterThan(.12);
          }
        }
        // One thing to a room, and the pair side by side.
        expect(new Set(list.map((f) => f.at)).size).toBe(list.length);
        const yi = list.find((f) => f.what === "yi"), fan = list.find((f) => f.what === "fan");
        expect(!!yi).toBe(!!fan);
        if (yi && fan) expect(fan.at).toBeGreaterThan(yi.at);
      } finally { engine.destroy(); }
    }
    // Another letter, other finds.
    expect(seen.size).toBeGreaterThanOrEqual(4);
  });

  it("is the same for the same letter, whatever the frame", async () => {
    const all = [];
    for (const aspect of ["16:9", "16:9", "9:16"] as const) {
      const engine = await letterIn("harbor-lights", 711, aspect, "2");
      try { all.push(finds(engine, port).list.map((f) => f.what)); } finally { engine.destroy(); }
    }
    expect(all[1]).toEqual(all[0]);
    expect(all[2]).toEqual(all[0]);
  });

  it("hangs nothing without a window to start from or a show to look at", async () => {
    for (const track of ["2", undefined] as const) {
      const engine = await letterIn("harbor-lights", 1, "16:9", track);
      try {
        const { pane } = scriptFrom(engine);
        const none = (from: string | null, show?: CityLightEngineImpl) => port.dress(engine.city!, engine.units, from, show).keepsakes!.every((v) => v === -1);
        expect(none(null, engine)).toBe(true);
        expect(none(pane)).toBe(true);
        expect(none(pane, engine)).toBe(!track);
      } finally { engine.destroy(); }
    }
  });

  it("carries every inscription inside its cut, clear of its neighbours", () => {
    const sheet = sheetBytes();
    expect(sheet).toHaveLength(SHEET.width * SHEET.height);
    for (const [name, [x, y, w, h]] of Object.entries(CUTS)) {
      let ink = 0;
      for (let r = 0; r < h; r++) for (let c = 0; c < w; c++) {
        const inside = sheet[(y + r) * SHEET.width + x + c]! > 127;
        ink += Number(inside);
        if (inside) expect(Math.min(r, c, h - 1 - r, w - 1 - c), name).toBeGreaterThanOrEqual(5);
      }
      expect(ink / w / h, name).toBeGreaterThan(.08);
    }
  });
});

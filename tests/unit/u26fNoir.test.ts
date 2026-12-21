import { expect, it } from "vitest";
import { LAYOUTS, letterShow } from "../../experiments/u26f-world-city/show";
import { CityLightEngineImpl } from "../../src/engine/engine";
import { getTheme } from "../../src/engine/themes/themes";
import { lookFromTheme } from "../../src/engine/renderer/world/look";
import { buildWorld, stride, worldConfig } from "../../src/engine/renderer/world/world";

async function world(layout: (typeof LAYOUTS)[keyof typeof LAYOUTS]) {
  const engine = new CityLightEngineImpl(undefined, true);
  await engine.load(worldConfig(letterShow("16:9", false, layout)));
  const built = buildWorld(engine.city!);
  const kinds = new Map<number, number>();
  for (let i = 3; i < built.instances.length; i += stride) kinds.set(built.instances[i]!, (kinds.get(built.instances[i]!) ?? 0) + 1);
  return { engine, built, kinds };
}

it("noir stands in open water with windowless masses and nothing else", async () => {
  const { engine, built, kinds } = await world(LAYOUTS.noir);
  try {
    expect(built.noir).toBe(true);
    // Message towers (kind 1), then a monolith and plinths, no far
    // districts (5), no ground (6), no trees (8), no shopfronts (10).
    expect(kinds.get(1)).toBe(4);
    expect(kinds.get(40)).toBe(1);
    expect(kinds.get(41)).toBeGreaterThanOrEqual(2);
    for (const k of [2, 3, 5, 6, 8, 9, 10]) expect(kinds.has(k), `kind ${k}`).toBe(false);
    // Lit trim is only the two pale lines on each message tower.
    expect(kinds.get(4)).toBe(8);
    // One water surface, reaching from far behind the towers to past the eye.
    const data = built.instances;
    for (let i = 0; i < data.length; i += stride) {
      if (data[i + 3] !== 11) continue;
      expect(data[i + 2]! - data[i + 6]! / 2).toBeLessThan(-5000);
      expect(data[i + 2]! + data[i + 6]! / 2).toBeGreaterThan(1400);
    }
  } finally { engine.destroy(); }
});

it("the other cities keep their districts, ground and moon", async () => {
  for (const layout of [LAYOUTS.gold, LAYOUTS.neon]) {
    const { engine, built, kinds } = await world(layout);
    try {
      expect(built.noir, layout).toBe(false);
      expect(kinds.get(5), layout).toBeGreaterThan(30);
      expect(kinds.get(6), layout).toBeGreaterThanOrEqual(2);
    } finally { engine.destroy(); }
  }
});

it("a theme without a moon draws no moon disc", () => {
  for (const id of ["minimal-noir", "neon-future"]) {
    const theme = getTheme(id);
    expect(theme.moon.visible, id).toBe(false);
    expect(lookFromTheme(theme).moon[3]).toBe(0);
  }
  expect(lookFromTheme(getTheme("midnight-gold")).moon[3]).toBeGreaterThan(0);
});

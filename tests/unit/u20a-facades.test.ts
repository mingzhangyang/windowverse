import { describe, expect, it } from "vitest";
import { CityGenerator } from "../../src/engine/city/city";
import { Facade, planFacades } from "../../src/engine/renderer/gl/glFacades";

describe("WebGL street elevations", () => {
  const city = new CityGenerator().generate(42, 18, "skyline", 24, 16 / 9, { theme: "midnight-gold" });
  const street = [...city.buildings].sort((a, b) => a.x - b.x);

  it("varies neighbouring elevations in street order independently of drawing order", () => {
    const plan = planFacades(street, "midnight-gold", city.seed);
    expect(planFacades([...street].reverse(), "midnight-gold", city.seed)).toEqual(plan);
    expect(planFacades(street, "midnight-gold", city.seed + 1)).not.toEqual(plan);
    const kinds = [...plan.values()];
    expect(kinds).toEqual(expect.arrayContaining([Facade.glass, Facade.stone, Facade.balcony]));
    for (const [index, b] of street.entries()) {
      if (b.isDisplay) expect(kinds[index]).toBe(Facade.display);
      else if (kinds[index] !== Facade.plain) expect(kinds[index]).not.toBe(kinds[index - 1]);
    }
  });

  it("preserves landmarks, small plots, noir silhouettes and message towers", () => {
    const house = street.find(b => !b.isDisplay)!;
    const small = { ...house, id: "small", windowCols: 3 };
    const beacon = { ...house, id: "beacon", harborRoof: { kind: "lighthouse" as const, rise: 18 } };
    const harbor = planFacades([...street, small, beacon], "harbor-lights", city.seed);
    expect(harbor.get(small.id)).toBe(Facade.plain);
    expect(harbor.get(beacon.id)).toBe(Facade.plain);
    expect([...harbor.values()]).not.toContain(Facade.balcony);
    const noir = planFacades(street, "minimal-noir", city.seed);
    for (const b of street) expect(noir.get(b.id)).toBe(b.isDisplay ? Facade.display : Facade.plain);
  });

  it("keeps the winter and neon material palettes distinct", () => {
    expect([...planFacades(street, "winter-letter", 17).values()]).not.toContain(Facade.glass);
    expect([...planFacades(street, "neon-future", 17).values()]).not.toContain(Facade.stone);
  });
});

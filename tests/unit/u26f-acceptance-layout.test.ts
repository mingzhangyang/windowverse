import { describe, expect, it } from "vitest";
import { acceptanceLayout } from "../../experiments/u26f-world-city/layouts";

describe("U26f acceptance layout", () => {
  it("defaults to gold only when LAYOUT is unset", () => {
    expect(acceptanceLayout()).toBe("gold");
  });

  it.each(["gold", "winter", "harbor", "neon", "noir", "moon"])("keeps %s", (key) => {
    expect(acceptanceLayout(key)).toBe(key);
  });

  it.each(["", "winetr", "Gold", "winter ", "constructor", "__proto__", "../gold"])("rejects %j", (key) => {
    expect(() => acceptanceLayout(key)).toThrow(/Invalid LAYOUT/);
  });
});

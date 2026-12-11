import { describe, expect, it } from "vitest";
import { percentile } from "../../src/app/bench";

describe("device bench (U19e)", () => {
  it("takes nearest-rank percentiles of an unsorted sample", () => {
    const s = [5, 1, 4, 2, 3, 10, 9, 8, 7, 6];
    expect(percentile(s, 50)).toBe(5);
    expect(percentile(s, 95)).toBe(10);
    expect(percentile(s, 0)).toBe(1);
    expect(percentile([], 50)).toBe(0);
    expect(s).toEqual([5, 1, 4, 2, 3, 10, 9, 8, 7, 6]);
  });
});

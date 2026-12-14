import { describe, expect, it } from "vitest";
import { createBenchPlan } from "../../experiments/u26c-bench/plan";

describe("U26c benchmark selection", () => {
  const plan = (query = "") => createBenchPlan(new URLSearchParams(query));

  it("keeps the ordinary four-path device matrix by default", () => {
    expect(plan()).toEqual({
      mode: "devices", paths: ["canvas", "webgl", "layers", "three"],
      sizes: ["720p", "native"], shots: ["fixed", "motion"],
      cells: [{ path: "canvas" }, { path: "webgl" }, { path: "layers" }, { path: "three" }],
    });
    expect(plan("cost=0&paths=layers&shots=motion&sizes=720p")).toEqual({
      mode: "devices", paths: ["layers"], sizes: ["720p"], shots: ["motion"], cells: [{ path: "layers" }],
    });
  });

  it("selects the reference and all eight historical cost variants in order", () => {
    const p = plan("cost=1&paths=canvas");
    expect(p.mode).toBe("cost");
    expect(p.paths).toEqual([]); // No scene-switch checks in cost mode.
    expect(p.sizes).toEqual(["native"]);
    expect(p.shots).toEqual(["fixed", "motion"]);
    expect(p.cells[0]).toEqual({ path: "webgl" });
    expect(p.cells.slice(1).map(c => c.path)).toEqual(Array(8).fill("three"));
    expect(p.cells.slice(1).map(c => [c.variant?.id, c.variant?.costs])).toEqual([
      ["full", {}], ["no-msaa", { msaa: false }], ["no-hdr", { hdr: false }],
      ["no-mirror", { mirror: false }], ["no-sky", { sky: false }], ["no-mips", { mips: false }],
      ["floor", { msaa: false, hdr: false, mirror: false, sky: false, mips: false }], ["full-again", {}],
    ]);
  });

  it("honors explicit size and shot selection without losing cost variants", () => {
    const p = plan("cost=1&sizes=720p,native&shots=motion");
    expect(p.sizes).toEqual(["720p", "native"]);
    expect(p.shots).toEqual(["motion"]);
    expect(p.cells).toHaveLength(9);
    expect(plan("cost=true").mode).toBe("devices");
  });
});

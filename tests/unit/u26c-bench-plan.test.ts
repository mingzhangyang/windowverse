import { describe, expect, it } from "vitest";
import { createBenchPlan } from "../../experiments/u26c-bench/plan";

describe("U26c benchmark selection", () => {
  const plan = (query = "") => createBenchPlan(new URLSearchParams(query));

  it("runs the four original paths plus U26e, U26f and their same-city reference by default", () => {
    const paths = ["canvas", "webgl", "layers", "three", "webglQuay", "quay", "world"];
    expect(plan()).toEqual({
      mode: "devices", costPath: null, paths,
      sizes: ["720p", "native"], shots: ["fixed", "motion"],
      cells: paths.map(path => ({ path })),
    });
    expect(plan("cost=0&paths=layers&shots=motion&sizes=720p")).toEqual({
      mode: "devices", costPath: null, paths: ["layers"], sizes: ["720p"], shots: ["motion"], cells: [{ path: "layers" }],
    });
    // paths= keeps the canonical order, whatever order the query uses.
    expect(plan("paths=quay,webglQuay").paths).toEqual(["webglQuay", "quay"]);
  });

  it("selects the reference and all eight historical cost variants in order", () => {
    const p = plan("cost=1&paths=canvas");
    expect(p.mode).toBe("cost");
    expect(p.costPath).toBe("three");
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

  it("cost=quay splits U26e against production on the same blueprint city", () => {
    const p = plan("cost=quay");
    expect(p.mode).toBe("cost");
    expect(p.costPath).toBe("quay");
    expect(p.paths).toEqual([]);
    expect(p.sizes).toEqual(["native"]);
    expect(p.cells[0]).toEqual({ path: "webglQuay" });
    expect(p.cells.slice(1).map(c => [c.path, c.variant?.id, c.variant?.costs])).toEqual([
      ["quay", "full", {}], ["quay", "no-rooms", { rooms: false }], ["quay", "no-glass", { glass: false }],
      ["quay", "no-water", { water: false }], ["quay", "no-bloom", { bloom: false }], ["quay", "no-sky", { sky: false }],
      ["quay", "floor", { rooms: false, glass: false, water: false, bloom: false, sky: false }], ["quay", "full-again", {}],
    ]);
    // cost=three is an alias of the historical cost=1.
    expect(plan("cost=three")).toEqual(plan("cost=1"));
  });

  it("cost=world splits U26f with U26e's switches against the same reference", () => {
    const p = plan("cost=world");
    const quay = plan("cost=quay");
    expect(p.mode).toBe("cost");
    expect(p.costPath).toBe("world");
    expect(p.paths).toEqual([]);
    expect(p.sizes).toEqual(["native"]);
    expect(p.cells[0]).toEqual({ path: "webglQuay" });
    expect(p.cells.slice(1).map(c => c.path)).toEqual(Array(8).fill("world"));
    expect(p.cells.slice(1).map(c => c.variant)).toEqual(quay.cells.slice(1).map(c => c.variant));
  });
});

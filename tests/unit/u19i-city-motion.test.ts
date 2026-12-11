import { describe, expect, it } from "vitest";
import { aircraftAt, boatAt, crossingAt, hash01 } from "../../src/engine/renderer/gl/glLife";

const SEED = 20261129, W = 1600, H = 900, HZ = 702;

describe("city motion (U19i)", () => {
  it("hashes evenly", () => {
    const buckets = new Array(10).fill(0);
    for (let i = 0; i < 20000; i++) buckets[Math.floor(hash01(i * 7 + 3) * 10)]++;
    for (const b of buckets) expect(b).toBeGreaterThan(1800);
  });

  it("is a pure function of show time: the same moment draws the same lights", () => {
    for (const t of [0, 12_345, 61_000, 250_000]) {
      expect(aircraftAt(SEED, t, W, H)).toEqual(aircraftAt(SEED, t, W, H));
      expect(boatAt(SEED, t, W, H, HZ)).toEqual(boatAt(SEED, t, W, H, HZ));
    }
  });

  it("crossings recur, some periods stay empty, and each one moves steadily across", () => {
    let seen = 0, empty = 0;
    for (let t = 0; t < 46_000 * 40; t += 46_000) {
      let any = false;
      for (let dt = 0; dt < 46_000; dt += 2000) if (crossingAt(SEED, t + dt, 46_000, 30_000, 0.25)) any = true;
      if (any) seen++; else empty++;
    }
    expect(seen).toBeGreaterThan(20);
    expect(empty).toBeGreaterThan(2);
    // an aircraft moves the same way through one crossing, inside the sky
    const xs: number[] = [];
    for (let t = 0; t < 400_000 && xs.length < 6; t += 1000) {
      const a = aircraftAt(SEED, t, W, H);
      if (a.length) { xs.push(a[0]!.x); expect(a[0]!.y).toBeLessThan(H * 0.27); }
      else if (xs.length) break;
    }
    expect(xs.length).toBeGreaterThan(3);
    const steps = xs.slice(1).map((x, i) => x - xs[i]!);
    expect(steps.every((s) => Math.sign(s) === Math.sign(steps[0]!) && Math.abs(s) > 0)).toBe(true);
  });

  it("an aircraft shows red and green wingtips; its beacon and strobe blink", () => {
    let withBeacon = 0, frames = 0;
    for (let t = 0; t < 400_000; t += 97) {
      const a = aircraftAt(SEED, t, W, H);
      if (!a.length) continue;
      frames++;
      expect(a.length).toBeGreaterThanOrEqual(3);
      if (a.length > 3) withBeacon++;
    }
    expect(frames).toBeGreaterThan(100);
    expect(withBeacon / frames).toBeGreaterThan(0.08);
    expect(withBeacon / frames).toBeLessThan(0.4);
  });

  it("a boat stays on the water, between the horizon and the near shore, with its reflections below", () => {
    let found = 0;
    for (let t = 0; t < 600_000; t += 5000) {
      const b = boatAt(SEED, t, W, H, HZ);
      if (!b.length) continue;
      found++;
      const lights = b.slice(0, b.length / 2), mirrored = b.slice(b.length / 2);
      for (const l of lights) expect(l.y).toBeLessThan(HZ + (H - HZ) * 0.4);
      for (const l of lights) expect(l.y).toBeGreaterThan(HZ);
      for (let i = 0; i < lights.length; i++) expect(mirrored[i]!.y).toBeGreaterThan(lights[i]!.y);
    }
    expect(found).toBeGreaterThan(10);
  });
});

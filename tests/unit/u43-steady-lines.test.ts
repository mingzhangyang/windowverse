import { expect, it } from "vitest";
import { samplesFor } from "../../src/engine/renderer/world/renderer";

it("draws four samples to a pixel up to 2560 × 1600 and two above", () => {
  expect(samplesFor(1280, 720)).toBe(4);
  expect(samplesFor(1080, 2340)).toBe(4);
  expect(samplesFor(2560, 1600)).toBe(4);
  expect(samplesFor(3840, 2160)).toBe(2);
});

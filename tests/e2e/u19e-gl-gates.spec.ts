// U19e · Visual gates for the WebGL2 renderer.
//
// Renders fixed frames (t = 4 s, fixed camera, 1280×720) through the GPU
// path and checks the numbers in ./glMetrics against floors and ceilings
// set between the frames before and after U19d. The metrics are logged as
// an annotation so a run shows where each theme stands.
import { expect, test } from "@playwright/test";
import { getTheme } from "../../src/engine/themes/themes";
import { decodeDataUrl, hexSaturation, laplacianRms, letterSaturation, skyCloudContrast, waterEdgeCoherence } from "./glMetrics";
import { paneContrast } from "./paneContrast";

const W = 1280, H = 720, T = 4000;

interface Metrics { saturation: number; authored: number; water: number; clouds: number; sharpness: number; panes: ReturnType<typeof paneContrast> }

test("WebGL2 frames keep the letter's colour, a swaying reflection, visible clouds and sharp facades", async ({ page }) => {
  // SwiftShader (CPU) draws each GPU frame in about a second or two.
  test.setTimeout(180_000);
  await page.goto("/tests/e2e/fixtures/gl-frame.html");
  await page.waitForFunction(() => typeof (window as any).renderPair === "function");
  test.skip(!(await page.evaluate(() => !!document.createElement("canvas").getContext("webgl2"))), "no WebGL2 in this browser");

  const results: Record<string, Metrics> = {};
  for (const id of ["midnight-gold", "moonlit-city", "harbor-lights"] as const) {
    const r = await page.evaluate(([th, t, w, h]) => (window as any).renderPair(th, t, w, h, { sampleMessagePanes: true }), [id, T, W, H] as const);
    expect(r.backends[1], `${id} drawn by`).toBe("webgl2");
    const im = await decodeDataUrl(r.proto);
    const theme = getTheme(id);
    const horizon = H * (1 - theme.water.band);
    results[id] = {
      saturation: letterSaturation(im, horizon),
      authored: hexSaturation(theme.textColor),
      water: waterEdgeCoherence(im, horizon),
      clouds: skyCloudContrast(im),
      sharpness: laplacianRms(im, horizon),
      panes: paneContrast(im, r.messagePairs ?? []),
    };
  }
  test.info().annotations.push({ type: "gl-metrics", description: JSON.stringify(results) });
  console.log("gl-metrics", JSON.stringify(results));

  const mg = results["midnight-gold"]!;
  // These conservative geometry-based floors are provisional until real
  // WebGL frames are recalibrated; the old luminance-selected means are
  // not comparable. Apply the same minimum readability to all themes.
  for (const [id, m] of Object.entries(results)) {
    expect.soft(m.panes.count, `${id} expected pane pairs`).toBeGreaterThanOrEqual(20);
    expect.soft(m.panes.mean, `${id} mean pane contrast`).toBeGreaterThan(0.28);
    expect.soft(m.panes.coverage, `${id} readable pane fraction`).toBeGreaterThanOrEqual(0.8);
  }
  // A warm letter keeps most of its authored saturation (U19d tone map).
  expect.soft(mg.saturation).toBeGreaterThan(0.72 * mg.authored);
  // Every reflection sways; none is cut into blocks (U19d water).
  for (const [id, m] of Object.entries(results)) expect.soft(m.water, `${id} water`).toBeLessThan(0.64);
  // Moonlit City's clouds are visible (U19d sky).
  expect.soft(results["moonlit-city"]!.clouds).toBeGreaterThan(9);
  // Nothing has blurred the city.
  for (const [id, m] of Object.entries(results)) expect.soft(m.sharpness, `${id} sharpness`).toBeGreaterThan(7);
});

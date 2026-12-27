import { expect, test } from "@playwright/test";
import { compare } from "../../experiments/u26f-world-city/u31a-run.mjs";

// Software-rendered reproducibility only. Never use this as a device gate.
test.use({ launchOptions: { args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] } });

test("U31a compares the same scroll frame, isolates effects and replays a preset", async ({ page, baseURL }, info) => {
  test.setTimeout(180000);
  const errors = [];
  page.on("pageerror", e => errors.push(String(e)));
  const dir = info.outputPath("u31a");
  const report = await compare(page, new URL("/", baseURL).href, errors, undefined, {
    dir, resolutions: ["640x1136"],
  });
  const row = name => report.rows.find(r => r.name === name);
  const small = row("control").baseline.all;
  const doubled = row("640x1136").baseline.all;
  expect(small.noSample).toBeGreaterThan(0);
  expect(doubled.count).toBe(small.count);
  expect(doubled.noSample).toBe(0);
  expect(row("off-text").candidate).toBeNull();
  expect(row("depth").candidate).toBeNull();
  expect(row("atlas").candidate).toBeNull();
  console.log("U31a", JSON.stringify({ gpu: report.gpu, small, doubled,
    noBloom: row("off-bloom").candidate.all, first: row("control").baseline.wo }));
  // A lost context must not leave the previous scores on screen.
  await page.evaluate(() => new Promise(done => {
    window.u31a.gl.canvas.addEventListener("webglcontextlost", done, { once: true });
    window.u31a.gl.getExtension("WEBGL_lose_context").loseContext();
  }));
  await page.locator("#reset").click();
  await expect(page.locator("#status")).toContainText("上下文已丢失");
  expect(errors).toEqual([]);
  for (const file of ["report.json", "geometry.json", "off-bloom.png", "640x1136.png"]) {
    await info.attach(file, { path: dir + "/" + file });
  }
});

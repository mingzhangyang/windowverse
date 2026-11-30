import { test, expect } from "@playwright/test";

test("theme switches preserve automatic and explicit camera/weather controls through sharing", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("#unit")).not.toHaveText("");
  const camera = page.locator("#camera");
  const weather = page.locator("#weatherKind");
  await expect(camera).toHaveValue("auto");
  await expect(page.locator("#weatherIntensity")).toHaveValue("0");
  for (const theme of ["winter-letter", "neon-future"]) {
    await weather.selectOption("auto");
    await page.locator("#theme").selectOption(theme);
    await expect(camera).toHaveValue("auto");
    await weather.selectOption("clear");
    await page.locator("#share").click();
    await expect(page.locator("#status")).toContainText("#s=");
    const url = await page.locator("#status").textContent();
    await page.goto(url!);
    await page.reload();
    await expect(page.locator("#unit")).not.toHaveText("");
    await expect(weather).toHaveValue("clear");
    await expect(page.locator("#weatherIntensity")).toHaveValue("0");
    await expect(camera).toHaveValue("auto");
  }
  await camera.selectOption("fixed");
  await page.locator("#theme").selectOption("harbor-lights");
  await expect(camera).toHaveValue("fixed");
  await expect(weather).toHaveValue("clear");
});

test("every accepted shared camera mode has a valid control and can be shared again", async ({ page }) => {
  test.setTimeout(90000);
  await page.goto("/");
  await expect(page.locator("#unit")).not.toHaveText("");
  const cases = await page.evaluate(async () => {
    const configPath = "/src/engine/config/showConfig.ts";
    const cameraPath = "/src/engine/renderer/camera.ts";
    const codecPath = "/src/sharing/codec/codec.ts";
    const { createDefaultShowConfig } = await import(configPath);
    const { CAMERA_MODES } = await import(cameraPath);
    const { encodeShowConfig } = await import(codecPath);
    return Promise.all(["auto", ...CAMERA_MODES].map(async (mode: string) => ({
      mode, encoded: await encodeShowConfig({ ...createDefaultShowConfig(), camera: { mode } }),
    })));
  });
  for (const { mode, encoded } of cases) {
    const expected = mode === "pull-out" ? "slow-zoom-out" : mode;
    await page.goto("/#s=" + encodeURIComponent(encoded));
    // Hash-only navigation doesn't reload the harness.
    await page.reload();
    await expect(page.locator("#unit")).not.toHaveText("");
    await expect(page.locator("#camera")).toHaveValue(expected);
    await page.locator("#share").click();
    await expect(page.locator("#status")).toContainText("#s=");
    const url = await page.locator("#status").textContent();
    await page.goto(url!);
    await page.reload();
    await expect(page.locator("#unit")).not.toHaveText("");
    await expect(page.locator("#camera")).toHaveValue(expected);
  }
});

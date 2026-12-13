import { test, expect } from "@playwright/test";
import { editorReady, editorShareLink, openFresh, openEditorPane } from "./helpers";

test("theme switches preserve automatic and explicit camera/weather controls through sharing", async ({ page }) => {
  await page.goto("/?classic");
  await editorReady(page);
  const camera = page.locator("#camera");
  const weather = page.locator("#weatherKind");
  const theme = (id: string) => page.locator(`#themeGrid .theme-card[data-theme="${id}"]`);
  await expect(camera).toHaveValue("auto");
  await expect(page.locator("#weatherIntensity")).toHaveValue("0");
  for (const id of ["winter-letter", "neon-future"]) {
    await openEditorPane(page, "scene");
    await weather.selectOption("auto");
    await theme(id).click();
    await expect(theme(id)).toHaveClass(/\bactive\b/);
    await expect(camera).toHaveValue("auto");
    await weather.selectOption("clear");
    const url = await editorShareLink(page);
    await openFresh(page, url);
    await editorReady(page);
    await expect(theme(id)).toHaveClass(/\bactive\b/);
    await expect(weather).toHaveValue("clear");
    await expect(page.locator("#weatherIntensity")).toHaveValue("0");
    await expect(camera).toHaveValue("auto");
  }
  await openEditorPane(page, "motion");
  await camera.selectOption("fixed");
  await openEditorPane(page, "scene");
  await theme("harbor-lights").click();
  await expect(camera).toHaveValue("fixed");
  await expect(weather).toHaveValue("clear");
});

test("every accepted shared camera mode has a valid control and can be shared again", async ({ page }) => {
  test.setTimeout(120000);
  await page.goto("/?classic");
  await editorReady(page);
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
    await openFresh(page, "/#c=" + encodeURIComponent(encoded));
    await editorReady(page);
    await expect(page.locator("#camera")).toHaveValue(expected);
    const url = await editorShareLink(page);
    await openFresh(page, url);
    await editorReady(page);
    await expect(page.locator("#camera")).toHaveValue(expected);
  }
});

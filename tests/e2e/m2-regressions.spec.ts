import { test, expect } from "@playwright/test";

test("edited text is applied on Replay and Play; empty segmentation cannot share", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("#unit")).not.toHaveText("");
  await page.locator("#text").fill("A");
  await page.locator("#replay").click();
  await expect(page.locator("#unit")).toContainText("A");
  await page.locator("#pause").click();
  await page.locator("#text").fill("B");
  await page.locator("#play").click();
  await expect(page.locator("#unit")).toContainText("B");
  await page.locator("#pbMode").selectOption("per-word");
  await page.locator("#separator").fill("|");
  await page.locator("#text").fill("|");
  await page.locator("#replay").click();
  await expect(page.locator("#status")).toContainText("no playback segments");
  await page.locator("#share").click();
  await expect(page.locator("#status")).toContainText("Cannot share");
});

test("failed loads stop partial playback and retry unchanged controls", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("#unit")).not.toHaveText("");
  await page.locator("#pause").click();
  await page.evaluate(async () => {
    const modulePath = "/src/engine/engine.ts";
    const { CityLightEngineImpl } = await import(modulePath);
    const original = CityLightEngineImpl.prototype.load;
    let fail = true;
    CityLightEngineImpl.prototype.load = async function (config: unknown) {
      await original.call(this, config);
      if (fail) { fail = false; throw new Error("injected load failure"); }
    };
  });
  await page.locator("#text").fill("B");
  await page.locator("#replay").click();
  await expect(page.locator("#status")).toContainText("injected load failure");
  await expect(page.locator("#unit")).not.toContainText("B");
  await page.locator("#replay").click();
  await expect(page.locator("#status")).toHaveText("");
  await expect(page.locator("#unit")).toContainText("B");
});

test("non-loop completion stops at 100 percent", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("#unit")).not.toHaveText("");
  await page.locator("#loop").uncheck();
  await page.locator("#text").fill("A");
  await page.locator("#speed").selectOption("2");
  await page.locator("#replay").click();
  await expect(page.locator("#seek")).toHaveValue("1000", { timeout: 10000 });
  await expect(page.locator("#unit")).toContainText("done");
});

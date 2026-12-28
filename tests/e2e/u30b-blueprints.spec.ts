import { test, expect, type Page } from "@playwright/test";
import { BLUEPRINT_THEMES, GOLD_LAYOUT, WATERFRONT_LAYOUT, WINTER_LAYOUT } from "../../src/engine/city/city";
import { createLetter, letterConfig } from "../../src/letter/document";
import { encodeShowConfig } from "../../src/sharing/codec/codec";
import { decodeSharedShow } from "../../src/sharing/letter";
import { enterSample, sealLetter } from "./composer";
import { editorReady, openFresh } from "./helpers";

test.use({ trace: "off" });
const experiment = "/?renderer=2d"; // the default since the waterfront home
const tile = (page: Page, theme: string) => page.locator(`#cityChoices button[value="${theme}"]`);

test("the opted-in blank page previews the world city without a manual selection", async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 800, height: 540 });
  await page.goto("/?renderer=world");
  test.skip(!await page.evaluate(() => !!document.createElement("canvas").getContext("webgl2")));
  await expect(page.locator("#loadingOverlay")).toHaveClass(/hidden/, { timeout: 60_000 });
  await expect(page.locator("#stage")).toHaveAttribute("data-renderer", "world");
  await page.locator("#loadingOverlay").waitFor({ state: "hidden" });
  await page.screenshot({ path: test.info().outputPath("u30b-home.jpg"), quality: 95 });
});

test("a reply keeps the candidate scenery and starts with no text", async ({ page }) => {
  await enterSample(page, "我想你了", experiment);
  const { url } = await sealLetter(page);
  await page.evaluate(link => location.replace(link), url);
  await page.locator("#openRead").click();
  await page.locator("#readerReply").click();
  await expect(page.locator("#text")).toHaveValue("");
  await expect(page.locator("#layout")).toHaveValue(WATERFRONT_LAYOUT);
});

test("covers and layout follow theme switches, a painting, reload and a manual override", async ({ page }) => {
  test.setTimeout(60_000);
  const requests: string[] = [];
  page.on("request", request => {
    // Vite serves ?import&url modules as scripts before any JPEG is needed.
    if (request.resourceType() === "image" && request.url().includes("/world-covers/")) requests.push(request.url());
  });
  await enterSample(page, "我想你了", experiment);
  expect(requests).toHaveLength(0);
  await page.locator("#cityTab").click();
  await page.locator("#cityPage summary").click();
  const layout = page.locator("#layoutChoice");
  const count = page.locator("#buildings");
  const gold = tile(page, "midnight-gold").locator("img");
  for (const [id, theme] of Object.entries(BLUEPRINT_THEMES)) {
    if (id === GOLD_LAYOUT) continue; // the first Golden Quay: only by hand, below
    const button = tile(page, theme);
    const img = button.locator("img");
    expect(await img.getAttribute("src")).toContain("/world-covers/" + theme + ".jpg");
    expect(await img.evaluate(async (el: HTMLImageElement) => {
      await el.decode();
      return [el.naturalWidth, el.naturalHeight];
    })).toEqual([384, 216]);
    await button.click();
    await expect(layout).toHaveValue(id);
    await expect(count).toBeDisabled();
  }
  expect(new Set(requests).size).toBe(6);
  for (const theme of ["painted-night", "starry-night"]) {
    await expect(tile(page, theme).locator("img")).not.toHaveAttribute("src", /world-covers/);
    await tile(page, theme).click();
    await expect(count).toBeEnabled();
  }
  await page.reload();
  await expect(layout).toHaveValue("follow");
  await tile(page, "midnight-gold").click();
  await expect(layout).toHaveValue(WATERFRONT_LAYOUT);
  await page.locator("#cityPage summary").click();
  await layout.selectOption(GOLD_LAYOUT);
  await expect(gold).toHaveAttribute("src", /world-covers/);
  await layout.selectOption("skyline");
  await expect(gold).not.toHaveAttribute("src", /world-covers/);
  await page.locator("#undoLetter").click();
  await expect(gold).toHaveAttribute("src", /world-covers/);
  await page.locator("#redoLetter").click();
  await openFresh(page, experiment);
  await page.locator("#resumeLetter").click();
  await tile(page, "winter-letter").click();
  await expect(layout).toHaveValue("skyline");
  await expect(count).toBeEnabled();
  const { encoded } = await sealLetter(page);
  const { letter } = await decodeSharedShow(encoded);
  expect(letter).toMatchObject({ theme: "winter-letter", cityId: "skyline" });
  expect(letter?.textFit).toBeUndefined();
  expect(letter?.camera.track).toBeUndefined();
});

test("a previous director's edit link, an old home draft and the classic editor keep their settings", async ({ page }) => {
  await enterSample(page, "我想你了", "/?blueprints=0&renderer=2d");
  await expect(page.locator("#layoutChoice")).toHaveValue("skyline");
  const old = createLetter(["旧信"], 17);
  old.directorVersion = "1";
  old.theme = "winter-letter";
  old.cityId = WINTER_LAYOUT;
  old.camera.track = "1";
  const encoded = await encodeShowConfig(letterConfig(old));
  await page.evaluate(link => location.assign(link), experiment + "#c=" + encoded);
  await expect(page.locator("#layoutChoice")).toHaveValue(WINTER_LAYOUT);
  const sealed = await sealLetter(page);
  expect((await decodeSharedShow(sealed.encoded)).letter).toMatchObject({ ...old });
  await openFresh(page, experiment);
  await page.locator("#resumeLetter").click();
  await expect(page.locator("#layoutChoice")).toHaveValue("skyline");
  await openFresh(page, experiment + "&classic");
  await editorReady(page);
  await expect(page.locator("#layout")).toHaveValue("skyline");
});

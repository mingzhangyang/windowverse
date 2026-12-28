import { expect, test, type Page } from "@playwright/test";
import { GOLD_LAYOUT, HARBOR_LAYOUT } from "../../src/engine/city/city";
import { createLetter, letterConfig } from "../../src/letter/document";
import { encodeShowConfig } from "../../src/sharing/codec/codec";
import { decodeSharedShow } from "../../src/sharing/letter";
import { blankLetter, enterSample, sealLetter } from "./composer";
import { openFresh } from "./helpers";

// The landing: a pre-rendered still of 鎏金水岸, and the live frame over it
// when this device has the world renderer (docs/EDITOR.md).
test.use({ trace: "off" });

const stills = (page: Page) => {
  const seen: string[] = [];
  page.on("request", (r) => { const m = /landing-(\w+)\.webp/.exec(r.url()); if (m) seen.push(m[1]!); });
  return seen;
};
const stage = (page: Page) => page.locator("#stage");
/** Mean difference per channel of two screenshots, 0–255. */
type Shot = { toString(encoding: "base64"): string };
const difference = (page: Page, a: Shot, b: Shot) => page.evaluate(async (shots) => {
  const [x, y] = await Promise.all(shots.map(async (data) => {
    const image = new Image();
    image.src = "data:image/png;base64," + data;
    await image.decode();
    const c = document.createElement("canvas");
    // Small enough that a window's own sharpness does not count, large
    // enough that a tower out of place does.
    c.width = 130; c.height = Math.round(130 * image.height / image.width);
    const g = c.getContext("2d")!;
    g.imageSmoothingQuality = "high";
    g.drawImage(image, 0, 0, c.width, c.height);
    return g.getImageData(0, 0, c.width, c.height).data;
  }));
  return x!.reduce((sum, v, i) => sum + Math.abs(v - y![i]!), 0) / x!.length * 4 / 3;
}, [a.toString("base64"), b.toString("base64")]);

for (const [name, width, height] of [["tall", 390, 763], ["wide", 1280, 800]] as const) {
  test(`${name}: the live city lands exactly on the still`, async ({ page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width, height });
    const seen = stills(page);
    // Without the world renderer the old skyline must not show instead.
    await blankLetter(page, "/?renderer=2d");
    await expect(stage(page)).toHaveCSS("opacity", "0");
    expect(new Set(seen)).toEqual(new Set([name]));
    await page.waitForLoadState("networkidle");
    const still = await page.screenshot();
    await openFresh(page, "/?renderer=world");
    test.skip(!await page.evaluate(() => !!document.createElement("canvas").getContext("webgl2")));
    await expect(stage(page)).toHaveAttribute("data-renderer", "world", { timeout: 60_000 });
    await expect(stage(page)).toHaveCSS("opacity", "1");
    expect(await difference(page, still, await page.screenshot())).toBeLessThan(5);
  });
}

test("the older buildings never show on the landing, not even while it starts", async ({ page }) => {
  await page.addInitScript(() => {
    const seen = ((window as any).seen = [] as string[]);
    const look = () => {
      const stage = document.getElementById("stage");
      if (stage && document.documentElement.classList.contains("landing")) seen.push(getComputedStyle(stage).opacity);
      requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
  });
  await blankLetter(page, "/?renderer=2d");
  await expect(page.locator("html")).toHaveClass(/landing/);
  await expect.poll(() => page.evaluate(() => (window as any).seen.length)).toBeGreaterThan(10);
  expect(await page.evaluate(() => [...new Set((window as any).seen)])).toEqual(["0"]);
});

/** Every frame from the first: what fills the page before the app is up. */
const film = (page: Page) => page.addInitScript(() => {
  const seen = ((window as any).seen = [] as string[]);
  const look = () => {
    const words = document.querySelector("#loadingOverlay .box");
    if (words) {
      let shown = 1;
      for (let e: Element | null = words; e; e = e.parentElement) shown *= Number(getComputedStyle(e).opacity);
      const still = document.getElementById("landingStill")!.getClientRects()[0];
      seen.push(shown > 0 ? "words" : still?.width === innerWidth && still.height === innerHeight ? "still" : "neither");
    }
    requestAnimationFrame(look);
  };
  requestAnimationFrame(look);
});
/** Hold the app back, as a slow network would. */
const slowApp = (page: Page, ms: number) => page.route("**/src/main.ts*", async (route) => {
  await new Promise((r) => setTimeout(r, ms));
  await route.continue();
});
const seen = (page: Page) => page.evaluate(() => (window as any).seen as string[]);

test("home opens on its still, never on the loading words, and so does a reload", async ({ page }) => {
  await film(page);
  await slowApp(page, 900);
  const asked = stills(page);
  await blankLetter(page, "/?renderer=2d");
  expect(new Set(await seen(page))).toEqual(new Set(["still"]));
  await page.reload();
  await expect(page.locator("#letterText")).toBeVisible({ timeout: 15_000 });
  const again = await seen(page);
  expect(again.length).toBeGreaterThan(10);
  expect(new Set(again)).toEqual(new Set(["still"]));
  expect(new Set(asked)).toEqual(new Set(["wide"]));
});

test("a letter being written comes back without the landing still", async ({ page }) => {
  const input = await blankLetter(page, "/?renderer=2d");
  await input.fill("晚安");
  await film(page);
  await page.reload();
  await expect(input).toHaveValue("晚安", { timeout: 15_000 });
  await expect(stage(page)).toHaveCSS("opacity", "1");
  expect(await seen(page)).not.toContain("still");
});

const reply = async (page: Page, url: string) => {
  await openFresh(page, url);
  await page.locator("#openRead").click();
  await page.locator("#readerReply").click();
  const input = page.locator("#letterText");
  await expect(input).toBeFocused({ timeout: 15_000 });
  return input;
};

test("a reply to a waterfront letter opens on the still, until it has a first word", async ({ page }) => {
  await enterSample(page, "我想你了", "/?renderer=2d");
  const { url } = await sealLetter(page);
  await film(page);
  await slowApp(page, 900);
  const asked = stills(page);
  const input = await reply(page, url.replace("#", "?renderer=2d#"));
  expect(new Set(await seen(page))).toEqual(new Set(["still"]));
  expect(new Set(asked)).toEqual(new Set(["wide"]));
  await expect(stage(page)).toHaveCSS("opacity", "0");
  // Written and erased again, it is still a page without a word.
  await input.fill("我也是");
  await input.fill("");
  await page.reload();
  await expect(input).toBeFocused({ timeout: 15_000 });
  expect(new Set(await seen(page))).toEqual(new Set(["still"]));
  await input.fill("我也是");
  await page.reload();
  await expect(input).toHaveValue("我也是", { timeout: 15_000 });
  await expect(stage(page)).toHaveCSS("opacity", "1");
  expect(await seen(page)).not.toContain("still");
});

test("a reply to a letter from another city opens in that city, whole on a phone too", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 763 });
  const letter = createLetter(["我想你了"], 7);
  Object.assign(letter, { theme: "harbor-lights", cityId: HARBOR_LAYOUT, textFit: "1", camera: { ...letter.camera, track: "2" } });
  const asked = stills(page);
  await reply(page, "/?renderer=2d#l=" + await encodeShowConfig(letterConfig(letter)));
  await expect(page.locator("#layoutChoice")).toHaveValue(HARBOR_LAYOUT);
  await expect(page.locator("html")).not.toHaveClass(/landing/);
  await expect(stage(page)).toHaveCSS("opacity", "1");
  const shape = () => stage(page).evaluate((c: HTMLCanvasElement) => c.width / c.height);
  await expect.poll(shape).toBeCloseTo(6 / 13, 2);
  await page.setViewportSize({ width: 763, height: 390 });
  await expect.poll(shape).toBeCloseTo(16 / 9, 2);
  expect(asked).toEqual([]);
});

test("other pages show the loading words only if they take a while", async ({ page }) => {
  await film(page);
  await slowApp(page, 1500);
  const asked = stills(page);
  await page.goto("/?classic&renderer=2d");
  await expect(page.locator("#loadingOverlay")).toHaveClass(/hidden/, { timeout: 15_000 });
  const frames = await seen(page);
  expect(frames[0]).toBe("neither");
  expect(frames).toContain("words");
  expect(frames).not.toContain("still");
  expect(asked).toEqual([]);
});

test("turning the phone changes the frame, and writing replaces the still", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 763 });
  const seen = stills(page);
  const input = await blankLetter(page, "/?renderer=2d");
  const shape = () => stage(page).evaluate((c: HTMLCanvasElement) => c.width / c.height);
  expect(await shape()).toBeCloseTo(6 / 13, 2);
  await page.setViewportSize({ width: 763, height: 390 });
  await expect.poll(shape).toBeCloseTo(16 / 9, 2);
  await expect.poll(() => [...new Set(seen)]).toEqual(["tall", "wide"]);
  await input.fill("晚安");
  await expect(page.locator("html")).not.toHaveClass(/landing/);
  await expect(stage(page)).toHaveCSS("opacity", "1");
  await expect(page.locator("#landingStill")).toBeHidden();
  await input.fill("");
  await expect(page.locator("html")).toHaveClass(/landing/);
});

test("a first letter carries the waterfront", async ({ page }) => {
  await enterSample(page, "我想你了", "/?renderer=2d");
  const { letter } = await decodeSharedShow((await sealLetter(page)).encoded);
  expect(letter).toMatchObject({ theme: "midnight-gold", cityId: GOLD_LAYOUT, textFit: "1", camera: { track: "2" } });
});

test("?blueprints=0 still starts in the skyline, and never fetches a still", async ({ page }) => {
  const asked = stills(page);
  await blankLetter(page, "/?blueprints=0&renderer=2d");
  await expect(stage(page)).toHaveCSS("opacity", "1");
  expect(asked).toEqual([]);
});

import { expect, test, type Page } from "@playwright/test";
import { WATERFRONT_LAYOUT } from "../../src/engine/city/city";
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
      if (stage && document.body?.classList.contains("landing")) seen.push(getComputedStyle(stage).opacity);
      requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
  });
  await blankLetter(page, "/?renderer=2d");
  await expect(page.locator("body")).toHaveClass(/landing/);
  await expect.poll(() => page.evaluate(() => (window as any).seen.length)).toBeGreaterThan(10);
  expect(await page.evaluate(() => [...new Set((window as any).seen)])).toEqual(["0"]);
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
  await expect(page.locator("body")).not.toHaveClass(/landing/);
  await expect(stage(page)).toHaveCSS("opacity", "1");
  await expect(page.locator("#stageWrap")).not.toHaveCSS("background-image", /landing/);
  await input.fill("");
  await expect(page.locator("body")).toHaveClass(/landing/);
});

test("a first letter carries the waterfront, and ?blueprints=0 still starts in the skyline", async ({ page }) => {
  await enterSample(page, "我想你了", "/?renderer=2d");
  const { letter } = await decodeSharedShow((await sealLetter(page)).encoded);
  expect(letter).toMatchObject({ theme: "midnight-gold", cityId: WATERFRONT_LAYOUT, textFit: "1", camera: { track: "2" } });
  const seen = stills(page);
  await openFresh(page, "/?blueprints=0&renderer=2d");
  await expect(stage(page)).toHaveCSS("opacity", "1");
  expect(seen).toEqual([]);
});

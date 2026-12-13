import { test, expect } from "@playwright/test";
import { editorReady, openEditorPane, editorShareLink, decodeLink, expectThemeInventory } from "./helpers";

const phones = [{ width: 320, height: 568 }, { width: 375, height: 667 },
  { width: 390, height: 844 }, { width: 430, height: 932 }];
const desktops = [{ width: 768, height: 1024 }, { width: 1280, height: 800 },
  { width: 1440, height: 900 }, { width: 844, height: 390 }];

for (const locale of ["zh-CN", "en-US"]) {
  test.describe(locale, () => {
    test.use({ locale, reducedMotion: "reduce" });
    for (const viewport of [...phones, ...desktops]) {
      test(`artwork and controls remain disjoint at ${viewport.width}x${viewport.height}`, async ({ page }, info) => {
        await page.setViewportSize(viewport);
        await page.goto("/?classic");
        await editorReady(page);
        const mobile = phones.includes(viewport);
        const geometry = async () => page.locator("#stage").evaluate(stage => {
          const a = stage.getBoundingClientRect();
          const b = document.getElementById("transport")!.getBoundingClientRect();
          const p = document.getElementById("panel")!.getBoundingClientRect();
          const w = document.getElementById("stageWrap")!.getBoundingClientRect();
          return { ratio: a.width / a.height, artworkShare: a.width * a.height / (w.width * w.height),
            fits: a.width > 0 && a.height > 0 && a.left >= w.left - 1 && a.right <= w.right + 1 && a.top >= w.top - 1 && a.bottom <= b.top + 1 &&
              (a.bottom <= p.top + 1 || a.right <= p.left + 1),
            noOverflow: document.documentElement.scrollWidth <= innerWidth + 1 };
        });
        await expect.poll(async () => (await geometry()).fits).toBe(true);
        const g = await geometry();
        expect(g.ratio).toBeCloseTo(16 / 9, 1);
        expect(g.noOverflow).toBe(true);
        await info.attach("artwork-occupancy", { body: JSON.stringify(g), contentType: "application/json" });
        if (!mobile) await expect(page.locator("#editorEnvironment")).toBeHidden();
        if (mobile) {
          await expect(page.locator("#editorEnvironment")).toBeVisible();
          await expect(page.locator("#editorEnvironment")).toHaveAttribute("aria-hidden", "true");
          await expect(page.locator("#editorEnvironment")).toHaveCSS("pointer-events", "none");
          await expect(page.locator("#panelScroll")).toBeHidden();
          await openEditorPane(page, "write");
          await expect.poll(async () => (await geometry()).fits).toBe(true);
        }
        await openEditorPane(page, "scene");
        await expectThemeInventory(page);
        await expect(page.locator("#themeGrid .theme-card[aria-pressed=true]")).toHaveCount(1);
        await info.attach("scene-studio", { body: await page.screenshot(), contentType: "image/png" });
      });
    }
  });
}

test("secondary Reset menu is keyboard operable, closes and retains undo", async ({ page }) => {
  await page.goto("/?classic");
  await editorReady(page);
  const menu = page.locator("#editorOptions > summary");
  const reset = page.locator("#btnReset");
  await expect(reset).toBeHidden();
  await menu.focus();
  await page.keyboard.press("Space");
  await expect(reset).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(reset).toBeHidden();
  await expect(menu).toBeFocused();
  await page.locator("#text").fill("A quiet city");
  await expect(page.locator("#stage")).toHaveAttribute("aria-label", /A quiet city/);
  await expect(page).toHaveURL(/#c=/);
  await expect.poll(async () => (await decodeLink(page.url())).scenes.map(s => s.text).join("")).toBe("A quiet city");
  await menu.click();
  await reset.click();
  await expect(reset).toBeHidden();
  await page.locator("#btnUndoReset").click();
  await expect(page.locator("#text")).toHaveValue("A quiet city");
  await expect(menu).toBeFocused();
});

test("one settings button holds the language switch and Reset", async ({ page }) => {
  await page.goto("/?classic");
  await editorReady(page);
  const menu = page.locator("#editorOptions > summary");
  const lang = page.locator("#langToggle");
  // Nothing else sits beside Send in the header.
  await expect(page.locator("#headerActions > button:visible")).toHaveCount(await page.locator("#btnShare").isVisible() ? 1 : 0);
  await expect(lang).toBeHidden();
  await menu.click();
  await expect(lang).toBeVisible();
  await expect(page.locator("#btnReset")).toBeVisible();
  const before = await page.locator("html").getAttribute("lang");
  await lang.click();
  await expect(lang).toBeHidden();
  await expect(menu).toBeFocused();
  await expect(page.locator("html")).not.toHaveAttribute("lang", before!);
  await expect(menu).toHaveAttribute("aria-label", before === "en" ? "设置" : "Settings");
});

for (const [width, height] of [[1280, 800], [844, 390]] as const) {
  test(`the settings icon is centred on the Send button at ${width}x${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto("/?classic");
    await editorReady(page);
    const mid = async (selector: string) => {
      const box = (await page.locator(selector).boundingBox())!;
      return box.y + box.height / 2;
    };
    const send = await mid("#btnShare");
    expect(Math.abs(await mid("#editorOptions > summary") - send)).toBeLessThanOrEqual(0.5);
    expect(Math.abs(await mid("#editorOptions > summary svg") - send)).toBeLessThanOrEqual(0.5);
  });
}

test("desktop and Dock presentation do not change the shared artwork", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/?classic");
  await editorReady(page);
  const original = await decodeLink(await editorShareLink(page));
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.locator("#editorEnvironment")).toBeVisible();
  await page.locator("#btnImmersive").click();
  await expect(page.locator("#editorEnvironment")).toBeHidden();
  await expect(page.locator("#panel")).toBeHidden();
  await page.keyboard.press("Escape");
  await expect(page.locator("#editorEnvironment")).toBeVisible();
  await expect(page.locator("#btnImmersive")).toBeFocused();
  expect(await decodeLink(await editorShareLink(page))).toEqual(original);
});

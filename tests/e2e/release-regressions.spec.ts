import { test, expect, type Page } from "@playwright/test";
import { editorReady } from "./helpers";

const MIN_TARGET = 44; // §13: every touch target is at least 44×44 CSS px

/**
 * Every visible, enabled interactive control under `root` whose hit area is
 * smaller than 44×44. A control wrapped in a <label> is measured by that
 * label, since tapping anywhere on it operates the control.
 */
async function undersizedTargets(page: Page, root: string): Promise<string[]> {
  return page.locator(root).evaluate((rootEl, min) => {
    const sel = "button, select, textarea, input:not([type=hidden]), summary, [role=button], a[href]";
    const out: string[] = [];
    for (const el of rootEl.querySelectorAll<HTMLElement>(sel)) {
      if ((el as HTMLButtonElement).disabled) continue;
      if (el.getClientRects().length === 0) continue; // display:none / hidden
      const style = getComputedStyle(el);
      if (style.visibility === "hidden" || el.closest("[inert]")) continue;
      const target = el.closest("label") ?? el;
      const r = target.getBoundingClientRect();
      if (r.width < min - 0.5 || r.height < min - 0.5) {
        const name = el.id ? `#${el.id}` : `${el.tagName.toLowerCase()}.${el.className}`;
        out.push(`${name} ${Math.round(r.width)}×${Math.round(r.height)}`);
      }
    }
    return out;
  }, MIN_TARGET);
}

test("phone viewport: every visible editor and share control is a 44px touch target", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await editorReady(page);
  expect(await undersizedTargets(page, "#panel")).toEqual([]);
  // The collapsed sheet's peek still shows the whole transport bar.
  await page.waitForTimeout(400); // sheet transform transition
  for (const id of ["#btnPlayPause", "#seek", "#unitLine"]) {
    const box = (await page.locator(id).boundingBox())!;
    expect(box.y + box.height, id).toBeLessThanOrEqual(844);
  }
  const brand = (await page.locator(".brand h1").boundingBox())!;
  expect(brand.y, "editor body stays tucked below the peek").toBeGreaterThanOrEqual(844 - 4);
  await page.locator("#sheetHandle").click();
  for (const d of await page.locator("details.group").all()) {
    await d.evaluate((el) => { (el as HTMLDetailsElement).open = true; });
  }
  expect(await undersizedTargets(page, "#panel")).toEqual([]);

  await page.locator("#btnShare").click();
  await expect(page.locator("#shareStatus")).toHaveText("");
  expect(await undersizedTargets(page, "#shareSheet")).toEqual([]);
});

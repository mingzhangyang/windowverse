import { test, expect } from "@playwright/test";
import { createDefaultShowConfig } from "../../src/engine/config/showConfig";
import { encodeShowConfig } from "../../src/sharing/codec/codec";
import type { Page } from "@playwright/test";
import { decodeLink, editorReady, openFresh } from "./helpers";

/** The text the address bar currently carries ("" before the first sync). */
async function linkText(page: Page): Promise<string> {
  try { return (await decodeLink(page.url())).scenes.map((s) => s.text).join(""); } catch { return ""; }
}

async function shortPlayLink(title: string): Promise<string> {
  const base = createDefaultShowConfig();
  const cfg = {
    ...base, title, scenes: [{ text: "A" }],
    playback: { ...base.playback, enterMs: 200, holdMs: 200, exitMs: 200, loop: true },
  };
  return "/#p=" + encodeURIComponent(await encodeShowConfig(cfg));
}

test("U6 recipient: the message is named only after the city has shown it", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto(await shortPlayLink("Only after"));
  await expect(page.locator("#loadingOverlay")).toHaveClass(/\bhidden\b/);
  const title = page.locator("#playTitle");
  await expect(title).toHaveText("Only after"); // still in the accessible tree
  await expect(title).toHaveClass(/\bconcealed\b/);
  await expect(page.locator("#playCta")).toHaveClass(/\bquiet\b/);
  expect(await title.evaluate((el) => getComputedStyle(el).opacity)).toBe("0");
  // The first full pass ends; the loop goes on, the title stays revealed.
  await expect(title).not.toHaveClass(/\bconcealed\b/, { timeout: 10_000 });
  await expect(page.locator("#playCta")).toHaveClass(/\brevealed\b/);
  await page.locator("#playReplay").click();
  await expect(title).not.toHaveClass(/\bconcealed\b/);
});

test("U6 recipient: without autoplay (reduced motion) the message is named at once", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto(await shortPlayLink("Right away"));
  await expect(page.locator("#bigPlay")).toBeVisible();
  await expect(page.locator("#playTitle")).not.toHaveClass(/\bconcealed\b/);
});

test("U6 editor: lighting status is for assistive tech only; char count appears near the limit", async ({ page }) => {
  await page.goto("/");
  await editorReady(page);
  const box = (await page.locator("#unitLine").boundingBox())!;
  expect(box.width).toBeLessThanOrEqual(1);
  expect(box.height).toBeLessThanOrEqual(1);
  await expect(page.locator("#charCount")).toHaveText("");
  await page.locator("#text").fill("灯".repeat(450));
  await expect(page.locator("#charCount")).toContainText("450/500");
  await page.locator("#text").fill("灯");
  await expect(page.locator("#charCount")).toHaveText("");
});

test("U6 editor: Reset can be undone — text, link and draft come back", async ({ page }) => {
  await page.goto("/");
  await editorReady(page);
  await page.locator("#text").fill("别弄丢这封信");
  await expect.poll(() => linkText(page)).toBe("别弄丢这封信");
  await page.locator("#btnReset").click();
  await expect(page.locator("#text")).toHaveValue("我想你了♡");
  await expect(page.locator("#undoToast")).toBeVisible();
  await page.locator("#btnUndoReset").click();
  await expect(page.locator("#text")).toHaveValue("别弄丢这封信");
  await expect.poll(() => linkText(page)).toBe("别弄丢这封信");
  await expect(page.locator("#undoToast")).toBeHidden({ timeout: 5_000 });
  await openFresh(page, "/");
  await editorReady(page);
  await expect(page.locator("#text")).toHaveValue("别弄丢这封信");
});

test("U6 send sheet on desktop keeps the QR open and Copy primary", async ({ page }) => {
  await page.goto("/");
  await editorReady(page);
  await page.locator("#btnShare").click();
  await expect(page.locator("#shareCopy")).toBeEnabled();
  await expect(page.locator("#qrBlock")).toBeVisible();
  await expect(page.locator("#qrToggle")).toBeHidden();
  await expect(page.locator("#shareSheet")).not.toHaveClass(/\bnative-first\b/);
});

test.describe("U6 send sheet on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  test("QR is folded away and native share leads", async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(navigator, "share", { configurable: true, value: async () => {} });
    });
    await page.goto("/");
    await editorReady(page);
    await page.locator("#btnShare").click();
    await expect(page.locator("#shareCopy")).toBeEnabled();
    await expect(page.locator("#shareSheet")).toHaveClass(/\bnative-first\b/);
    await expect(page.locator("#shareNative")).toBeVisible();
    await expect(page.locator("#qrBlock")).toBeHidden();
    const toggle = page.locator("#qrToggle");
    await expect(toggle).toHaveAttribute("aria-expanded", "false");
    await toggle.click();
    await expect(page.locator("#qrBlock")).toBeVisible();
    await expect(toggle).toHaveAttribute("aria-expanded", "true");
    await expect(toggle).toHaveText("收起二维码");
  });
});

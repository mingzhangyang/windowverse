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
    playback: { ...base.playback, enterMs: 200, holdMs: 1500, exitMs: 200, loop: true },
  };
  return "/#p=" + encodeURIComponent(await encodeShowConfig(cfg));
}

test("U6 recipient: the message is named only after the city has shown it", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto(await shortPlayLink("Only after"));
  await expect(page.locator("#loadingOverlay")).toHaveClass(/\bhidden\b/);
  const title = page.locator("#playTitle");
  await expect(title).toHaveText("Only after");
  await expect(title).toHaveAttribute("aria-hidden", "true");
  await expect(title).toHaveClass(/\bconcealed\b/);
  await expect(page).toHaveTitle(/^(一封来自城市的信 · 天际来信|A letter from the city · SkyLetter)$/);
  await expect(page.locator("#playCta")).toHaveClass(/\bquiet\b/);
  expect(await title.evaluate((el) => getComputedStyle(el).opacity)).toBe("0");
  // The first full pass ends; the loop goes on, the title stays revealed.
  // The pass is 9.78 s long: a 10 s wait left ~50–100 ms for the frame that
  // reveals it, which a loaded parallel run could miss. The concealment
  // asserts above already pin "not before the pass ends".
  await expect(title).not.toHaveClass(/\bconcealed\b/, { timeout: 15_000 });
  await expect(page).toHaveTitle(/^Only after · (天际来信|SkyLetter)$/);
  await expect(page.locator("#playCta")).toHaveClass(/\brevealed\b/);
  await page.locator("#playReplay").click();
  await expect(title).not.toHaveClass(/\bconcealed\b/);
});

test("U6 recipient: without autoplay (reduced motion) the message is named at once", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto(await shortPlayLink("Right away"));
  await expect(page.locator("#bigPlay")).toBeVisible();
  await expect(page.locator("#playTitle")).not.toHaveClass(/\bconcealed\b/);
  await expect(page).toHaveTitle(/^Right away · (天际来信|SkyLetter)$/);
});

test("U6 editor: lighting status is for assistive tech only; char count appears near the limit", async ({ page }) => {
  await page.goto("/?classic");
  await editorReady(page);
  const unit = page.locator("#unitLine");
  await expect(unit).toHaveAttribute("role", "status");
  await expect(unit).toHaveAttribute("aria-live", "polite");
  await expect(unit).toHaveAttribute("aria-atomic", "true");
  const box = (await unit.boundingBox())!;
  expect(box.width).toBeLessThanOrEqual(1);
  expect(box.height).toBeLessThanOrEqual(1);
  await expect(page.locator("#charCount")).toHaveText("");
  await page.locator("#text").fill("灯".repeat(450));
  await expect(page.locator("#charCount")).toContainText("450/500");
  await page.locator("#text").fill("灯");
  await expect(page.locator("#charCount")).toHaveText("");
});

test("U6 editor: Reset can be undone — text, link and draft come back", async ({ page }) => {
  await page.goto("/?classic");
  await editorReady(page);
  await page.locator("#text").fill("别弄丢这封信");
  await expect.poll(() => linkText(page)).toBe("别弄丢这封信");
  await page.locator("#editorOptions > summary").click();
  await page.locator("#btnReset").click();
  await expect(page.locator("#text")).toHaveValue("我想你了♡");
  await expect(page.locator("#undoToast")).toBeVisible();
  await page.locator("#btnUndoReset").click();
  await expect(page.locator("#text")).toHaveValue("别弄丢这封信");
  await expect.poll(() => linkText(page)).toBe("别弄丢这封信");
  await expect(page.locator("#undoToast")).toBeHidden({ timeout: 5_000 });
  await openFresh(page, "/?classic");
  await editorReady(page);
  await expect(page.locator("#text")).toHaveValue("别弄丢这封信");
});

for (const inFlight of [false, true]) {
  test(`U6 Reset undo restores the last valid show with invalid text (inFlight=${inFlight})`, async ({ page }) => {
    await page.goto("/?classic");
    await editorReady(page);
    // Wait out startup persistence; a hash alone can get ahead of the applied show.
    await expect.poll(() => linkText(page)).toBe("我想你了♡");
    const original = "别弄丢这封信";
    await page.locator("#text").fill(original);
    await expect(page.locator("#stage")).toHaveAttribute("aria-label", new RegExp(original));
    await expect.poll(() => linkText(page)).toBe(original);
    const oldHash = new URL(page.url()).hash;
    await page.locator("#text").fill("");
    await expect(page.locator("#text")).toHaveAttribute("aria-invalid", "true");
    if (inFlight) {
      await page.evaluate(() => {
        document.getElementById("btnReset")!.click();
        document.getElementById("btnUndoReset")!.click();
      });
    } else {
      await page.locator("#editorOptions > summary").click();
      await page.locator("#btnReset").click();
      await expect.poll(() => linkText(page)).toBe("我想你了♡");
      await page.locator("#btnUndoReset").click();
    }
    await expect(page.locator("#text")).toHaveValue("");
    await expect(page.locator("#text")).toHaveAttribute("aria-invalid", "true");
    await expect(page.locator("#textError")).not.toHaveText("");
    await expect(page.locator("#stage")).toHaveAttribute("aria-label", new RegExp(original));
    // Allow stale load and persistence callbacks time to finish.
    await page.waitForTimeout(800);
    await expect(page.locator("#stage")).toHaveAttribute("aria-label", new RegExp(original));
    expect(new URL(page.url()).hash).toBe(oldHash);
    await openFresh(page, "/?classic");
    await editorReady(page);
    await expect(page.locator("#text")).toHaveValue(original);
  });
}

for (const inFlight of [false, true]) {
  test(`U6 Reset undo resumes valid pending edits (inFlight=${inFlight})`, async ({ page }) => {
    await page.goto("/?classic");
    await editorReady(page);
    await expect.poll(() => linkText(page)).toBe("我想你了♡");
    await page.locator("#text").fill("Letter A");
    await expect(page.locator("#stage")).toHaveAttribute("aria-label", /Letter A/);
    await expect.poll(() => linkText(page)).toBe("Letter A");

    // Type B and Reset in one browser task, before the 400ms apply debounce.
    await page.evaluate(inFlight => {
      const text = document.getElementById("text") as HTMLTextAreaElement;
      text.value = "Letter B";
      text.dispatchEvent(new Event("input", { bubbles: true }));
      document.getElementById("btnReset")!.click();
      if (inFlight) document.getElementById("btnUndoReset")!.click();
    }, inFlight);
    if (!inFlight) {
      await expect.poll(() => linkText(page)).toBe("我想你了♡");
      await page.locator("#btnUndoReset").click();
    }
    await expect(page.locator("#text")).toHaveValue("Letter B");
    await expect(page.locator("#text")).not.toHaveAttribute("aria-invalid", "true");
    await expect(page.locator("#stage")).toHaveAttribute("aria-label", /Letter B/);
    await expect.poll(() => linkText(page)).toBe("Letter B");
    await openFresh(page, "/?classic");
    await editorReady(page);
    await expect(page.locator("#text")).toHaveValue("Letter B");
    await expect(page.locator("#stage")).toHaveAttribute("aria-label", /Letter B/);
  });
}

for (const pending of [false, true]) {
  test(`U6 Reset undo cannot replace a newer editor link (pending=${pending})`, async ({ page }) => {
    await page.goto("/?classic");
    await editorReady(page);
    await page.locator("#text").fill("Letter A");
    await expect.poll(() => linkText(page)).toBe("Letter A");
    const cfg = createDefaultShowConfig();
    const link = "#c=" + encodeURIComponent(await encodeShowConfig({ ...cfg, title: "Letter B", scenes: [{ text: "Letter B" }] }));
    await page.locator("#editorOptions > summary").click();
    await page.locator("#btnReset").click();
    await expect(page.locator("#undoToast")).toBeVisible();
    await page.evaluate(({ hash, pending }) => {
      location.hash = hash;
      if (pending) document.getElementById("btnUndoReset")!.click();
    }, { hash: link, pending });
    await expect(page.locator("#text")).toHaveValue("Letter B");
    await expect(page.locator("#undoToast")).toBeHidden();
    await page.locator("#btnUndoReset").evaluate((el: HTMLButtonElement) => el.click());
    await expect.poll(() => linkText(page)).toBe("Letter B");
    await expect(page.locator("#text")).toHaveValue("Letter B");
  });
}

test("U6 Reset undo cannot discard post-reset edits", async ({ page }) => {
  await page.goto("/?classic");
  await editorReady(page);
  await page.locator("#text").fill("Old letter");
  await expect.poll(() => linkText(page)).toBe("Old letter");
  await page.locator("#editorOptions > summary").click();
  await page.locator("#btnReset").click();
  await expect(page.locator("#undoToast")).toBeVisible();
  await page.locator("#text").fill("New letter");
  await expect(page.locator("#undoToast")).toBeHidden();
  await page.locator("#btnUndoReset").evaluate((el: HTMLButtonElement) => el.click());
  await expect.poll(() => linkText(page)).toBe("New letter");
});

test("U6 send sheet on desktop keeps the QR open and Copy primary", async ({ page }) => {
  await page.goto("/?classic");
  await editorReady(page);
  await page.locator("#btnShare").click();
  await expect(page.locator("#shareCopy")).toBeEnabled();
  await expect(page.locator("#qrBlock")).toBeVisible();
  await expect(page.locator("#qrToggle")).toBeHidden();
  await expect(page.locator("#shareSheet")).not.toHaveClass(/\bnative-first\b/);
});

test.describe("U6 send sheet on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  test("Undo toast stays centered and inside the stage after animation", async ({ page }) => {
    await page.goto("/?classic");
    await editorReady(page);
    await page.locator("#editorOptions > summary").click();
    await page.locator("#btnReset").click();
    const toast = page.locator("#undoToast");
    await expect(toast).toBeVisible();
    await toast.evaluate(async el => { await Promise.all(el.getAnimations().map(a => a.finished)); });
    const stage = (await page.locator("#stageWrap").boundingBox())!;
    const box = (await toast.boundingBox())!;
    expect(Math.abs(box.x + box.width / 2 - (stage.x + stage.width / 2))).toBeLessThan(2);
    expect(box.x).toBeGreaterThanOrEqual(stage.x);
    expect(box.x + box.width).toBeLessThanOrEqual(stage.x + stage.width);
  });

  test("QR is folded away and native share leads", async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(navigator, "share", { configurable: true, value: async () => {} });
    });
    await page.goto("/?classic");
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

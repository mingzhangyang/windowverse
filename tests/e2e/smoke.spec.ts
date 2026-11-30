import { test, expect } from "@playwright/test";
import { decodeShowConfig } from "../../src/sharing/codec/codec";

test("editor loads with stage, transport and all control groups", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("#stage")).toBeVisible();
  await expect(page.locator("#text")).toBeVisible();
  await expect(page.locator("#btnPlayPause")).toBeVisible();
  await expect(page.locator("#seek")).toBeVisible();
  await expect(page.locator("#themeGrid .theme-card")).toHaveCount(6);
  await expect(page.locator("#aspectSeg button")).toHaveCount(4);
  await expect(page.locator("#preset")).toBeVisible();
  await expect(page.locator("#weatherKind")).toBeVisible();
  await expect(page.locator("#camera")).toBeVisible();
});

test("mobile viewport collapses the panel into a bottom sheet", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 640 });
  await page.goto("/");
  await expect(page.locator("#stage")).toBeVisible();
  await expect(page.locator("#btnPlayPause")).toBeVisible();
  await page.locator("#sheetHandle").click();
  await expect(page.locator("#text")).toBeVisible();
});

test("share sheet offers link variants, QR and poster export", async ({ page }) => {
  await page.goto("/");
  await page.locator("#btnShare").click();
  await expect(page.locator("#shareSheet")).toBeVisible();
  await expect(page.locator("#shareLinkText")).not.toHaveValue("");
  await expect(page.locator("#shareLinkText")).toHaveValue(/&play=1$/);
  await expect(page.locator("#shareQr")).toBeVisible();
  await page.locator("#shareVariantEdit").click();
  await expect(page.locator("#shareLinkText")).not.toHaveValue(/&play=1$/);
  await expect(page.locator("#posterSize")).toBeVisible();
  await expect(page.locator("#sharePoster")).toBeVisible();
  await page.locator("#shareClose").click();
  await expect(page.locator("#shareSheet")).toBeHidden();
});

test("play link with a corrupt config shows the friendly error, never a blank page", async ({ page }) => {
  await page.goto("/#c=not-a-real-config&play=1");
  await expect(page.locator("#playError")).toBeVisible();
  await expect(page.locator("#playErrorBtn")).toBeVisible();
  await expect(page.locator("#panel")).toBeHidden();
});


test("recipient controls fit narrow viewports on a valid play route", async ({ page }) => {
  await page.goto("/");
  await page.locator("#btnShare").click();
  await expect(page.locator("#shareLinkText")).toHaveValue(/&play=1$/);
  const url = await page.locator("#shareLinkText").inputValue();
  for (const width of [320, 375]) {
    await page.setViewportSize({ width, height: 640 });
    await page.goto("about:blank");
    await page.goto(url);
    await expect(page.locator("#playCta")).toHaveAttribute("href", /#c=/);
    for (const id of ["playToggle", "playReplay", "playFs", "playCta"]) {
      const control = page.locator("#" + id);
      await expect(control).toBeVisible();
      const box = (await control.boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(width + 0.5);
      expect(box.y).toBeGreaterThanOrEqual(0);
      expect(box.y + box.height).toBeLessThanOrEqual(640.5);
      expect(box.height).toBeGreaterThanOrEqual(44);
    }
  }
});

test("share session rejects delayed results from a closed session", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveURL(/#c=/);
  await page.evaluate(() => {
    const original = Response.prototype.arrayBuffer;
    let release!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    let first = true;
    Object.assign(window, { shareEncodeHeld: false, releaseShareEncode: release });
    Response.prototype.arrayBuffer = async function (this: Response) {
      const hold = first;
      first = false;
      const bytes = await original.call(this);
      if (hold) {
        Object.assign(window, { shareEncodeHeld: true });
        await gate;
      }
      return bytes;
    };
  });
  await page.locator("#btnShare").click();
  await page.waitForFunction(() => (window as unknown as { shareEncodeHeld: boolean }).shareEncodeHeld);
  await expect(page.locator("#shareLinkText")).toHaveValue("");
  await expect(page.locator("#shareCopy")).toBeDisabled();
  await expect(page.locator("#sharePoster")).toBeDisabled();
  await expect(page.locator("#qrBlock")).toBeHidden();
  await page.locator("#shareClose").click();
  await page.locator("#text").fill("NEW");
  await page.locator("#btnShare").click();
  await expect(page.locator("#shareCopy")).toBeEnabled();
  const url = await page.locator("#shareLinkText").inputValue();
  const payload = new URLSearchParams(new URL(url).hash.slice(1)).get("c")!;
  const decoded = await decodeShowConfig(payload);
  expect(decoded.scenes.map((s) => s.text).join("")).toBe("NEW");
  await page.evaluate(async () => {
    (window as unknown as { releaseShareEncode: () => void }).releaseShareEncode();
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
  });
  await expect(page.locator("#shareLinkText")).toHaveValue(url);
  await page.locator("#shareClose").click();
  await page.locator("#btnShare").click();
  await expect(page.locator("#shareCopy")).toBeEnabled();
  await expect(page.locator("#shareLinkText")).toHaveValue(url);
});

test("share dialog contains keyboard focus, blocks editor shortcuts and restores focus", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveURL(/#c=/);
  await page.locator("#btnPlayPause").click();
  await page.locator("#seek").evaluate((el: HTMLInputElement) => {
    el.value = "500";
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });
  const before = await page.locator("#seek").inputValue();
  await page.locator("#btnShare").focus();
  await page.keyboard.press("Enter");
  await expect(page.locator("#shareClose")).toBeFocused();
  await expect(page.locator("#shareCopy")).toBeEnabled();
  await page.keyboard.press("Shift+Tab");
  await expect(page.locator("#sharePoster")).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.locator("#shareClose")).toBeFocused();
  for (const key of ["r", "f", "h", "ArrowLeft", "ArrowRight"]) await page.keyboard.press(key);
  expect(await page.evaluate(() => ({ immersive: document.body.classList.contains("immersive"), fullscreen: !!document.fullscreenElement, inert: document.getElementById("app")!.inert }))).toEqual({ immersive: false, fullscreen: false, inert: true });
  await expect(page.locator("#seek")).toHaveValue(before);
  await page.keyboard.press("Escape");
  await expect(page.locator("#shareSheet")).toBeHidden();
  await expect(page.locator("#btnShare")).toBeFocused();
  expect(await page.locator("#app").evaluate(el => (el as HTMLElement).inert)).toBe(false);
});

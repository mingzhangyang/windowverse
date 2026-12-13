import { expectThemeInventory, openEditorPane } from "./helpers";
import { test, expect } from "@playwright/test";
import { decodeShowConfig } from "../../src/sharing/codec/codec";

test("editor loads with stage, transport and all control groups", async ({ page }) => {
  await page.goto("/?classic");
  await expect(page.locator("#stage")).toBeVisible();
  await expect(page.locator("#text")).toBeVisible();
  await expect(page.locator("#btnPlayPause")).toBeVisible();
  await expect(page.locator("#seek")).toBeVisible();
  await expectThemeInventory(page);
  await expect(page.locator("#aspectSeg button")).toHaveCount(4);
  await expect(page.locator("#pane-scene")).toBeHidden();
  await openEditorPane(page, "scene");
  await expect(page.locator("#weatherKind")).toBeVisible();
  await openEditorPane(page, "motion");
  await expect(page.locator("#presetGrid .preset-card")).toHaveCount(8);
  await expect(page.locator("#presetGrid .preset-card[aria-pressed=true]")).toHaveCount(1);
  await expect(page.locator("#camera")).toBeVisible();
});

test("mobile viewport collapses the panel into a bottom sheet", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 640 });
  await page.goto("/?classic");
  await expect(page.locator("#stage")).toBeVisible();
  await expect(page.locator("#btnPlayPause")).toBeVisible();
  await expect(page.locator("#panelScroll")).toBeHidden();
  await openEditorPane(page, "write");
  await expect(page.locator("#text")).toBeVisible();
  await page.locator('[data-pane="write"]').click();
  await expect(page.locator("#panelScroll")).toBeHidden();
});

test("share sheet offers link variants, QR and poster export", async ({ page }) => {
  await page.goto("/?classic");
  await page.locator("#btnShare").click();
  await expect(page.locator("#shareSheet")).toBeVisible();
  await expect(page.locator("#shareLinkText")).not.toHaveValue("");
  await expect(page.locator("#shareLinkText")).toHaveValue(/\/#p=[bdz]\./);
  await expect(page.locator("#shareQr")).toBeVisible();
  await page.locator("#shareVariantEdit").click();
  await expect(page.locator("#shareLinkText")).toHaveValue(/\/#c=[bdz]\./);
  await expect(page.locator("#posterSize")).toBeVisible();
  await expect(page.locator("#sharePoster")).toBeVisible();
  // M6 export controls: frame image (scale/format) + recording
  await expect(page.locator("#exportScale")).toBeVisible();
  await expect(page.locator("#exportFormat")).toBeVisible();
  await expect(page.locator("#shareFrame")).toBeVisible();
  await expect(page.locator("#shareRecord")).toBeVisible();
  await expect(page.locator("#recordCancel")).toBeHidden();
  await page.locator("#shareClose").click();
  await expect(page.locator("#shareSheet")).toBeHidden();
});

test("play link with a corrupt config shows the friendly error, never a blank page", async ({ page }) => {
  await page.goto("/#c=not-a-real-config&play=1");
  await expect(page.locator("#playError")).toBeVisible();
  await expect(page.locator("#playErrorBtn")).toBeVisible();
  await expect(page.locator("#panel")).toBeHidden();
  // Decoder internals (JSON errors, garbled bytes) never reach the recipient.
  const friendly = "这封天际来信打不开：链接可能已损坏或不完整，请让对方重新发送一次。";
  await expect(page.locator("#playErrorMsg")).toHaveText(friendly);
  // A hash-only navigation to another link reloads the play view itself.
  await Promise.all([page.waitForEvent("load"), page.goto("/#c=garbage&play=1")]);
  await expect(page.locator("#playErrorMsg")).toHaveText(friendly);
});

test("editor with a corrupt link explains it without decoder internals", async ({ page }) => {
  await page.goto("/#c=not-a-real-config");
  // The fallback show has loaded, and the warning is still on screen.
  await expect(page.locator("#loadingOverlay")).toHaveClass(/\bhidden\b/);
  await expect(page.locator("#unitLine")).not.toHaveText("");
  const warning = page.locator("#stageError");
  await expect(warning).toBeVisible();
  await expect(warning).toHaveText("分享链接已损坏或不完整，已载入本地草稿或默认配置。点此关闭。");
  // Later successful loads (edits) do not dismiss it; only the user does.
  await page.locator("#btnReplay").click();
  await expect(page.locator("#unitLine")).not.toHaveText("");
  await expect(warning).toBeVisible();
  await warning.click();
  await expect(warning).toBeHidden();
});

test("share sheet export controls keep their labels on one line", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/?classic");
  await page.locator("#btnShare").click();
  await expect(page.locator("#shareCopy")).toBeEnabled();
  for (const id of ["#sharePoster", "#shareFrame", "#shareCopy"]) {
    const box = await page.locator(id).boundingBox();
    expect(box, id).not.toBeNull();
    // One text line: the button is wider than it is tall.
    expect(box!.width, id).toBeGreaterThan(box!.height);
  }
  await page.setViewportSize({ width: 360, height: 640 });
  for (const id of ["#sharePoster", "#shareFrame"]) {
    const box = (await page.locator(id).boundingBox())!;
    expect(box.width, id).toBeGreaterThan(box.height);
    expect(box.x + box.width, id).toBeLessThanOrEqual(360);
  }
});


test("recipient controls fit narrow viewports on a valid play route", async ({ page }) => {
  await page.goto("/?classic");
  await page.locator("#btnShare").click();
  await expect(page.locator("#shareLinkText")).toHaveValue(/#p=/);
  const url = await page.locator("#shareLinkText").inputValue();
  for (const width of [320, 375]) {
    await page.setViewportSize({ width, height: 640 });
    await page.goto("about:blank");
    await page.goto(url);
    await page.locator("#openSilent").click();
    await expect(page.locator("#playToggle")).toBeEnabled();
    await expect(page.locator("#playCta")).toBeHidden();
    await page.locator("#playSeek").press("End");
    for (const id of ["playSave", "playReplay", "playFs", "playCta", "playEdit"]) {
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
  await page.goto("/?classic");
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
  const params = new URLSearchParams(new URL(url).hash.slice(1));
  const payload = (params.get("p") ?? params.get("c"))!;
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
  await page.goto("/?classic");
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
  // Focus wraps to the last control in the dialog (the recorder, M6).
  await expect(page.locator("#shareRecord")).toBeFocused();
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

// Clipboard permissions vary by browser; deterministic deferred writes let us
// exercise both failure orderings without relying on actual permissions.
test("manual copy feedback belongs to the current variant and latest copy", async ({ page }) => {
  type Attempt = { url: string; resolve: () => void; reject: () => void };
  await page.addInitScript(() => {
    const attempts: Attempt[] = [];
    Object.assign(window, { clipboardAttempts: attempts });
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: {
        writeText: (url: string) => new Promise<void>((resolve, reject) => {
          attempts.push({ url, resolve, reject: () => reject(new Error("Permission denied")) });
        }),
      },
    });
  });
  await page.goto("/?classic");
  await page.locator("#btnShare").click();
  const copy = page.locator("#shareCopy");
  const link = page.locator("#shareLinkText");
  const fallback = page.locator("#shareUrlFallback");
  const status = page.locator("#shareStatus");
  const edit = page.locator("#shareVariantEdit");
  const play = page.locator("#shareVariantLetter");
  await expect(copy).toBeEnabled();
  const playUrl = await link.inputValue();
  expect(playUrl).toMatch(/&letter=1$/);

  const write = async (index: number, expectedUrl: string) => {
    await copy.click();
    expect(await page.evaluate((i) => (window as unknown as { clipboardAttempts: Attempt[] }).clipboardAttempts[i]?.url, index)).toBe(expectedUrl);
  };
  const settle = async (index: number, outcome: "resolve" | "reject") => {
    await page.evaluate(async ({ index, outcome }) => {
      (window as unknown as { clipboardAttempts: Attempt[] }).clipboardAttempts[index]![outcome]();
      await Promise.resolve();
    }, { index, outcome });
  };
  const expectCleared = async () => {
    await expect(fallback).toBeHidden();
    await expect(fallback).toHaveValue("");
    await expect(status).toBeEmpty();
  };

  // A visible manual-copy field must disappear as soon as the variant changes.
  await write(0, playUrl);
  await settle(0, "reject");
  await expect(fallback).toBeVisible();
  await expect(fallback).toHaveValue(playUrl);
  await edit.click();
  const editUrl = await link.inputValue();
  expect(editUrl).toBe(playUrl.replace("#p=", "#c=").replace("&letter=1", ""));
  await expectCleared();

  // Switching away and back still invalidates the old write (not just URL equality).
  await write(1, editUrl);
  await play.click();
  await edit.click();
  await settle(1, "reject");
  await expectCleared();
  await expect(edit).toBeFocused();

  // A newer copy attempt supersedes the earlier one even on the same variant.
  await write(2, editUrl);
  await write(3, editUrl);
  await settle(3, "resolve");
  await expect(status).toHaveText("已复制");
  await settle(2, "reject");
  await expect(status).toHaveText("已复制");
  await expect(fallback).toBeHidden();
  await expect(fallback).toHaveValue("");

  // An old success must not overwrite the current attempt's manual-copy hint.
  await write(4, editUrl);
  await play.click();
  await write(5, playUrl);
  await settle(5, "reject");
  await expect(fallback).toBeVisible();
  await expect(fallback).toHaveValue(playUrl);
  await settle(4, "resolve");
  await expect(status).toContainText("无法自动复制");
  await expect(fallback).toHaveValue(playUrl);
});

test("bundled font: covered text shares without glyph snapshots, slices load from /fonts/", async ({ page }) => {
  const slices: number[] = [];
  page.on("response", (r) => { if (r.url().includes("/fonts/")) slices.push(r.status()); });
  await page.goto("/?classic");
  await page.locator("#text").fill("生日快乐");
  await page.waitForTimeout(1500);
  await page.locator("#btnShare").click();
  await expect(page.locator("#shareCopy")).toBeEnabled();
  const url = await page.locator("#shareLinkText").inputValue();
  expect(url).toMatch(/#p=b\./);
  expect(url.length).toBeLessThan(80);
  await expect(page.locator("#shareSnapshotNote")).toBeHidden();
  const params = new URLSearchParams(new URL(url).hash.slice(1));
  expect((await decodeShowConfig(params.get("p")!)).glyphSnapshots).toBeUndefined();
  expect(slices.length).toBeGreaterThan(0);
  expect(slices.every((s) => s === 200)).toBe(true);
  expect(await page.evaluate(() => document.fonts.check('700 32px "SkyLetter Sans"', "生日快乐"))).toBe(true);
});

test("bundled font arriving after the stage fell back: the link carries what the stage drew", async ({ page }) => {
  // Hold every font slice past the 4 s bundled-font timeout, so the stage
  // draws 我想你了♡ with system fonts; the slices then finish loading
  // before the user shares.
  await page.route("**/fonts/**", async (route) => {
    await new Promise((r) => setTimeout(r, 5500));
    await route.continue();
  });
  await page.goto("/?classic");
  await expect(page.locator("#loadingOverlay")).toHaveClass(/\bhidden\b/, { timeout: 15_000 });
  await expect.poll(
    () => page.evaluate(() => document.fonts.check('700 32px "SkyLetter Sans"', "我想你了")),
    { timeout: 15_000 },
  ).toBe(true);
  await page.locator("#btnShare").click();
  await expect(page.locator("#shareCopy")).toBeEnabled();
  const url = await page.locator("#shareLinkText").inputValue();
  const params = new URLSearchParams(new URL(url).hash.slice(1));
  const snaps = (await decodeShowConfig(params.get("p")!)).glyphSnapshots ?? [];
  expect(snaps.map((s) => s.char)).toEqual(["我", "想", "你", "了", "♡"]);
});

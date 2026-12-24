import { devices, expect, test, type Page } from "@playwright/test";
import { createDefaultShowConfig } from "../../src/engine/config/showConfig";
import { encodeShowConfig } from "../../src/sharing/codec/codec";

// Chromium with an iPhone user agent and a stubbed share sheet. This checks
// which path a save takes; the sheet itself needs a real iPhone.
const { userAgent, viewport, hasTouch, isMobile } = devices["iPhone 15"]!;
test.use({ userAgent, viewport, hasTouch, isMobile });

type Behavior = "allow" | "strict" | "cancel" | "deny" | "error";
interface Call { keys: string[]; name: string; type: string; magic: number[]; hash: string }
type StubWindow = Window & { shareCalls: Call[] };

/** `strict` only opens the sheet within the tap's own task, like a browser
 *  whose tap has expired by the time the image is ready. */
async function stubShareSheet(page: Page, behavior: Behavior): Promise<string[]> {
  await page.addInitScript((mode) => {
    const calls: Call[] = (window as unknown as StubWindow).shareCalls = [];
    let inTap = false;
    window.addEventListener("click", () => { inTap = true; setTimeout(() => { inTap = false; }, 0); }, true);
    Object.defineProperty(navigator, "canShare", { configurable: true, value: (d: ShareData) => !!d.files?.length });
    Object.defineProperty(navigator, "share", {
      configurable: true,
      value: async (data: ShareData) => {
        const allowed = inTap;
        const file = data.files![0]!;
        const bytes = await file.arrayBuffer();
        const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
        calls.push({ keys: Object.keys(data), name: file.name, type: file.type,
          magic: [...new Uint8Array(bytes.slice(0, 3))], hash: digest.join() });
        if (mode === "cancel") throw new DOMException("Dismissed", "AbortError");
        if (mode === "error") throw new DOMException("Broken", "DataError");
        if (mode === "deny" || (mode === "strict" && !allowed)) throw new DOMException("No tap", "NotAllowedError");
      },
    });
  }, behavior);
  const downloads: string[] = [];
  page.on("download", (d) => downloads.push(d.suggestedFilename()));
  return downloads;
}
const calls = (page: Page) => page.evaluate(() => (window as unknown as StubWindow).shareCalls);
const callCount = async (page: Page) => (await calls(page)).length;
const PNG = [0x89, 0x50, 0x4e], JPG = [0xff, 0xd8, 0xff];

async function openSend(page: Page) {
  await page.goto("/?classic");
  await page.locator("#btnShare").click();
  await expect(page.locator("#sharePoster")).toBeEnabled();
}
async function openEndedLetter(page: Page) {
  const base = createDefaultShowConfig();
  const payload = await encodeShowConfig({ ...base, sender: "小北", title: "晚安", scenes: [{ text: "晚安" }],
    playback: { ...base.playback, mode: "whole", loop: false } });
  await page.goto("/#l=" + payload);
  await page.locator("#openSilent").click();
  await expect(page.locator("#playSeek")).toBeEnabled();
  await page.locator("#playSeek").press("End");
  await expect(page.locator("#playSave")).toBeVisible();
}

test.describe.configure({ timeout: 90_000 });
const slow = { timeout: 45_000 };

test("the send dialog hands iPhone the poster and the frame through the share sheet", async ({ page }) => {
  const downloads = await stubShareSheet(page, "allow");
  await openSend(page);
  const status = page.locator("#shareStatus");
  await page.locator("#sharePoster").click();
  await expect(status).toHaveText("海报已保存", slow);
  await page.locator("#shareFrame").click();
  await expect(status).toHaveText("当前帧已保存", slow);
  await page.locator("#exportFormat").selectOption("jpeg");
  await page.locator("#shareFrame").click();
  await expect.poll(() => callCount(page), slow).toBe(3);
  await expect(status).toHaveText("当前帧已保存");
  const [poster, png, jpg] = await calls(page);
  expect(poster).toMatchObject({ keys: ["files"], name: "skyletter-poster-4x5.png", type: "image/png", magic: PNG });
  expect(png).toMatchObject({ keys: ["files"], type: "image/png", magic: PNG });
  expect(png!.name).toMatch(/^skyletter-.+\.png$/);
  expect(jpg).toMatchObject({ keys: ["files"], type: "image/jpeg", magic: JPG });
  expect(jpg!.name).toMatch(/\.jpg$/);
  expect(downloads).toEqual([]);
});

test("a second tap saves the frame chosen by the first, although the show plays on", async ({ page }) => {
  const downloads = await stubShareSheet(page, "strict");
  await openSend(page);
  const status = page.locator("#shareStatus");
  await page.locator("#shareFrame").click();
  await expect(status).toHaveText("刚才那一帧已生成，请再点一次「导出当前帧」", slow);
  await page.waitForTimeout(700);
  await page.locator("#shareFrame").click();
  await expect(status).toHaveText("当前帧已保存");
  const [first, second] = await calls(page);
  expect(second!.hash).toBe(first!.hash);
  expect(await callCount(page)).toBe(2);
  expect(downloads).toEqual([]);
});

test("changing the options or the sheet retires a kept image and its prompt", async ({ page }) => {
  const downloads = await stubShareSheet(page, "strict");
  await openSend(page);
  const status = page.locator("#shareStatus");
  const posterReady = "海报已生成，请再点一次「保存海报」";
  await page.locator("#sharePoster").click();
  await expect(status).toHaveText(posterReady, slow);
  await page.locator("#posterSize").selectOption("1:1");
  await expect(status).toHaveText("");
  await page.locator("#sharePoster").click();
  await expect(status).toHaveText(posterReady, slow);
  await page.locator("#shareClose").click();
  await page.locator("#btnShare").click();
  await expect(page.locator("#sharePoster")).toBeEnabled();
  await page.locator("#sharePoster").click(); // a new sheet: rendered afresh, so prompted again
  await expect(status).toHaveText(posterReady, slow);
  await page.locator("#sharePoster").click();
  await expect(status).toHaveText("海报已保存");
  expect((await calls(page)).map(c => c.name)).toEqual(["4x5", "1x1", "1x1", "1x1"].map(s => `skyletter-poster-${s}.png`));

  await page.locator("#shareFrame").click();
  await expect(status).toContainText("请再点一次", slow);
  await page.locator("#exportFormat").selectOption("jpeg");
  await expect(status).toHaveText("");
  await page.locator("#shareFrame").click();
  await expect(status).toContainText("请再点一次", slow);
  await page.locator("#shareFrame").click();
  await expect(status).toHaveText("当前帧已保存");
  expect((await calls(page)).slice(4).map(c => c.type)).toEqual(["image/png", "image/jpeg", "image/jpeg"]);
  expect(downloads).toEqual([]);
});

test("dismissing the share sheet neither downloads nor claims a save", async ({ page }) => {
  const downloads = await stubShareSheet(page, "cancel");
  await openSend(page);
  for (const [i, id] of ["#sharePoster", "#shareFrame"].entries()) {
    await page.locator(id).click();
    await expect.poll(() => callCount(page), slow).toBe(i + 1);
    await page.waitForTimeout(300); // time for a wrong download or message
    await expect(page.locator("#shareStatus")).toHaveText("");
  }
  expect(downloads).toEqual([]);
});

test("a sheet that is refused twice, or breaks, falls back to a download", async ({ page }) => {
  await stubShareSheet(page, "deny");
  await openSend(page);
  await page.locator("#sharePoster").click();
  await expect(page.locator("#shareStatus")).toContainText("请再点一次", slow);
  const [download] = await Promise.all([page.waitForEvent("download"), page.locator("#sharePoster").click()]);
  expect(download.suggestedFilename()).toBe("skyletter-poster-4x5.png");
  await expect(page.locator("#shareStatus")).toHaveText("海报已保存");

  await stubShareSheet(page, "error");
  await page.reload();
  await page.locator("#btnShare").click();
  await expect(page.locator("#shareFrame")).toBeEnabled();
  const [frame] = await Promise.all([page.waitForEvent("download", slow), page.locator("#shareFrame").click()]);
  expect(frame.suggestedFilename()).toMatch(/\.png$/);
  expect(await callCount(page)).toBe(1);
});

test("a received letter saves its poster on a second tap", async ({ page }) => {
  const downloads = await stubShareSheet(page, "strict");
  await openEndedLetter(page);
  const save = page.locator("#playSave"), status = page.locator("#playSaveStatus");
  await save.click();
  await expect(status).toHaveText("海报已生成，请再点一次「保存海报」", slow);
  await save.click();
  await expect(status).toHaveText("海报已保存");
  const shared = await calls(page);
  expect(shared).toHaveLength(2);
  expect(shared[1]).toEqual({ ...shared[0], keys: ["files"], name: "skyletter-letter.png", type: "image/png", magic: PNG });
  expect(downloads).toEqual([]);
});

test("a received letter stays quiet when its sheet is dismissed", async ({ page }) => {
  const downloads = await stubShareSheet(page, "cancel");
  await openEndedLetter(page);
  await page.locator("#playSave").click();
  await expect.poll(() => callCount(page), slow).toBe(1);
  await expect(page.locator("#playSave")).toBeEnabled();
  await expect(page.locator("#playSaveStatus")).toHaveText("");
  expect(downloads).toEqual([]);
});

/** A recorder that claims `supported` types and writes a small file at once. */
async function stubRecorder(page: Page, supported: string) {
  await page.addInitScript((pattern) => {
    class FakeRecorder {
      static isTypeSupported(type: string) { return new RegExp(pattern).test(type); }
      state = "inactive";
      mimeType: string;
      ondataavailable: ((e: { data: Blob }) => void) | null = null;
      onstop: (() => void) | null = null;
      constructor(_: unknown, options: { mimeType: string }) { this.mimeType = options.mimeType; }
      start() { this.state = "recording"; }
      stop() {
        this.state = "inactive";
        this.ondataavailable?.({ data: new Blob(["film"], { type: this.mimeType }) });
        this.onstop?.();
      }
    }
    Object.assign(window, { MediaRecorder: FakeRecorder });
  }, supported);
}
async function record(page: Page) {
  const base = createDefaultShowConfig();
  const payload = await encodeShowConfig({ ...base, title: "A", scenes: [{ text: "A" }],
    playback: { ...base.playback, loop: false, enterMs: 300, holdMs: 300, exitMs: 300, speed: 2 } });
  await page.goto("/?classic#c=" + payload);
  await page.locator("#btnShare").click();
  await expect(page.locator("#shareRecord")).toBeEnabled();
  await page.locator("#shareRecord").click();
}
const videoReady = "录像已生成，请点「保存录像」";

test("a recording waits for its own tap, as an MP4 that Photos can take", async ({ page }) => {
  const downloads = await stubShareSheet(page, "strict");
  await stubRecorder(page, "."); // like recent Safari: WebM is offered too
  await record(page);
  const status = page.locator("#shareStatus"), save = page.locator("#recordSave");
  await expect(status).toHaveText(videoReady, slow);
  expect(await callCount(page)).toBe(0);
  await save.click();
  await expect(status).toHaveText("录像已保存");
  const [video] = await calls(page);
  expect(video).toMatchObject({ keys: ["files"], name: expect.stringMatching(/^skyletter-A-.+\.mp4$/), type: "video/mp4" });
  expect(await callCount(page)).toBe(1);
  expect(downloads).toEqual([]);
  await page.locator("#shareClose").click();
  await page.locator("#btnShare").click();
  await expect(page.locator("#shareRecord")).toBeEnabled();
  await expect(save).toBeHidden(); // the video left with its sheet
});

test("a dismissed video sheet keeps the recording for another try", async ({ page }) => {
  const downloads = await stubShareSheet(page, "cancel");
  await stubRecorder(page, "mp4");
  await record(page);
  const save = page.locator("#recordSave");
  for (const n of [1, 2]) {
    await expect(save).toBeEnabled(slow);
    await save.click();
    await expect.poll(() => callCount(page)).toBe(n);
    await page.waitForTimeout(300); // time for a wrong download or message
    await expect(page.locator("#shareStatus")).toHaveText(videoReady);
  }
  expect(downloads).toEqual([]);
});

test("a refused video sheet downloads the recording", async ({ page }) => {
  await stubShareSheet(page, "deny");
  await stubRecorder(page, "mp4");
  await record(page);
  await expect(page.locator("#shareStatus")).toHaveText(videoReady, slow);
  const [download] = await Promise.all([page.waitForEvent("download"), page.locator("#recordSave").click()]);
  expect(download.suggestedFilename()).toMatch(/\.mp4$/);
  await expect(page.locator("#shareStatus")).toHaveText("录像已保存");
});

test("a WebM, which Photos cannot take, still downloads by itself", async ({ page }) => {
  await stubShareSheet(page, "allow");
  await stubRecorder(page, "webm");
  const download = page.waitForEvent("download", slow);
  await record(page);
  expect((await download).suggestedFilename()).toMatch(/\.webm$/);
  await expect(page.locator("#recordSave")).toBeHidden();
  expect(await callCount(page)).toBe(0);
});

test.describe("English", () => {
  test.use({ locale: "en-US" });
  test("asks for the second tap in English", async ({ page }) => {
    await stubShareSheet(page, "strict");
    await openSend(page);
    await page.locator("#sharePoster").click();
    await expect(page.locator("#shareStatus")).toHaveText("Poster ready. Tap Save poster again.", slow);
    await page.locator("#shareFrame").click();
    await expect(page.locator("#shareStatus")).toHaveText("That frame is ready. Tap Save frame again.", slow);
  });
});

test.describe("Android", () => {
  test.use({ userAgent: devices["Pixel 7"]!.userAgent });
  test("keeps the plain download even though it can share files", async ({ page }) => {
    await stubShareSheet(page, "allow");
    await openSend(page);
    for (const id of ["#sharePoster", "#shareFrame"]) {
      const [download] = await Promise.all([page.waitForEvent("download", slow), page.locator(id).click()]);
      expect(download.suggestedFilename()).toMatch(/^skyletter-.+\.png$/);
    }
    await openEndedLetter(page);
    const [letter] = await Promise.all([page.waitForEvent("download", slow), page.locator("#playSave").click()]);
    expect(letter.suggestedFilename()).toBe("skyletter-letter.png");
    expect(await callCount(page)).toBe(0);
  });
  test("still records WebM first and downloads it by itself", async ({ page }) => {
    await stubShareSheet(page, "allow");
    await stubRecorder(page, ".");
    const download = page.waitForEvent("download", slow);
    await record(page);
    expect((await download).suggestedFilename()).toMatch(/\.webm$/);
    await expect(page.locator("#recordSave")).toBeHidden();
    expect(await callCount(page)).toBe(0);
  });
});

import { expect, test } from "@playwright/test";

test("unsupported recorder remains disabled after share generation", async ({ page }) => {
  await page.addInitScript(() => { Object.defineProperty(window, "MediaRecorder", { value: undefined, configurable: true }); });
  await page.goto("/?classic");
  await page.locator("#btnShare").click();
  await expect(page.locator("#shareCopy")).toBeEnabled();
  await expect(page.locator("#recordNote")).toBeVisible();
  await expect(page.locator("#shareRecord")).toBeDisabled();
  await expect(page.locator("#shareFrame")).toBeEnabled();
});

test("closing during deferred stop cannot download or finish a new share session", async ({ page }) => {
  await page.clock.install();
  await page.addInitScript(() => {
    class FakeRecorder {
      static isTypeSupported() { return true; }
      state = "inactive";
      mimeType = "video/webm";
      ondataavailable: ((e: { data: Blob }) => void) | null = null;
      onstop: (() => void) | null = null;
      onerror: ((e: unknown) => void) | null = null;
      flush = () => {};
      start() { this.state = "recording"; }
      stop() {
        this.state = "inactive";
        const data = this.ondataavailable, stop = this.onstop;
        this.flush = () => { data?.({ data: new Blob(["old"]) }); stop?.(); };
      }
      constructor() { instances.push(this); }
    }
    const instances: FakeRecorder[] = [];
    Object.assign(window, { MediaRecorder: FakeRecorder, fakeRecordings: instances });
    Object.defineProperty(HTMLCanvasElement.prototype, "captureStream", { configurable: true, value: () => ({ getTracks: () => [{ stop() {} }] }) });
  });
  type Fake = { state: string; flush: () => void };
  const count = (n: number) => page.waitForFunction((n) => {
    const records = (window as unknown as { fakeRecordings: Fake[] }).fakeRecordings;
    return records.length === n && records[n - 1]?.state === "recording";
  }, n);
  const open = async () => {
    await page.locator("#btnShare").click();
    await expect(page.locator("#shareRecord")).toBeEnabled();
    await page.locator("#shareRecord").click();
  };
  await page.goto("/?classic");
  await open(); await count(1);
  await page.clock.fastForward(120_000);
  await page.waitForFunction(() => (window as unknown as { fakeRecordings: Fake[] }).fakeRecordings[0]?.state === "inactive");
  await page.locator("#shareClose").click();
  await open(); await count(2);
  let downloads = 0;
  page.on("download", () => { downloads++; });
  await page.evaluate(() => (window as unknown as { fakeRecordings: Fake[] }).fakeRecordings[0]!.flush());
  await expect(page.locator("#recordCancel")).toBeVisible();
  await expect(page.locator("#shareRecord")).toBeDisabled();
  expect(await page.evaluate(() => (window as unknown as { fakeRecordings: Fake[] }).fakeRecordings[1]!.state)).toBe("recording");
  expect(downloads).toBe(0);
  await page.locator("#recordCancel").click();
  await expect(page.locator("#shareRecord")).toBeEnabled();
});

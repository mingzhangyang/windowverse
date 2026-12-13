import { expect, test } from "@playwright/test";
import { createLetter, letterConfig } from "../../src/letter/document";
import { encodeShowConfig } from "../../src/sharing/codec/codec";

test.use({ viewport: { width: 640, height: 480 } });

test("composer records the mix without enabling speakers and releases it on cancel", async ({ page }) => {
  await page.addInitScript(() => {
    const create = AudioContext.prototype.createMediaStreamDestination;
    AudioContext.prototype.createMediaStreamDestination = function () {
      const node = create.call(this);
      const [track] = node.stream.getAudioTracks();
      Object.assign(window, { captured: track });
      return node;
    };
  });
  await page.goto("/?renderer=2d");
  await page.locator("#letterText").fill("星");
  await page.locator("#lightCity").click();
  await page.locator("#sendLetter").click();
  await expect(page.locator("#recordAudio")).not.toBeChecked();
  await page.locator("#recordAudio").check();
  await page.locator("#shareRecord").click();
  await expect(page.locator("#recordProgress")).toContainText("录制中");
  const state = () => page.evaluate(() => (window as unknown as { captured: MediaStreamTrack }).captured.readyState);
  expect(await state()).toBe("live");
  await page.locator("#recordCancel").click();
  expect(await state()).toBe("ended");
  await page.locator("#shareClose").click();
  await expect(page.locator("#composeSound")).toHaveAttribute("aria-pressed", "false");
});

test("unsupported audio codecs visibly fall back to silent recording", async ({ page }) => {
  await page.addInitScript(() => {
    const supports = MediaRecorder.isTypeSupported.bind(MediaRecorder);
    MediaRecorder.isTypeSupported = m => !/opus|mp4a/.test(m) && supports(m);
  });
  await page.goto("/?classic&renderer=2d");
  await page.locator("#btnShare").click();
  await page.locator("#recordAudio").check();
  await page.locator("#shareRecord").click();
  await expect(page.locator("#shareStatus")).toContainText("无声录像");
  await expect(page.locator("#recordProgress")).toContainText("录制中");
  await page.locator("#recordCancel").click();
});

test("denied audio still allows playback and reading", async ({ page }) => {
  await page.addInitScript(() => {
    AudioContext.prototype.resume = () => Promise.reject(new DOMException("Denied", "NotAllowedError"));
  });
  const encoded = await encodeShowConfig(letterConfig(createLetter(["晚安"], 42)));
  await page.goto("/?renderer=2d#p=" + encodeURIComponent(encoded) + "&letter=1");
  await page.locator("#openSound").click();
  await expect(page.locator("#playSound")).toHaveAttribute("aria-pressed", "false");
  await expect(page.locator("#playToggle")).toHaveAttribute("data-playing", "true");
  await page.locator("#playRead").click();
  await expect(page.locator("#readerText")).toHaveText("晚安");
});

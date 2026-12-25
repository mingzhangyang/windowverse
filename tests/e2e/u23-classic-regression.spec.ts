import { expect, test } from "@playwright/test";
import { createLetter, letterConfig } from "../../src/letter/document";
import { encodeShowConfig } from "../../src/sharing/codec/codec";
import { decodeSharedShow } from "../../src/sharing/letter";
import { planSchedule } from "../../src/engine/animation/schedule";
import { parseShareRoute } from "../../src/sharing/share";

test("QR loads on demand and a failed QR module does not disable link sharing", async ({ page }) => {
  let qrRequests = 0;
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  // The Playwright web server serves Vite source modules.
  await page.route(/\/src\/sharing\/qr\/qr\.ts(?:\?.*)?$/, async route => {
    qrRequests++;
    await gate;
    await route.abort();
  });
  await page.goto("/?classic");
  await expect.poll(() => new URL(page.url()).hash).toMatch(/^#c=/);
  expect(qrRequests).toBe(0);
  await page.locator("#btnShare").click();
  try {
    await expect.poll(() => qrRequests).toBeGreaterThan(0);
    await expect(page.locator("#shareCopy")).toBeEnabled();
    await expect(page.locator("#shareVariantPlay")).toBeEnabled();
    await expect(page.locator("#shareLinkText")).toHaveValue(/#l=/);
    await expect(page.locator("#qrUnavailable")).toBeHidden();
  } finally {
    release();
  }
  await expect(page.locator("#qrUnavailable")).toBeVisible();
  await expect(page.locator("#shareCopy")).toBeEnabled();
});

async function futureHash() {
  const wire = letterConfig(createLetter(["未来"], 7));
  Object.assign(wire.skyLetter, { directorVersion: "999" });
  return "#c=" + await encodeShowConfig(wire);
}

test("unsupported startup link survives a language switch but permits a content edit", async ({ page }) => {
  const hash = await futureHash();
  await page.goto("/?classic" + hash);
  await expect(page.locator("#stageError")).toBeVisible();
  const text = await page.locator("#text").inputValue();
  const lang = await page.locator("html").getAttribute("lang");
  await page.locator("#langToggle").evaluate((el: HTMLButtonElement) => el.click());
  await expect(page.locator("html")).not.toHaveAttribute("lang", lang!);
  await expect(page.locator("#text")).toHaveValue(text);
  await page.waitForTimeout(800);
  expect(new URL(page.url()).hash).toBe(hash);
  await page.locator("#text").fill("新内容");
  await expect.poll(() => new URL(page.url()).hash).not.toBe(hash);
  const decoded = await decodeSharedShow(parseShareRoute(new URL(page.url()).hash).encoded!);
  expect(decoded.config.scenes.map(s => s.text).join("")).toBe("新内容");
});

test("an in-flight URL encode cannot replace an accepted unsupported link", async ({ page }) => {
  const hash = await futureHash();
  await page.goto("/?classic");
  await expect.poll(() => new URL(page.url()).hash).toMatch(/^#c=/);
  await page.evaluate(() => {
    const Native = window.CompressionStream;
    let release!: () => void;
    const gate = new Promise<void>(resolve => { release = resolve; });
    const control = { started: 0, finished: 0, release };
    Object.assign(window, { __u23EncodeGate: control });
    window.CompressionStream = class extends Native {
      constructor(format: CompressionFormat) {
        super(format);
        const readable = this.readable.pipeThrough(new TransformStream({
          async flush() {
            control.started++;
            await gate;
            control.finished++;
          },
        }));
        Object.defineProperty(this, "readable", { value: readable });
      }
    };
  });
  await page.locator("#text").fill("旧编辑");
  await expect.poll(() => page.evaluate(() => Reflect.get(window, "__u23EncodeGate").started)).toBeGreaterThan(0);
  await page.evaluate(destination => { location.hash = destination; }, hash);
  await expect(page.locator("#stageError")).toBeVisible();
  await page.evaluate(() => Reflect.get(window, "__u23EncodeGate").release());
  await expect.poll(() => page.evaluate(() => Reflect.get(window, "__u23EncodeGate").finished)).toBeGreaterThan(0);
  await page.waitForTimeout(800);
  expect(new URL(page.url()).hash).toBe(hash);
});

test("classic hold-only edit changes the mirrored and reshared playback schedule", async ({ page }) => {
  // Only paged letters have a hold to edit: a strip's time comes from its length.
  const letter = { ...createLetter(["春"], 7, "longing"), directorVersion: "1" as const };
  const encoded = await encodeShowConfig(letterConfig(letter));
  const hash = "#c=" + encoded;
  await page.goto("/?classic" + hash);
  await expect(page.locator("#text")).toHaveValue("春");
  await expect(page.locator("#holdMs")).toHaveValue("2500");
  await page.locator("#holdMs").evaluate((el: HTMLInputElement) => {
    el.value = "3500";
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await expect.poll(() => new URL(page.url()).hash).not.toBe(hash);
  const mirrored = await decodeSharedShow(parseShareRoute(new URL(page.url()).hash).encoded!);
  expect(planSchedule(mirrored.config).segments[0]?.holdMs).toBe(3500);
  await page.locator("#btnShare").click();
  await expect(page.locator("#shareCopy")).toBeEnabled();
  const url = await page.locator("#shareLinkText").inputValue();
  const shared = await decodeSharedShow(parseShareRoute(new URL(url).hash).encoded!);
  expect(shared.letter).toBeNull();
  expect(planSchedule(shared.config).segments[0]?.holdMs).toBe(3500);
});

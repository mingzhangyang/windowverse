import { expect, test, type Page } from "@playwright/test";
import { createDefaultShowConfig } from "../../src/engine/config/showConfig";
import { encodeShowConfig } from "../../src/sharing/codec/codec";
import { editorReady, openFresh } from "./helpers";

const title = "私人标题";
const text = "我想你了♡";

async function letterUrl(): Promise<string> {
  return "/#p=" + encodeURIComponent(await encodeShowConfig({
    ...createDefaultShowConfig(), title, scenes: [{ text }],
  })) + "&letter=1";
}

async function listenForAudio(page: Page): Promise<void> {
  await page.addInitScript(() => {
    window.AudioContext = class extends AudioContext {
      constructor() {
        super();
        document.documentElement.dataset.audio = "created";
      }
    };
  });
}

async function expectConcealed(page: Page): Promise<void> {
  await expect(page).toHaveTitle("一封来自城市的信 · 天际来信");
  const tree = await page.locator("body").ariaSnapshot();
  expect(tree).not.toContain(title);
  expect(tree).not.toContain(text);
  await expect(page.locator("#stage")).not.toHaveAttribute("aria-label", /我想你了/);
}

test("keyboard and reduced motion: read without starting audio or the show", async ({ page }) => {
  await listenForAudio(page);
  await page.emulateMedia({ reducedMotion: "reduce" });
  const slices: string[] = [];
  page.on("request", req => { if (req.url().includes("/fonts/")) slices.push(req.url()); });
  await page.goto(await letterUrl());
  await expect(page.getByRole("heading", { name: "有一封信寄给你" })).toBeFocused();
  await expectConcealed(page);
  await expect(page.locator("#playChrome")).toBeHidden();
  await expect(page.locator("#playTitle")).toBeEmpty();
  for (const id of ["openSilent", "openSound", "openRead"]) {
    await page.keyboard.press("Tab");
    await expect(page.locator("#" + id)).toBeFocused();
  }
  await page.keyboard.press("Enter");
  await expect(page.getByRole("dialog")).toBeVisible();
  await expect(page.locator("#readerHeading")).toBeFocused();
  await expect(page.locator("#readerTitle")).toHaveText(title);
  await expect(page.locator("#readerText")).toHaveText(text);
  await page.keyboard.press("Escape");
  await expect(page.locator("#openRead")).toBeFocused();
  await expectConcealed(page);
  expect(slices).toEqual([]);
  await expect(page.locator("html")).not.toHaveAttribute("data-audio", "created");
});

test("new shares wait, silent opening plays, reading pauses and direct links bypass the envelope", async ({ page }) => {
  await listenForAudio(page);
  await page.goto("/?classic");
  await editorReady(page);
  await page.locator("#btnShare").click();
  await expect(page.locator("#shareCopy")).toBeEnabled();
  const url = await page.locator("#shareLinkText").inputValue();
  expect(url).toMatch(/&letter=1$/);
  await expect(page.locator("#sharePreview")).toHaveAttribute("href", url);
  await page.locator("#shareVariantPlay").click();
  const direct = await page.locator("#shareLinkText").inputValue();
  expect(direct).toBe(url.replace("&letter=1", ""));
  await expect(page.locator("#sharePreview")).toHaveAttribute("href", direct);

  await openFresh(page, url);
  await page.locator("#openSilent").click();
  await expect(page.locator("#playToggle")).toBeFocused();
  await expect(page.locator("#playToggle")).toHaveAttribute("data-playing", "true");
  await expectConcealed(page);
  await page.locator("#playRead").click();
  await expect(page.locator("#readerText")).toHaveText(text);
  await expect(page.locator("#playToggle")).toHaveAttribute("data-playing", "false");
  await page.getByRole("button", { name: "关闭正文" }).click();
  await expect(page.locator("#playRead")).toBeFocused();
  await expect(page.locator("html")).not.toHaveAttribute("data-audio", "created");

  await openFresh(page, direct);
  await expect(page.locator("#playToggle")).toHaveAttribute("data-playing", "true");
  await expect(page.locator("#envelope")).toBeHidden();
  await expect(page.locator("html")).not.toHaveAttribute("data-audio", "created");
});

test("phone: sound starts only on request and resets on reload", async ({ page }) => {
  await listenForAudio(page);
  await page.goto(await letterUrl());
  for (const [width, height] of [[568, 320], [320, 568]] as const) {
    await page.setViewportSize({ width, height });
    for (const id of ["openSilent", "openSound", "openRead"]) {
      await expect(page.locator("#" + id)).toBeInViewport({ ratio: 1 });
    }
  }
  await expect(page.locator("html")).not.toHaveAttribute("data-audio", "created");
  await page.locator("#openSound").click();
  await expect(page.locator("#playSound")).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("html")).toHaveAttribute("data-audio", "created");
  await page.locator("#playRead").click();
  await expect(page.locator("#readerText")).toHaveText(text);
  await page.reload();
  await expect(page.locator("#envelope")).toBeVisible();
  await expect(page.locator("html")).not.toHaveAttribute("data-audio", "created");
});

test("without Web Audio a valid letter remains readable, a broken one shows an error", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, "AudioContext", { value: undefined });
    Object.defineProperty(window, "webkitAudioContext", { value: undefined });
  });
  await page.goto(await letterUrl());
  await expect(page.locator("#openSound")).toBeHidden();
  await page.locator("#openRead").click();
  await expect(page.locator("#readerText")).toHaveText(text);
  await openFresh(page, "/#p=broken&letter=1");
  await expect(page.locator("#playErrorBtn")).toBeFocused();
  await expect(page.locator("#errorRead")).toBeHidden();
});

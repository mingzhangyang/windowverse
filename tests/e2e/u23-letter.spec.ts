import { expect, test } from "@playwright/test";
import { createLetter, letterConfig } from "../../src/letter/document";
import { encodeShowConfig } from "../../src/sharing/codec/codec";
import { decodeSharedShow } from "../../src/sharing/letter";
import { parseShareRoute } from "../../src/sharing/share";
import { DRAFT_KEY } from "../../src/app/editorState";

const letter = createLetter(["Hi 🌙", "我想你了♡"], 20261129, "love");
letter.recipient = "小南";
letter.paragraphs[1]!.emphasis = true;

test("U23 reader and playback share the same document", async ({ page }) => {
  const encoded = await encodeShowConfig(letterConfig(letter));
  await page.goto("/#p=" + encoded + "&letter=1");
  await page.locator("#openRead").click();
  await expect(page.locator("#readerTitle")).toHaveText("小南");
  expect(await page.locator("#readerText").textContent()).toBe("Hi 🌙\n我想你了♡");
  await page.keyboard.press("Escape");
  await page.locator("#openSilent").click();
  await expect(page.locator("#playSeek")).toBeEnabled();
  await page.locator("#playSeek").press("End");
  await expect(page.locator("#playTitle")).toHaveText("小南");
  await expect(page.locator("#playCta")).toBeVisible();
});

test("opening and resharing in the classic editor preserves the author document", async ({ page }) => {
  const encoded = await encodeShowConfig(letterConfig(letter));
  await page.goto("/?classic#c=" + encoded);
  await expect(page.locator("#text")).toHaveValue("Hi 🌙我想你了♡");
  await page.locator("#btnShare").click();
  await expect(page.locator("#shareCopy")).toBeEnabled();
  const url = await page.locator("#shareLinkText").inputValue();
  const decoded = await decodeSharedShow(parseShareRoute(new URL(url).hash).encoded!);
  expect(decoded.letter).toMatchObject({ ...letter });
  expect(new URL(page.url()).hash).toBe("#c=" + encoded);
});

test("a newer letter or draft stays recoverable", async ({ page }) => {
  const wire = letterConfig(letter);
  Object.assign(wire.skyLetter, { directorVersion: "999" });
  const encoded = await encodeShowConfig(wire);
  await page.goto("/#p=" + encoded + "&letter=1");
  await expect(page.locator("#playErrorMsg")).toContainText("请保留链接");
  const raw = '{"version":999,"state":{"text":"原件"}}';
  await page.evaluate(([key, data]) => localStorage.setItem(key!, data!), [DRAFT_KEY, raw]);
  await page.locator("#playErrorBtn").click();
  await expect(page.locator("#stageError")).toContainText("保留原件");
  await page.locator("#text").fill("新内容");
  await expect.poll(() => new URL(page.url()).hash).toMatch(/^#c=/);
  expect(await page.evaluate(k => localStorage.getItem(k), DRAFT_KEY)).toBe(raw);
});

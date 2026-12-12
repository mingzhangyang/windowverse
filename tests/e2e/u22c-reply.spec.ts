import { expect, test, type Page } from "@playwright/test";
import { createDefaultShowConfig } from "../../src/engine/config/showConfig";
import { DRAFT_KEY, serializeDraft, starterEditorState } from "../../src/app/editorState";
import { encodeShowConfig } from "../../src/sharing/codec/codec";
import { decodeLink } from "./helpers";

const oldDraft = serializeDraft({ ...starterEditorState("zh"), text: "草稿箱里的信" });
const original = {
  ...createDefaultShowConfig(), seed: 776, theme: "winter-letter" as const,
  sender: "原署名", title: "原标题", scenes: [{ text: "原信正文" }],
  glyphSnapshots: [{ char: "原", size: 24, fontId: "old", glyphVersion: "1", width: 1, height: 1, data: [1] }],
};
async function letter(page: Page) {
  await page.addInitScript(([key, value]) => {
    if (!localStorage.getItem(key!)) localStorage.setItem(key!, value!);
  }, [DRAFT_KEY, oldDraft]);
  await page.goto("/#p=" + await encodeShowConfig(original) + "&letter=1");
  await expect(page.locator("#openRead")).toBeVisible();
  return page.url();
}
const saved = (page: Page) => page.evaluate(key => localStorage.getItem(key), DRAFT_KEY);

test("reply by keyboard, reload and reshare only the new letter", async ({ page }, info) => {
  const url = await letter(page);
  await page.locator("#openSilent").click();
  await expect(page.locator("#playSeek")).toBeEnabled();
  await page.locator("#playSeek").press("End");
  await page.locator("#playCta").press("Enter");
  await expect(page).toHaveURL(/#reply=/);
  const text = page.locator("#text");
  await expect(text).toBeFocused();
  await expect(text).toHaveValue("");
  await expect(page.locator("#sender")).toHaveValue("");
  await expect(page.locator("#btnShare")).toBeDisabled();
  await expect(page.locator("#envelope")).toHaveClass(/east/);
  expect(await page.evaluate(() => JSON.stringify(history.state))).not.toContain("原");
  await page.screenshot({ path: info.outputPath("reply.png") });
  await text.fill("收到啦");
  await page.locator("#sender").fill("小月");
  await page.reload();
  await expect(text).toHaveValue("收到啦");
  await expect(page.locator("#sender")).toHaveValue("小月");
  await page.locator("#btnShare").click();
  await expect(page.locator("#shareCopy")).toBeEnabled();
  const link = await page.locator("#shareLinkText").inputValue();
  const decoded = await decodeLink(link);
  expect(decoded).toMatchObject({ title: "收到啦", sender: "小月", scenes: [{ text: "收到啦" }],
    theme: "winter-letter", seed: 776, playback: { loop: false }, replyWindow: "east" });
  expect(JSON.stringify(decoded)).not.toContain("原");
  expect(link).not.toContain("#reply=");
  await page.locator("#shareClose").click();
  expect(await saved(page)).toBe(oldDraft);
  await page.locator("#backToLetter").click();
  await expect(page).toHaveURL(url);
  await page.locator("#openRead").click();
  await expect(page.locator("#readerText")).toHaveText("原信正文");
  await page.locator("#readerReply").click();
  await expect(text).toHaveValue("收到啦");
  await page.locator("#myDraft").click();
  await expect(text).toHaveValue("草稿箱里的信");
  await page.goto(link);
  await expect(page.locator("#envelope")).toHaveClass(/east/);
  await page.locator("#openRead").click();
  await expect(page.locator("#readerText")).toHaveText("收到啦");
  await expect(page.locator("#readerSender")).toContainText("小月");
  await page.locator("#readerReply").click();
  await expect(text).toHaveValue("");
  await expect(page.locator("#envelope")).not.toHaveClass(/east/);
});

test("phone static reading, copy, Back and Forward keep three drafts separate", async ({ page }, info) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await letter(page);
  await page.locator("#openRead").click();
  await page.locator("#readerReply").click();
  const text = page.locator("#text");
  await expect(text).toBeFocused();
  await page.screenshot({ path: info.outputPath("phone.png") });
  await text.fill("尚未预览的回信");
  await page.goBack();
  await expect(page.locator("#openRead")).toBeVisible();
  await page.goForward();
  await expect(text).toHaveValue("尚未预览的回信");
  await page.goBack();
  await page.locator("#openRead").click();
  await page.locator("#readerEdit").click();
  await expect(page).toHaveURL(/#copy=/);
  await expect(text).toHaveValue("原信正文");
  await expect(page.locator("#sender")).toHaveValue("原署名");
  await text.fill("修改的副本");
  await page.locator("#backToLetter").click();
  await page.locator("#openRead").click();
  await page.locator("#readerReply").click();
  await expect(text).toHaveValue("尚未预览的回信");
  await page.locator("#editorOptions summary").click();
  await page.locator("#btnReset").click();
  await expect(text).toHaveValue("");
  await page.locator("#btnUndoReset").click();
  await expect(text).toHaveValue("尚未预览的回信");
  expect(await saved(page)).toBe(oldDraft);
});

test("direct play with session storage blocked uses history without writing to the main draft", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, "sessionStorage", { get() { throw new DOMException("blocked"); } });
  });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/#p=" + await encodeShowConfig(original));
  await page.locator("#playCta").click();
  const text = page.locator("#text");
  await expect(text).toHaveValue("");
  await text.fill("不依赖存储");
  await page.reload();
  await expect(text).toHaveValue("不依赖存储");
  await text.fill("");
  await page.reload();
  await expect(text).toBeFocused();
  await expect(text).toHaveValue("");
  await expect(page.locator("#btnShare")).toBeDisabled();
  expect(await saved(page)).toBeNull();
});

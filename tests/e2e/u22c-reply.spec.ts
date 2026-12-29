import { expect, test, type Page } from "@playwright/test";
import { createDefaultShowConfig } from "../../src/engine/config/showConfig";
import { DRAFT_KEY, serializeDraft, starterEditorState } from "../../src/app/editorState";
import { encodeShowConfig } from "../../src/sharing/codec/codec";
import { COMPOSITION_KEY } from "../../src/app/composition";
import { WINTER_LAYOUT } from "../../src/engine/city/city";
import { createLetter, letterConfig } from "../../src/letter/document";
import { sealLetter } from "./composer";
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
  await page.goto("/#l=" + await encodeShowConfig(original));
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
  const text = page.locator("#letterText");
  await expect(text).toBeFocused();
  await expect(text).toHaveValue("");
  await expect(page.locator("#fromName")).toHaveValue("");
  await expect(page.locator("#lightCity")).toBeDisabled();
  await expect(page.locator("#sendLetter")).toBeHidden();
  await expect(page.locator("#saveIssue")).toBeHidden();
  expect(await page.evaluate(() => JSON.stringify(history.state))).not.toContain("原");
  await page.screenshot({ path: info.outputPath("reply.png") });
  await text.fill("收到啦");
  await expect(page.locator("#saveIssue")).toContainText("当前标签页");
  await text.press("Control+Enter");
  await page.locator("#fromName").fill("小月");
  await page.reload();
  await expect(text).toHaveValue("收到啦");
  await expect(page.locator("#fromName")).toHaveValue("小月");
  const { url: link } = await sealLetter(page);
  const decoded = await decodeLink(link);
  expect(decoded).toMatchObject({ title: "收到啦", sender: "小月", scenes: [{ text: "收到啦" }],
    theme: "winter-letter", seed: 776, playback: { loop: false }, replyWindow: "east" });
  expect(JSON.stringify(decoded)).not.toContain("原");
  expect(link).not.toContain("#reply=");
  await page.locator("#shareClose").click();
  expect(await saved(page)).toBe(oldDraft);
  await page.locator("#backToReceived").click();
  await expect(page).toHaveURL(url);
  await page.locator("#openRead").click();
  await expect(page.locator("#readerText")).toHaveText("原信正文");
  await page.locator("#readerReply").click();
  await expect(text).toHaveValue("收到啦");
  // The recipient's own page knows nothing of the reply.
  await page.locator(".mast strong a").click();
  await expect(page).toHaveURL(/\/$/);
  await expect(text).toHaveValue("");
  await expect(page.locator("#resumeLetter")).toBeHidden();
  expect(await page.evaluate(key => localStorage.getItem(key), COMPOSITION_KEY)).toBeNull();
  await page.goto(link);
  await expect(page.locator("#envelope")).toHaveClass(/east/);
  await page.locator("#openRead").click();
  await expect(page.locator("#readerText")).toHaveText("收到啦");
  await expect(page.locator("#readerSender")).toContainText("小月");
  await page.locator("#readerReply").click();
  await expect(text).toHaveValue("");
  // Letters back and forth take turns at the two windows.
  expect(await page.evaluate(() => history.state.letterDraft.letter.replyWindow)).toBeUndefined();
});

test("phone static reading, copy, Back and Forward keep three drafts separate", async ({ page }, info) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await letter(page);
  await page.locator("#openRead").click();
  await page.locator("#readerReply").click();
  const text = page.locator("#text"), reply = page.locator("#letterText");
  await expect(reply).toBeFocused();
  await page.screenshot({ path: info.outputPath("phone.png") });
  await reply.fill("尚未预览的回信");
  await page.goBack();
  await expect(page.locator("#openRead")).toBeVisible();
  await page.goForward();
  await expect(reply).toHaveValue("尚未预览的回信");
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
  await expect(reply).toHaveValue("尚未预览的回信");
  // The language button reloads the page. The reply stays.
  await page.locator("#composeLang").click();
  await expect(page.locator("#backToReceived")).toHaveText("Back to letter");
  await expect(reply).toHaveValue("尚未预览的回信");
  expect(await saved(page)).toBe(oldDraft);
});

test("direct play with session storage blocked uses history without writing to the main draft", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, "sessionStorage", { get() { throw new DOMException("blocked"); } });
  });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/#p=" + await encodeShowConfig(original));
  await page.locator("#playCta").click();
  const text = page.locator("#letterText");
  await expect(text).toHaveValue("");
  await text.fill("不依赖存储");
  await page.reload();
  await expect(text).toHaveValue("不依赖存储");
  await text.fill("");
  await page.reload();
  await expect(text).toBeFocused();
  await expect(text).toHaveValue("");
  await expect(page.locator("#lightCity")).toBeDisabled();
  expect(await saved(page)).toBeNull();
});

test("a reply is written in the new page even when the letter was opened in the classic one", async ({ page }) => {
  await page.goto("/?classic#l=" + await encodeShowConfig(original));
  await page.locator("#openRead").click();
  await page.locator("#readerReply").click();
  await expect(page.locator("#letterText")).toBeFocused();
});

for (const path of ["/", "/?classic"]) test(`a copy of a letter opened at ${path} keeps everything its author chose`, async ({ page }, info) => {
  const letter = createLetter(["今天下雪了。", "我想你了♡"], 776, "goodnight");
  Object.assign(letter, { theme: "winter-letter", cityId: WINTER_LAYOUT, textFit: "1", camera: { ...letter.camera, track: "2" },
    recipient: "小北", sender: "小南", keepsake: "老地方见", aspectRatio: "9:16", weather: { kind: "heavy-rain", intensity: .4 } });
  letter.paragraphs[1]!.emphasis = true;
  await page.goto(path + "#l=" + await encodeShowConfig(letterConfig(letter)));
  const url = page.url();
  await page.locator("#openRead").click();
  await page.locator("#readerEdit").click();
  await expect(page).toHaveURL(/#copy=/);
  const text = page.locator("#letterText"), paragraphs = page.locator("#paragraphIndex");
  await expect(text).toBeFocused();
  await expect(text).toHaveValue("今天下雪了。");
  await expect(paragraphs.locator("option")).toHaveCount(2);
  await expect(page.locator("#toName")).toHaveValue("小北");
  await expect(page.locator("#fromName")).toHaveValue("小南");
  // All but what is hidden in a window: that is for whoever finds it.
  await expect(page.locator("#keepsake")).toHaveValue("");
  await expect(page.locator("#saveIssue")).toContainText("当前标签页");
  await page.screenshot({ path: info.outputPath("copy.png") });

  const same = await decodeLink((await sealLetter(page)).url);
  expect(same).toMatchObject(JSON.parse(JSON.stringify(letterConfig({ ...letter, keepsake: undefined }))));
  expect(same).not.toHaveProperty("keepsake");
  await page.locator("#shareClose").click();

  await text.fill("昨天下雪了。");
  await page.reload();
  await expect(text).toHaveValue("昨天下雪了。");
  await paragraphs.selectOption({ index: 1 });
  await expect(page.locator("#emphasis")).toBeChecked();
  const changed = await decodeLink((await sealLetter(page)).url);
  expect(changed).toMatchObject({ scenes: [{ text: "昨天下雪了。" }, { text: "我想你了♡", emphasis: true }], skyLetter: { mood: "goodnight", recipient: "小北" } });
  await page.locator("#shareClose").click();
  expect(await page.evaluate(key => localStorage.getItem(key), COMPOSITION_KEY)).toBeNull();

  await page.locator("#backToReceived").click();
  await expect(page).toHaveURL(url);
  await page.locator("#openRead").click();
  await expect(page.locator("#readerText")).toHaveText("今天下雪了。\n我想你了♡");
  await page.locator("#readerEdit").click();
  await expect(paragraphs.locator("option").first()).toHaveText("1 · 昨天下雪了。");
});

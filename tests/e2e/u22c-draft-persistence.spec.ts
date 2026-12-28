import { expect, test, type Page } from "@playwright/test";
import { createDefaultShowConfig } from "../../src/engine/config/showConfig";
import { encodeShowConfig } from "../../src/sharing/codec/codec";
import { sealLetter } from "./composer";
import { decodeLink, openEditorPane } from "./helpers";

async function sourceLetter(page: Page) {
  const base = createDefaultShowConfig();
  const config = { ...base, typography: { ...base.typography, matrixSize: 32 } };
  await page.goto("/#l=" + await encodeShowConfig(config));
  await expect(page.locator("#openRead")).toBeVisible();
  return page.url();
}

// A reply opens in the composer, a copy in the classic editor.
const fields = { reply: "#letterText", copy: "#text" };
async function openDraft(page: Page, kind: "reply" | "copy") {
  await page.locator("#openRead").click();
  await page.locator(kind === "reply" ? "#readerReply" : "#readerEdit").click();
  await expect(page).toHaveURL(new RegExp(`#${kind}=`));
  await expect(page.locator(fields[kind])).toBeFocused();
}

async function expectSharedSize(page: Page, size: number) {
  await page.locator("#btnShare").click();
  await expect(page.locator("#shareCopy")).toBeEnabled();
  const link = await page.locator("#shareLinkText").inputValue();
  expect((await decodeLink(link)).typography.matrixSize).toBe(size);
  await page.locator("#shareClose").click();
}

test("isolated copy and reply keep matrix detail across reload and reopen", async ({ page }) => {
  const url = await sourceLetter(page);
  await openDraft(page, "copy");
  const glyph = page.locator("#glyphDetail");
  await expect(glyph).toHaveValue("32");
  await page.locator("#sender").fill("copy sender");
  await page.reload();
  await expect(glyph).toHaveValue("32");
  await expectSharedSize(page, 32);
  await openEditorPane(page, "scene", true);
  await glyph.selectOption("16");
  await page.reload();
  await expect(glyph).toHaveValue("16");
  await expectSharedSize(page, 16);
  await page.locator("#backToLetter").click();
  await expect(page).toHaveURL(url);
  await openDraft(page, "copy");
  await expect(glyph).toHaveValue("16");
  await page.locator("#backToLetter").click();
  await openDraft(page, "reply");
  await page.locator("#letterText").fill("Hello");
  await page.locator("#lightCity").click();
  await page.locator("#cityTab").click();
  await page.locator("#cityPage summary").click();
  const matrix = page.locator("#matrix");
  await matrix.selectOption("32");
  await page.reload();
  await expect(matrix).toHaveValue("32");
  expect((await decodeLink((await sealLetter(page)).url)).typography.matrixSize).toBe(32);
});

for (const mode of ["blocked", "quota"] as const) {
  test(`${mode} session storage: reopen and alternate independent drafts`, async ({ page }) => {
    await page.addInitScript(mode => {
      if (mode === "blocked") Object.defineProperty(window, "sessionStorage", { get() { throw new DOMException("blocked"); } });
      else {
        const set = Storage.prototype.setItem;
        Storage.prototype.setItem = function (key, value) {
          if (this === sessionStorage) throw new DOMException("full", "QuotaExceededError");
          return set.call(this, key, value);
        };
      }
    }, mode);
    const url = await sourceLetter(page);
    const reply = page.locator(fields.reply), copy = page.locator(fields.copy);
    await openDraft(page, "reply");
    await reply.fill("reply draft");
    await page.reload();
    await expect(reply).toHaveValue("reply draft");
    await page.locator("#backToReceived").click();
    await expect(page).toHaveURL(url);
    await openDraft(page, "reply");
    await expect(reply).toHaveValue("reply draft");
    await reply.fill("latest reply");
    await page.goBack();
    await expect(page).toHaveURL(url);
    await openDraft(page, "copy");
    await copy.fill("copy draft");
    await page.locator("#backToLetter").click();
    await openDraft(page, "reply");
    await expect(reply).toHaveValue("latest reply");
    await reply.fill("");
    await page.locator("#backToReceived").click();
    await openDraft(page, "copy");
    await expect(copy).toHaveValue("copy draft");
    await page.locator("#backToLetter").click();
    await openDraft(page, "reply");
    await expect(reply).toHaveValue("");
  });
}

// A source entry may keep its last fallback even after a successful save:
// visiting another letter cuts off the forward entry with the clear marker.
test("storage recovery and truncated forward history keep the latest saved reply", async ({ page }) => {
  await page.addInitScript(() => {
    const set = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (this === sessionStorage && localStorage.getItem("test-letter-quota") === "full") {
        throw new DOMException("full", "QuotaExceededError");
      }
      return set.call(this, key, value);
    };
  });
  const url = await sourceLetter(page);
  await page.evaluate(() => localStorage.setItem("test-letter-quota", "full"));
  const text = page.locator(fields.reply);
  await openDraft(page, "reply");
  await text.fill("old history backup");
  await page.locator("#backToReceived").click();
  await openDraft(page, "reply");
  await expect(text).toHaveValue("old history backup");
  await page.evaluate(() => localStorage.removeItem("test-letter-quota"));
  await text.fill("newest stored reply");
  await page.locator("#backToReceived").click();
  await expect(page).toHaveURL(url);
  await expect(page.locator("#openRead")).toBeVisible();
  expect(await page.evaluate(() => !!history.state?.letterFallbacks?.reply)).toBe(true);

  const other = { ...createDefaultShowConfig(), title: "Another letter", scenes: [{ text: "Another letter" }] };
  const otherHash = "#l=" + await encodeShowConfig(other);
  await Promise.all([
    page.waitForEvent("domcontentloaded"),
    page.evaluate(hash => { location.hash = hash; }, otherHash),
  ]);
  await expect(page).toHaveURL(new URL(otherHash, url).href);
  await page.locator("#openRead").click();
  await expect(page.locator("#readerText")).toHaveText("Another letter");
  await page.goBack();
  await expect(page).toHaveURL(url);
  await openDraft(page, "reply");
  await expect(text).toHaveValue("newest stored reply");
  await page.reload();
  await expect(text).toHaveValue("newest stored reply");
  await page.locator("#lightCity").click();
  expect((await decodeLink((await sealLetter(page)).url)).scenes.map(s => s.text).join("")).toBe("newest stored reply");
});

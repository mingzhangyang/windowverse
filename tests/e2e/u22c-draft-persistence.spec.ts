import { expect, test, type Page } from "@playwright/test";
import { createDefaultShowConfig } from "../../src/engine/config/showConfig";
import { encodeShowConfig } from "../../src/sharing/codec/codec";
import { decodeLink, openEditorPane } from "./helpers";

async function sourceLetter(page: Page) {
  const base = createDefaultShowConfig();
  const config = { ...base, typography: { ...base.typography, matrixSize: 32 } };
  await page.goto("/#p=" + await encodeShowConfig(config) + "&letter=1");
  await expect(page.locator("#openRead")).toBeVisible();
  return page.url();
}

async function openDraft(page: Page, kind: "reply" | "copy") {
  await page.locator("#openRead").click();
  await page.locator(kind === "reply" ? "#readerReply" : "#readerEdit").click();
  await expect(page).toHaveURL(new RegExp(`#${kind}=`));
  await expect(page.locator("#text")).toBeFocused();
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
  await page.locator("#text").fill("Hello");
  await openEditorPane(page, "scene", true);
  await glyph.selectOption("32");
  await page.reload();
  await expect(glyph).toHaveValue("32");
  await expectSharedSize(page, 32);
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
    const text = page.locator("#text");
    await openDraft(page, "reply");
    await text.fill("reply draft");
    await page.reload();
    await expect(text).toHaveValue("reply draft");
    await page.locator("#backToLetter").click();
    await expect(page).toHaveURL(url);
    await openDraft(page, "reply");
    await expect(text).toHaveValue("reply draft");
    await text.fill("latest reply");
    await page.goBack();
    await expect(page).toHaveURL(url);
    await openDraft(page, "copy");
    await text.fill("copy draft");
    await page.locator("#backToLetter").click();
    await openDraft(page, "reply");
    await expect(text).toHaveValue("latest reply");
    await text.fill("");
    await page.locator("#backToLetter").click();
    await openDraft(page, "copy");
    await expect(text).toHaveValue("copy draft");
    await page.locator("#backToLetter").click();
    await openDraft(page, "reply");
    await expect(text).toHaveValue("");
  });
}

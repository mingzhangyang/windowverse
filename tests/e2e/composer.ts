import { expect, type Page } from "@playwright/test";
import { parseShareRoute } from "../../src/sharing/share";

export async function blankLetter(page: Page, url = "/") {
  await page.goto(url);
  // On a cold Vite worker the editor may still be loading its chunks.
  await expect(page.locator("#loadingOverlay")).toHaveClass(/hidden/, { timeout: 15_000 });
  const input = page.locator("#letterText");
  await expect(input).toHaveValue("");
  return input;
}

export async function enterSample(page: Page, sample: string, url = "/") {
  const input = await blankLetter(page, url);
  // Playwright's fill step would put the entire message in the HTML report.
  await input.focus();
  await input.evaluate((field: HTMLTextAreaElement, value) => {
    field.setRangeText(value);
    field.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText", data: value }));
  }, sample);
  await page.locator("#lightCity").click();
}

export async function sealLetter(page: Page) {
  await page.locator("#sendLetter").click();
  await expect(page.locator("#shareCopy")).toBeEnabled();
  const url = await page.locator("#shareLinkText").inputValue();
  const route = parseShareRoute(new URL(url).hash);
  if (!route.letter || !route.encoded) throw Error("Expected a sealed letter");
  return { url, encoded: route.encoded };
}

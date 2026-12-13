import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";

// Independently constructed wire fixtures (v4 masks and UTF-8/UTF-16
// paragraphs, plus raw DEFLATE for m.). Do not regenerate with the app's
// encoder: the first rollout intentionally still writes only v3/v2 links.
const links = JSON.parse(readFileSync(new URL("../fixtures/share-links-v4-recipient.json", import.meta.url), "utf8"));

for (const { encoded, title, text, marker } of links) {
  test(`v4 ${encoded[0]}. recipient opens a fixed link and reads exact text`, async ({ page }) => {
    await page.goto("/#l=" + encoded);
    await expect(page.locator("#envelope")).toBeVisible();
    await expect(page.locator("#playChrome")).toBeHidden();
    await expect(page.locator("#playTitle")).toBeEmpty();
    const tree = await page.locator("body").ariaSnapshot();
    expect(tree).not.toContain(title);
    expect(tree).not.toContain(marker);
    await page.locator("#openRead").click();
    await expect(page.locator("#readerTitle")).toHaveText(title);
    await expect(page.locator("#readerText")).toBeVisible();
    await expect.poll(() => page.locator("#readerText").textContent()).toBe(text);

    // A fresh document, not hash-only navigation from the open reader.
    await page.goto("about:blank");
    await page.goto("/#p=" + encoded);
    await expect(page.locator("#playChrome")).toBeVisible();
    await expect(page.locator("#envelope")).toBeHidden();
    await page.locator("#playRead").click();
    await expect(page.locator("#readerTitle")).toHaveText(title);
    await expect(page.locator("#readerText")).toBeVisible();
    await expect.poll(() => page.locator("#readerText").textContent()).toBe(text);
  });
}

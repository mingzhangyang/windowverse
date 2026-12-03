import { expect, type Page } from "@playwright/test";
import { decodeShowConfig } from "../../src/sharing/codec/codec";

/** Wait until the editor has loaded a show and synced it into the URL. */
export async function editorReady(page: Page): Promise<void> {
  await expect(page.locator("#loadingOverlay")).toHaveClass(/\bhidden\b/);
  await expect(page.locator("#unitLine")).not.toHaveText("");
}

/** Open the share sheet and return the editor-variant link it generated. */
export async function editorShareLink(page: Page): Promise<string> {
  await page.locator("#btnShare").click();
  await expect(page.locator("#shareSheet")).toBeVisible();
  await expect(page.locator("#shareStatus")).toHaveText("");
  await page.locator("#shareVariantEdit").click();
  const url = await page.locator("#shareLinkText").inputValue();
  expect(url).toMatch(/#c=/);
  await page.locator("#shareClose").click();
  await expect(page.locator("#shareSheet")).toBeHidden();
  return url;
}

export async function decodeLink(url: string) {
  const m = /[#&]c=([^&]+)/.exec(new URL(url).hash);
  if (!m) throw new Error("no #c= payload in " + url);
  return decodeShowConfig(decodeURIComponent(m[1]!));
}

/**
 * Boot the app fresh on `url`. A hash-only goto keeps the running editor,
 * whose debounced URL sync can rewrite the hash back before a reload; leave
 * the document first so the new link is the one that loads.
 */
export async function openFresh(page: Page, url: string): Promise<void> {
  await page.goto("about:blank");
  await page.goto(url);
}

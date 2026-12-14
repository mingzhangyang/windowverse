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
  const m = /[#&][cpl]=([^&]+)/.exec(new URL(url).hash);
  if (!m) throw new Error("no #c= / #p= / #l= payload in " + url);
  return decodeShowConfig(decodeURIComponent(m[1]!));
}

/**
 * Boot the app fresh on `url` in a new document. A hash-only goto is
 * handled in place by the running editor (hashchange); tests that need a
 * cold init (draft vs link precedence, startup paths) leave the document
 * first.
 */
export async function openFresh(page: Page, url: string): Promise<void> {
  await page.goto("about:blank");
  await page.goto(url);
}

/** Open an editor pane through the same button a user would use. */
export async function openEditorPane(page: Page, pane: "write" | "scene" | "motion", advanced = false): Promise<void> {
  await expect(page.locator("body")).toHaveClass(/\beditor-chrome-ready\b/);
  const button = page.locator(`[data-pane="${pane}"]`);
  const content = page.locator(`#pane-${pane}`);
  // setViewportSize can finish before the media-query change handler. Wait
  // for the actual presentation before checking visibility or clicking a Dock
  // button; otherwise a stale desktop pane can be collapsed by the handler.
  const mobile = await page.evaluate(() => matchMedia("(max-width:760px) and (orientation:portrait), (max-width:599px)").matches);
  await expect(button).toHaveAttribute(mobile ? "aria-expanded" : "aria-pressed", /^(true|false)$/);
  if (!(await content.isVisible())) await button.click();
  await expect(content).toBeVisible();
  if (advanced) {
    const details = content.locator("details.advanced");
    if (await details.isVisible() && !(await details.evaluate((el: HTMLDetailsElement) => el.open))) await details.locator("summary").click();
  }
}

/** Every theme the editor ships, in grid order. Spelled out here rather than
 *  read from the source so a theme that goes missing (or appears unannounced)
 *  fails the inventory checks. */
export const SHIPPED_THEMES = ["midnight-gold", "neon-future", "moonlit-city", "winter-letter", "harbor-lights", "minimal-noir", "painted-night", "starry-night"] as const;

/** The Scene pane's theme grid lists exactly the shipped themes, in order. */
export async function expectThemeInventory(page: Page): Promise<void> {
  const cards = page.locator("#themeGrid .theme-card");
  await expect(cards).toHaveCount(SHIPPED_THEMES.length);
  expect(await cards.evaluateAll(els => els.map(el => (el as HTMLElement).dataset.theme))).toEqual([...SHIPPED_THEMES]);
}

/** Switch the interface language from the header's settings menu. */
export async function switchLanguage(page: Page): Promise<void> {
  await page.locator("#editorOptions > summary").click();
  await page.locator("#langToggle").click();
}

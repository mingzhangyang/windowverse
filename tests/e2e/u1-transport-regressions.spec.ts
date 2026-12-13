import { test, expect } from "@playwright/test";
import { decodeLink, editorReady, openEditorPane } from "./helpers";

for (const [device, viewport] of [
  ["desktop", { width: 1280, height: 800 }],
  ["mobile", { width: 390, height: 844 }],
] as const) {
  test(`U1 ${device}: Pause remains usable during a slow rebuild`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await page.goto("/?classic");
    await editorReady(page);
    await expect(page).toHaveURL(/#c=/);
    const play = page.locator("#btnPlayPause");
    const overlay = page.locator("#loadingOverlay");
    await expect(play).toHaveAttribute("data-playing", "true");

    // Hold the real engine load after Player has entered its loading state.
    await page.evaluate(async () => {
      const modulePath = "/src/engine/engine.ts";
      const { CityLightEngineImpl } = await import(modulePath);
      const load = CityLightEngineImpl.prototype.load;
      const gate = new Promise<void>((resolve) => window.addEventListener("release-u1-load", () => resolve(), { once: true }));
      CityLightEngineImpl.prototype.load = async function (this: unknown, ...args: unknown[]) {
        await gate;
        return load.apply(this, args);
      };
    });
    await openEditorPane(page, "scene", true);
    const seed = page.locator("#seed");
    const nextSeed = Number(await seed.inputValue()) === 42 ? 43 : 42;
    await seed.fill(String(nextSeed));
    await seed.press("Tab");
    if (device === "mobile") await page.locator('[data-pane="scene"]').click();
    await expect(overlay).not.toHaveClass(/\bhidden\b/);
    await expect(overlay).toBeVisible();
    // A real, non-forced click must work before the gate is released.
    await play.click();
    await expect(play).toHaveAttribute("data-playing", "false");
    await expect(overlay).not.toHaveClass(/\bhidden\b/);
    await page.evaluate(() => window.dispatchEvent(new Event("release-u1-load")));
    await expect(overlay).toHaveClass(/\bhidden\b/);
    await expect.poll(async () => (await decodeLink(page.url())).seed).toBe(nextSeed);
    await expect(play).toHaveAttribute("data-playing", "false");
  });

  test(`U1 ${device}: invalid text stays visible outside Write and blocks Replay/Play`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await page.goto("/?classic");
    await editorReady(page);
    const play = page.locator("#btnPlayPause");
    await expect(play).toHaveAttribute("data-playing", "true");
    await play.click();
    await expect(play).toHaveAttribute("data-playing", "false");
    const stage = page.locator("#stage");
    const before = (await stage.getAttribute("aria-label"))!;
    await openEditorPane(page, "write");
    const text = page.locator("#text");
    const error = page.locator("#textError");
    await text.fill("");
    if (device === "mobile") {
      await page.locator('[data-pane="write"]').click();
      await expect(page.locator("#panelScroll")).toBeHidden();
    } else {
      await openEditorPane(page, "scene");
    }
    await expect(page.locator("#pane-write")).toBeHidden();
    await page.locator("#btnReplay").click();
    await expect(error).toHaveText("\u8bf7\u8f93\u5165\u8981\u663e\u793a\u7684\u6587\u5b57");
    await expect(error).toBeVisible();
    await expect(text).toHaveAttribute("aria-invalid", "true");
    // U7: the English-words hint line also describes the field.
    await expect(text).toHaveAttribute("aria-describedby", /(^| )textError( |$)/);
    await expect(stage).toHaveAttribute("aria-label", before);
    await expect(play).toHaveAttribute("data-playing", "false");
    await play.click();
    await expect(error).toBeVisible();
    await expect(play).toHaveAttribute("data-playing", "false");
    await expect(stage).toHaveAttribute("aria-label", before);

    await openEditorPane(page, "write");
    await text.fill("A quiet city");
    await expect(error).toBeEmpty();
    await expect(text).not.toHaveAttribute("aria-invalid", "true");
    if (device === "mobile") await page.locator('[data-pane="write"]').click();
    await page.locator("#btnReplay").click();
    await expect(stage).toHaveAttribute("aria-label", /A quiet city/);
    await expect(play).toHaveAttribute("data-playing", "true");
  });
}

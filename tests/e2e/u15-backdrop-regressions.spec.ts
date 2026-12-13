import { test, expect } from "@playwright/test";
import { editorReady, openEditorPane } from "./helpers";

for (const failure of ["strip", "destination"] as const) {
  test("optional backdrop " + failure + " context failure retains a working editor and glow", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.addInitScript(failure => {
      const native = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, ...args: unknown[]) {
        // The first StageBleed strip is a detached 24x1 canvas. Never fail
        // the real stage, renderer caches, or the existing 32px glow.
        const target = failure === "destination" ? this.id === "editorEnvironment" :
          !this.isConnected && this.width === 24 && this.height === 1 && !!document.getElementById("editorEnvironment");
        if (type === "2d" && target) {
          document.documentElement.dataset.u15ContextFailure = failure;
          return null;
        }
        return Reflect.apply(native, this, [type, ...args]);
      } as typeof native;
    }, failure);
    await page.goto("/?classic");
    await editorReady(page);
    await expect(page.locator("html")).toHaveAttribute("data-u15-context-failure", failure);
    await expect(page.locator("#stageWrap")).not.toHaveClass(/\beditor-environment\b/);
    await expect(page.locator("#editorEnvironment")).toBeHidden();
    await expect(page.locator("#stageAmbient")).toBeVisible();
    await expect.poll(() => page.locator("#stageAmbient").evaluate((canvas: HTMLCanvasElement) =>
      canvas.getContext("2d")!.getImageData(0, 0, 1, 1).data[3])).toBeGreaterThan(0);
    await openEditorPane(page, "write");
    await page.locator("#text").fill("The editor still works");
    await expect(page.locator("#stage")).toHaveAttribute("aria-label", /The editor still works/);
  });
}

test("Dock and viewport resize never expose a cleared backdrop", async ({ page }) => {
  await page.setViewportSize({ width: 430, height: 932 });
  await page.goto("/?classic");
  await editorReady(page);
  await expect(page.locator("#editorEnvironment")).toBeVisible();
  await page.evaluate(() => {
    const environment = document.getElementById("editorEnvironment") as HTMLCanvasElement;
    const glow = document.getElementById("stageAmbient") as HTMLCanvasElement;
    const stage = document.getElementById("stage") as HTMLCanvasElement;
    const wrap = document.getElementById("stageWrap")!;
    const history: number[] = [];
    // Mutation observers run before the next browser paint or timer task.
    // Merely waiting for a visible element would miss the cleared frame.
    const observer = new MutationObserver(() => {
      const active = wrap.classList.contains("editor-environment");
      const canvas = active ? environment : glow;
      const y = active && stage.offsetTop === 0 ? canvas.height - 1 : 0;
      history.push(canvas.offsetParent === null ? 0 : canvas.getContext("2d")!.getImageData(0, y, 1, 1).data[3]!);
      wrap.dataset.u15ResizeSamples = JSON.stringify(history);
    });
    observer.observe(environment, { attributes: true, attributeFilter: ["width", "height"] });
  });
  const samples = async (): Promise<number[]> => JSON.parse(await page.locator("#stageWrap").getAttribute("data-u15-resize-samples") ?? "[]");
  await openEditorPane(page, "write");
  await expect.poll(async () => (await samples()).length).toBeGreaterThan(0);
  let count = (await samples()).length;
  await page.locator('[data-pane="write"]').click();
  await expect.poll(async () => (await samples()).length).toBeGreaterThan(count);
  count = (await samples()).length;
  await page.setViewportSize({ width: 390, height: 844 });
  await expect.poll(async () => (await samples()).length).toBeGreaterThan(count);
  expect((await samples()).every(alpha => alpha > 0)).toBe(true);
  await expect(page.locator("#editorEnvironment")).toBeVisible();
});

test("a fine primary pointer plus a coarse secondary pointer retains Exit after idle", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  // Chromium's desktop media queries remain real; simulate just the extra
  // touchscreen capability (Playwright cannot model physical hybrid input).
  await page.addInitScript(() => {
    const native = window.matchMedia.bind(window);
    window.matchMedia = query => {
      const result = native(query);
      if (query === "(any-pointer: coarse)") Object.defineProperty(result, "matches", { value: true });
      return result;
    };
  });
  await page.goto("/?classic");
  await editorReady(page);
  expect(await page.evaluate(() => matchMedia("(hover: hover) and (pointer: fine)").matches)).toBe(true);
  await page.locator("#btnImmersive").click();
  const exit = page.locator("#btnExitImmersive");
  await exit.evaluate((button: HTMLElement) => button.blur());
  await expect(page.locator("body")).toHaveClass(/\bidle\b/);
  await expect(exit).toHaveCSS("opacity", "1");
  await expect(exit).toHaveCSS("pointer-events", "auto");
  await exit.click();
  await expect(page.locator("body")).not.toHaveClass(/\bimmersive\b/);
});

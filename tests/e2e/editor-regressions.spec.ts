import { openEditorPane } from "./helpers";
import { test, expect, type Page } from "@playwright/test";
import { createDefaultShowConfig } from "../../src/engine/config/showConfig";
import { encodeShowConfig, decodeShowConfig } from "../../src/sharing/codec/codec";
import { DRAFT_KEY, starterShowConfig } from "../../src/app/editorState";

async function sharedConfig(page: Page) {
  const hash = new URL(page.url()).hash;
  const match = /^#c=(.+)$/.exec(hash);
  return match ? decodeShowConfig(decodeURIComponent(match[1]!)) : null;
}

async function ready(page: Page) {
  await expect(page.locator("#loadingOverlay")).toHaveClass(/\bhidden\b/);
  await expect.poll(async () => !!(await sharedConfig(page))).toBe(true);
}

test("touch-only immersive mode always has a visible exit", async ({ browser, baseURL }) => {
  const context = await browser.newContext({ baseURL, viewport: { width: 360, height: 640 }, hasTouch: true, isMobile: true });
  try {
    const page = await context.newPage();
    await page.goto("/?classic");
    await ready(page);
    await page.locator("#btnImmersive").tap();
    await expect(page.locator("#panel")).toBeHidden();
    const exit = page.locator("#btnExitImmersive");
    await expect(exit).toBeVisible();
    await exit.tap();
    await expect(page.locator("#btnPlayPause")).toBeVisible();
    await expect(page.locator("#btnImmersive")).toHaveAttribute("aria-pressed", "false");
    await expect(exit).toBeHidden();
  } finally {
    await context.close();
  }
});

test("weather intensity accepts zero and survives unrelated edits", async ({ page }) => {
  await page.goto("/?classic");
  await ready(page);
  const slider = page.locator("#weatherIntensity");
  await slider.evaluate((el: HTMLInputElement) => {
    el.value = "0.5";
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await expect.poll(async () => (await sharedConfig(page))?.weather.intensity).toBe(0.5);
  await slider.evaluate((el: HTMLInputElement) => {
    el.value = "0";
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await expect(page.locator("#weatherIntensityVal")).toHaveText("0%");
  await expect.poll(async () => (await sharedConfig(page))?.weather.intensity).toBe(0);
  await openEditorPane(page, "scene", true);
  await page.locator("#seed").fill("42");
  await page.locator("#seed").dispatchEvent("change");
  await expect.poll(async () => (await sharedConfig(page))?.seed).toBe(42);
  expect((await sharedConfig(page))?.weather.intensity).toBe(0);
});

test("quality survives autosynced URL reload without overriding shared content", async ({ page }) => {
  await page.goto("/?classic");
  await ready(page);
  await openEditorPane(page, "scene", true);
  await page.locator("#quality").selectOption("low");
  await expect.poll(() => page.evaluate((key) => JSON.parse(localStorage.getItem(key) ?? "{}").state?.quality, DRAFT_KEY)).toBe("low");
  await page.reload();
  await ready(page);
  await expect(page.locator("#quality")).toHaveValue("low");
  const cfg = { ...createDefaultShowConfig(), title: "另一封信", scenes: [{ text: "另一封信" }], seed: 42 };
  // Use a different document URL to force initialization with the new share.
  await page.goto("/?shared=1#c=" + encodeURIComponent(await encodeShowConfig(cfg)));
  await expect(page.locator("#loadingOverlay")).toHaveClass(/\bhidden\b/);
  await ready(page);
  await expect(page.locator("#quality")).toHaveValue("low");
  await expect(page.locator("#text")).toHaveValue("另一封信");
  await expect(page.locator("#seed")).toHaveValue("42");
});

test("restore defaults discards hidden fields and scene overrides", async ({ page }) => {
  const base = createDefaultShowConfig();
  const cfg = {
    ...base, title: "custom title", sender: "A previous sender",
    typography: { ...base.typography, matrixSize: 24 },
    lighting: { ...base.lighting, brightness: 0.5 },
    scenes: base.scenes.map((s, i) => i === 0 ? { ...s, durationMs: 2000 } : s),
  };
  await page.goto("/#c=" + encodeURIComponent(await encodeShowConfig(cfg)));
  await ready(page);
  await page.locator("#editorOptions > summary").click();
  await page.locator("#btnReset").click();
  await expect.poll(() => sharedConfig(page)).toEqual(starterShowConfig("zh"));
});

test("restore defaults resets the live clock after a speed-only edit", async ({ page }) => {
  await page.goto("/?classic");
  await ready(page);
  expect(await sharedConfig(page)).toEqual(starterShowConfig("zh"));

  // Observe the real engine through the existing Player API. Do not stub
  // playback or replace its clock; also count unwanted scene rebuilds.
  await page.evaluate(async () => {
    const modulePath = "/src/app/player.ts";
    const { Player } = await import(modulePath);
    let engine: { playbackSpeed: number } | undefined;
    let rebuilds = 0;
    const setSpeed = Player.prototype.setSpeed;
    Player.prototype.setSpeed = function (this: { engine: { playbackSpeed: number } }, speed: number) {
      setSpeed.call(this, speed);
      engine = this.engine;
    };
    const load = Player.prototype.load;
    Player.prototype.load = function (this: unknown, config: unknown) {
      rebuilds++;
      return load.call(this, config);
    };
    Object.defineProperty(window, "__editorSpeedProbe", {
      configurable: true,
      get: () => ({ speed: engine?.playbackSpeed ?? null, rebuilds }),
    });
  });
  const probe = () => page.evaluate(() => (window as unknown as Window & {
    __editorSpeedProbe: { speed: number | null; rebuilds: number };
  }).__editorSpeedProbe);

  await openEditorPane(page, "motion");
  await page.locator("#speed").selectOption("2");
  await expect.poll(probe).toEqual({ speed: 2, rebuilds: 0 });
  await expect.poll(async () => (await sharedConfig(page))?.playback.speed).toBe(2);

  await page.locator("#editorOptions > summary").click();
  await page.locator("#btnReset").click();
  await expect(page.locator("#speed")).toHaveValue("1");
  await expect.poll(probe).toEqual({ speed: 1, rebuilds: 0 });
  await expect.poll(() => sharedConfig(page)).toEqual(starterShowConfig("zh"));
});

for (const mode of ["denied", "unavailable", "success"] as const) {
  test("share link clipboard: " + mode, async ({ page }) => {
    await page.addInitScript((kind) => {
      Object.defineProperty(navigator, "clipboard", {
        configurable: true,
        value: kind === "unavailable" ? undefined : {
          writeText: async () => {
            if (kind === "denied") throw new DOMException("Denied", "NotAllowedError");
          },
        },
      });
    }, mode);
    await page.goto("/?classic");
    await ready(page);
    await page.locator("#btnShare").click();
    await expect(page.locator("#shareCopy")).toBeEnabled();
    await page.locator("#shareCopy").click();
    const fallback = page.locator("#shareUrlFallback");
    if (mode === "success") {
      await expect(page.locator("#shareStatus")).toHaveText("已复制");
      await expect(fallback).toBeHidden();
    } else {
      await expect(page.locator("#shareStatus")).toContainText("无法自动复制");
      await expect(fallback).toBeVisible();
      const url = new URL(await fallback.inputValue());
      const encoded = /[#&][cpl]=([^&]+)/.exec(url.hash)?.[1];
      expect(encoded).toBeTruthy();
      // Share links additionally carry glyph snapshots (M5); the show itself must match.
      const { glyphSnapshots: _snapshots, ...shown } = await decodeShowConfig(decodeURIComponent(encoded!));
      expect(shown).toEqual(await sharedConfig(page));
      await expect(fallback).toBeFocused();
      expect(await fallback.evaluate((el: HTMLInputElement) => el.readOnly)).toBe(true);
    }
  });
}

test("subsequent fast rebuilds skip the mask; slow rebuilds show it and clear it", async ({ page }) => {
  await page.goto("/?classic");
  await ready(page);
  const overlay = page.locator("#loadingOverlay");
  // Control the subsequent load promise, not the browser clock. The initial
  // load is real; only the timing of the two later rebuilds is stubbed.
  await page.evaluate(async () => {
    const modulePath = "/src/app/player.ts";
    const { Player } = await import(modulePath);
    const mask = document.getElementById("loadingOverlay")!;
    let calls = 0;
    let reveals = 0;
    new MutationObserver(() => {
      if (!mask.classList.contains("hidden")) mask.dataset.reveals = String(++reveals);
    }).observe(mask, { attributes: true, attributeFilter: ["class"] });
    mask.dataset.reveals = "0";
    Player.prototype.load = async () => {
      mask.dataset.rebuilds = String(++calls);
      mask.dataset.hiddenAtStart = String(mask.classList.contains("hidden"));
      if (calls === 2) {
        await new Promise<void>((resolve) => window.addEventListener("release-test-load", () => resolve(), { once: true }));
      }
    };
  });
  await openEditorPane(page, "scene", true);
  await page.locator("#seed").fill("42");
  await page.locator("#seed").dispatchEvent("change");
  await expect(overlay).toHaveAttribute("data-rebuilds", "1");
  await expect(overlay).toHaveAttribute("data-hidden-at-start", "true");
  await expect.poll(async () => (await sharedConfig(page))?.seed).toBe(42);
  await expect(overlay).toHaveAttribute("data-reveals", "0");
  await page.locator("#seed").fill("43");
  await page.locator("#seed").dispatchEvent("change");
  await expect(overlay).toHaveAttribute("data-rebuilds", "2");
  await expect(overlay).toHaveAttribute("data-hidden-at-start", "true");
  await expect(overlay).not.toHaveClass(/\bhidden\b/);
  await page.evaluate(() => window.dispatchEvent(new Event("release-test-load")));
  await expect(overlay).toHaveClass(/\bhidden\b/);
  await expect.poll(async () => (await sharedConfig(page))?.seed).toBe(43);
});

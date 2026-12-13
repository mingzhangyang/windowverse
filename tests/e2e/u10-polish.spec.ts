import { test, expect, type Page } from "@playwright/test";
import { editorReady, openEditorPane, openFresh } from "./helpers";
import { createDefaultShowConfig, type ShowConfig } from "../../src/engine/config/showConfig";
import { encodeShowConfig } from "../../src/sharing/codec/codec";
import { CHROME_ACCENTS } from "../../src/app/chromeTheme";
import { letterFontFiles } from "../../src/app/letterFont";
import { classicShowConfig } from "../unit/classicShow";

// U10: the letter serif subset, one stage frame, a theme-adaptive accent
// and optional sound (off by default, started only by the user).

const rgb = (hex: string) => `rgb(${[1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(", ")})`;

async function openLetter(page: Page, cfg: ShowConfig): Promise<void> {
  await openFresh(page, "/#p=" + encodeURIComponent(await encodeShowConfig(cfg)));
  await expect(page.locator("#loadingOverlay")).toHaveClass(/\bhidden\b/);
}

/** Count AudioContexts and oscillators the page creates. */
async function spyAudio(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const w = window as unknown as { __audio: { contexts: number; oscillators: number } };
    w.__audio = { contexts: 0, oscillators: 0 };
    const Native = window.AudioContext;
    window.AudioContext = class extends Native {
      constructor(opts?: AudioContextOptions) { super(opts); w.__audio.contexts++; }
      createOscillator(): OscillatorNode { w.__audio.oscillators++; return super.createOscillator(); }
    };
  });
}
const audio = (page: Page) => page.evaluate(() => (window as unknown as { __audio: { contexts: number; oscillators: number } }).__audio);

test("the letter title is set in the shipped serif, downloading only the slices it uses", async ({ page }) => {
  const slices: string[] = [];
  page.on("response", (r) => { if (r.url().includes("/fonts/noto-serif-sc-500-")) slices.push(r.url().split("/").pop()!); });
  const cfg = { ...createDefaultShowConfig(), playback: { ...createDefaultShowConfig().playback, lowMotion: true } };
  await openLetter(page, cfg);
  // Reduced motion reveals the title at once.
  await expect(page.locator("#playTitle")).not.toHaveClass(/concealed/);
  await expect.poll(() => page.evaluate(() => document.fonts.check('500 16px "SkyLetter Serif"', "我想你了"))).toBe(true);
  const family = await page.locator("#playTitle").evaluate((el) => getComputedStyle(el).fontFamily);
  expect(family.startsWith('"SkyLetter Serif"')).toBe(true);
  expect(slices.length).toBeGreaterThan(0);
  expect(new Set(slices)).toEqual(new Set(letterFontFiles(cfg.title)));
});

test("the chrome accent follows the theme, in the editor and for the recipient", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/?classic");
  await editorReady(page);
  const share = page.locator("#headerActions #btnShare");
  await expect(share).toHaveCSS("background-color", rgb(CHROME_ACCENTS["midnight-gold"].accent));
  await openEditorPane(page, "scene");
  await page.locator('[data-theme="neon-future"]').click();
  await expect(share).toHaveCSS("background-color", rgb(CHROME_ACCENTS["neon-future"].accent));
  await expect(share).toHaveCSS("color", rgb(CHROME_ACCENTS["neon-future"].onAccent));
  await expect(page.locator('[data-pane="scene"]')).toHaveCSS("color", rgb(CHROME_ACCENTS["neon-future"].accent));

  const winter = { ...createDefaultShowConfig(), theme: "winter-letter" as const };
  winter.playback = { ...winter.playback, lowMotion: true };
  await openLetter(page, winter);
  await expect(page.locator("#playCta")).toHaveClass(/revealed/);
  await expect(page.locator("#playCta")).toHaveCSS("background-color", rgb(CHROME_ACCENTS["winter-letter"].accent));
  await expect(page.locator("#playBrand")).toHaveCSS("color", rgb(CHROME_ACCENTS["winter-letter"].accent));
});

test("desktop: editor and recipient share one stage frame, and it is never clipped", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/?classic");
  await editorReady(page);
  const frame = (id = "stage") => page.locator(`#${id}`).evaluate((el) => {
    const cs = getComputedStyle(el);
    return { radius: cs.borderTopLeftRadius, shadow: cs.boxShadow };
  });
  const editor = await frame();
  expect(editor.radius).toBe("10px");
  expect(editor.shadow).not.toBe("none");

  await openLetter(page, createDefaultShowConfig());
  expect(await page.evaluate(() => document.body.classList.contains("play-bleed"))).toBe(false);
  expect(await frame()).toEqual(editor);
  const room = await page.evaluate(() => {
    const s = document.getElementById("stage")!.getBoundingClientRect();
    const slot = document.getElementById("playStageSlot")!.getBoundingClientRect();
    return { left: s.left - slot.left, right: slot.right - s.right, top: s.top - slot.top, bottom: slot.bottom - s.bottom };
  });
  // The ring and shadow have room inside the slot (which clips overflow).
  for (const side of Object.values(room)) expect(side).toBeGreaterThanOrEqual(5);
  expect(room.bottom).toBeGreaterThanOrEqual(20);
});

test("sound is off until asked for; the button starts it and notes follow the lit units", async ({ page }) => {
  await spyAudio(page);
  // Notes ring per lit unit: a per-character letter has a new unit every 3 s
  // (a scroll scene is one long unit).
  await openFresh(page, "/#c=" + encodeURIComponent(await encodeShowConfig(classicShowConfig())));
  await editorReady(page);
  const btn = page.locator("#btnSound");
  await expect(btn).toBeVisible();
  await expect(btn).toHaveAttribute("aria-pressed", "false");
  await page.waitForTimeout(1500);
  expect((await audio(page)).contexts).toBe(0);

  await btn.click();
  await expect(btn).toHaveAttribute("aria-pressed", "true");
  expect((await audio(page)).contexts).toBe(1);
  expect(await page.evaluate(() => navigator.userActivation.hasBeenActive)).toBe(true);
  const bed = (await audio(page)).oscillators;
  // A new unit lights within one unit's length (3 s by default): a note rings.
  await expect.poll(async () => (await audio(page)).oscillators, { timeout: 6000 }).toBeGreaterThan(bed);

  // Keyboard: M toggles it too.
  await page.keyboard.press("m");
  await expect(btn).toHaveAttribute("aria-pressed", "false");
  await page.keyboard.press("m");
  await expect(btn).toHaveAttribute("aria-pressed", "true");
  await btn.click();
  await expect(btn).toHaveAttribute("aria-pressed", "false");
});

test("long editor clock never crowds out the transport controls", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  // Five per-character units of 119 s: a ~10-minute clock.
  const base = classicShowConfig();
  const cfg: ShowConfig = {
    ...base,
    playback: { ...base.playback, loop: false, enterMs: 39000, holdMs: 39000, exitMs: 41000 },
  };
  await openFresh(page, "/#c=" + encodeURIComponent(await encodeShowConfig(cfg)));
  await editorReady(page);
  const clock = page.locator("#clock");
  await expect(clock).toHaveText(/\/ 59\d\.\ds$/);
  const play = page.locator("#btnPlayPause");
  await expect(play).toHaveAttribute("data-playing", "true");
  await play.click();
  await expect(play).toHaveAttribute("data-playing", "false");
  await page.locator("#seek").evaluate((el: HTMLInputElement) => {
    el.value = "990";
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await expect(clock).toHaveText(/5\d{2}\.\ds \/ 5\d{2}\.\ds/);

  for (const viewport of [{ width: 375, height: 812 }, { width: 640, height: 360 }]) {
    await page.setViewportSize(viewport);
    await expect(clock).toBeHidden();
    const frame = (await page.locator("#transport").boundingBox())!;
    for (const id of ["btnPlayPause", "btnReplay", "seek", "btnSound", "btnImmersive", "btnFullscreen"]) {
      const box = (await page.locator("#" + id).boundingBox())!;
      expect(box.width, id).toBeGreaterThanOrEqual(44);
      expect(box.height, id).toBeGreaterThanOrEqual(44);
      expect(box.x, id).toBeGreaterThanOrEqual(frame.x - 1);
      expect(box.x + box.width, id).toBeLessThanOrEqual(frame.x + frame.width + 1);
    }
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(clock).toBeVisible();
  await expect(clock).toHaveText(/5\d{2}\.\ds \/ 5\d{2}\.\ds/);
});

test.describe("recipient on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, locale: "en-US" });

  test("sound and fullscreen are icon buttons, every target ≥44 px, the reply on one line", async ({ page }) => {
    await spyAudio(page);
    const cfg = createDefaultShowConfig();
    await openLetter(page, { ...cfg, playback: { ...cfg.playback, speed: 0.25 } });
    const sound = page.locator("#playSound");
    await expect(sound).toHaveAttribute("aria-pressed", "false");
    await expect(sound).toHaveAttribute("aria-label", "Sound");
    await expect(page.locator("#playFs")).toHaveAttribute("aria-label", "Fullscreen");
    const skip = page.locator("#playSkip");
    await expect(skip).toBeVisible();
    await expect(page.locator("#playCta")).toBeHidden();
    const skipBox = (await skip.boundingBox())!;
    expect(skipBox.width).toBeGreaterThanOrEqual(44);
    expect(skipBox.height).toBeGreaterThanOrEqual(44);
    await page.locator("#playToggle").click();
    await expect(page.locator("#playToggle")).toHaveAttribute("data-playing", "false");
    await expect(skip).toBeHidden();
    await expect(page.locator("#playCta")).toBeVisible();
    for (const id of ["playToggle", "playReplay", "playSound", "playFs", "playCta"]) {
      const box = (await page.locator(`#${id}`).boundingBox())!;
      expect(box.width, id).toBeGreaterThanOrEqual(44);
      expect(box.height, id).toBeGreaterThanOrEqual(44);
    }
    const cta = page.locator("#playCta");
    const lines = await cta.evaluate((el) => {
      const range = document.createRange();
      range.selectNodeContents(el);
      return new Set([...range.getClientRects()].map((r) => Math.round(r.top))).size;
    });
    expect(lines).toBe(1);
    expect((await audio(page)).contexts).toBe(0);
    await sound.tap();
    await expect(sound).toHaveAttribute("aria-pressed", "true");
    expect((await audio(page)).contexts).toBe(1);
  });

  for (const source of ["system", "config"] as const) test(`manual opening (${source}) keeps reply reachable and Skip intro keyboard-accessible`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: source === "system" ? "reduce" : "no-preference" });
    const cfg = createDefaultShowConfig();
    await openLetter(page, { ...cfg, playback: { ...cfg.playback, lowMotion: source === "config", speed: 0.25 } });
    const toggle = page.locator("#playToggle");
    const cta = page.locator("#playCta");
    const skip = page.locator("#playSkip");
    await expect(toggle).toHaveAttribute("data-playing", "false");
    await expect(cta).toBeVisible();
    await expect(skip).toBeHidden();
    await cta.focus();
    await expect(cta).toBeFocused();
    await toggle.focus();
    await page.keyboard.press("Enter");
    await expect(skip).toBeVisible();
    await expect(cta).toBeHidden();
    await skip.focus();
    await page.keyboard.press("Enter");
    await expect(skip).toBeHidden();
    await expect(cta).toBeVisible();
    await expect(toggle).toBeFocused();
  });
});

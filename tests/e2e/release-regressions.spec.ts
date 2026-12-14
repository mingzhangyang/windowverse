import { readFileSync } from "node:fs";
import { test, expect, type Page } from "@playwright/test";
import { createDefaultShowConfig, type ShowConfig } from "../../src/engine/config/showConfig";
import { effectiveTimelineMs } from "../../src/engine/animation/schedule";
import { presentationDuration } from "../../src/engine/animation/presentation";
import { encodeShowConfig } from "../../src/sharing/codec/codec";
import { decodeLink, editorReady, openEditorPane } from "./helpers";

async function linkHash(title: string, extra: Partial<ShowConfig> = {}, play = false): Promise<string> {
  const cfg = { ...createDefaultShowConfig(), title, scenes: [{ text: title }], ...extra };
  return (play ? "#p=" : "#c=") + encodeURIComponent(await encodeShowConfig(cfg));
}

/** A gzip JSON (gz.) editor link, the encoder's fallback: decoding it goes through DecompressionStream. */
async function gzipLinkHash(title: string): Promise<string> {
  const cfg = { ...createDefaultShowConfig(), title, scenes: [{ text: title }] };
  const raw = new TextEncoder().encode(JSON.stringify(cfg));
  const gz = new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new CompressionStream("gzip"))).arrayBuffer());
  const b64 = btoa(Array.from(gz, (b) => String.fromCharCode(b)).join("")).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  return "#c=gz." + b64;
}

const MIN_TARGET = 44; // §13: every touch target is at least 44×44 CSS px

/**
 * Every visible, enabled interactive control under `root` whose hit area is
 * smaller than 44×44. A control wrapped in a <label> is measured by that
 * label, since tapping anywhere on it operates the control.
 */
async function undersizedTargets(page: Page, root: string): Promise<string[]> {
  return page.locator(root).evaluate((rootEl, min) => {
    const sel = "button, select, textarea, input:not([type=hidden]), summary, [role=button], a[href]";
    const out: string[] = [];
    for (const el of rootEl.querySelectorAll<HTMLElement>(sel)) {
      if ((el as HTMLButtonElement).disabled) continue;
      if (el.getClientRects().length === 0) continue; // display:none / hidden
      const style = getComputedStyle(el);
      if (style.visibility === "hidden" || el.closest("[inert]")) continue;
      const target = el.closest("label") ?? el;
      const r = target.getBoundingClientRect();
      if (r.width < min - 0.5 || r.height < min - 0.5) {
        const name = el.id ? `#${el.id}` : `${el.tagName.toLowerCase()}.${el.className}`;
        out.push(`${name} ${Math.round(r.width)}×${Math.round(r.height)}`);
      }
    }
    return out;
  }, MIN_TARGET);
}

test("phone viewport: every visible editor and share control is a 44px touch target", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/?classic");
  await editorReady(page);
  expect(await undersizedTargets(page, "#app")).toEqual([]);
  await expect(page.locator("#panelScroll")).toBeHidden();
  for (const id of ["#btnPlayPause", "#seek", "#unitLine"]) {
    const box = (await page.locator(id).boundingBox())!;
    expect(box.y + box.height, id).toBeLessThanOrEqual(844);
  }
  for (const pane of ["write", "scene", "motion"] as const) {
    await openEditorPane(page, pane, true);
    expect(await undersizedTargets(page, "#app"), pane).toEqual([]);
  }
  await page.locator('[data-pane="motion"]').click();
  await expect(page.locator("#panelScroll")).toBeHidden();

  await page.locator("#btnShare").click();
  await expect(page.locator("#shareStatus")).toHaveText("");
  expect(await undersizedTargets(page, "#shareSheet")).toEqual([]);
});

// 0ms: the edit's apply is still debounced; 450ms: its load is in flight;
// 800ms: its draft/URL persist is pending or encoding.
for (const delay of [0, 450, 800]) test(`pasting a new editor link into an open tab loads it and keeps it in the URL (edit ${delay}ms before)`, async ({ page }) => {
  await page.goto("/" + (await linkHash("第一封信")));
  await editorReady(page);
  await expect(page.locator("#text")).toHaveValue("第一封信");
  await page.locator("#text").fill("还没同步的修改");
  if (delay) await page.waitForTimeout(delay);
  const next = await linkHash("第二封信", { seed: 7, theme: "winter-letter" });
  await page.goto("/" + next); // same document: hash-only navigation
  await expect(page.locator("#text")).toHaveValue("第二封信");
  await expect(page.locator("#seed")).toHaveValue("7");
  await expect(page.locator('#themeGrid .theme-card[data-theme="winter-letter"]')).toHaveClass(/\bactive\b/);
  await editorReady(page);
  // Outlast every debounce (apply 400ms + persist 350ms + encode): the
  // stale edit must not rewrite the hash back.
  await page.waitForTimeout(1500);
  expect((await decodeLink(page.url())).scenes.map((s) => s.text).join("")).toBe("第二封信");
  await expect(page.locator("#text")).toHaveValue("第二封信");
  // Back returns to the previous entry: the first link, or the edit made on
  // it if that edit had already been mirrored into the URL.
  await page.goBack();
  await expect(page.locator("#text")).toHaveValue(/^(第一封信|还没同步的修改)$/);
});

test("a corrupt link pasted into an open editor warns and keeps the current show", async ({ page }) => {
  await page.goto("/" + (await linkHash("留下来的信")));
  await editorReady(page);
  await page.goto("/#c=definitely-not-a-config");
  await expect(page.locator("#stageError")).toBeVisible();
  await expect(page.locator("#text")).toHaveValue("留下来的信");
});

test("hash navigation switches between editor and play view", async ({ page }) => {
  await page.goto("/" + (await linkHash("编辑器里的信")));
  await editorReady(page);
  await page.goto("/" + (await linkHash("播放页的信", {}, true)));
  await expect(page.locator("#playChrome")).toBeVisible();
  await expect(page.locator("#playTitle")).toHaveText("播放页的信");
  await expect(page.locator("#panel")).toBeHidden();
  // Another play link in the same tab replaces the show.
  await page.goto("/" + (await linkHash("另一封播放的信", {}, true)));
  await expect(page.locator("#playTitle")).toHaveText("另一封播放的信");
  // Editing a copy reopens the same show.
  await page.locator("#playEdit").click();
  await expect(page.locator("#panel")).toBeVisible();
  await expect(page.locator("#text")).toHaveValue("另一封播放的信");
});

test("editor controls are labelled, landmarked and keyboard operable", async ({ page }) => {
  await page.goto("/?classic");
  await editorReady(page);
  await expect(page.getByRole("main")).toHaveCount(1);
  await expect(page.getByRole("img", { name: /我想你了/ })).toBeVisible();
  // The faded-out loading mask is gone for assistive tech too.
  await expect(page.locator("#loadingOverlay")).toBeHidden();
  await openEditorPane(page, "motion", true);
  for (const name of ["入场时长", "停留时长", "退场时长"]) {
    await expect(page.getByRole("slider", { name: new RegExp(`^${name}`) })).toHaveCount(1);
  }
  await openEditorPane(page, "scene", true);
  for (const name of ["建筑数量", "天气强度"]) {
    await expect(page.getByRole("slider", { name: new RegExp(`^${name}`) })).toHaveCount(1);
  }
  await expect(page.getByLabel("文字颜色")).toHaveCount(1);
  await expect(page.getByRole("group", { name: "画幅" })).toHaveCount(1);
  // Toggle-style choices expose which one is selected.
  const winter = page.locator('#themeGrid .theme-card[data-theme="winter-letter"]');
  await expect(winter).toHaveAttribute("aria-pressed", "false");
  await winter.click();
  await expect(winter).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator('#themeGrid .theme-card[aria-pressed="true"]')).toHaveCount(1);
  await expect(page.locator('#aspectSeg button[aria-pressed="true"]')).toHaveCount(1);
  await page.locator("#btnShare").click();
  await expect(page.locator("#shareVariantLetter")).toHaveAttribute("aria-pressed", "true");
  await page.locator("#shareVariantEdit").click();
  await expect(page.locator("#shareVariantEdit")).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("#shareVariantLetter")).toHaveAttribute("aria-pressed", "false");
});

test("mobile sheet handle and the corrupt-link warning work from the keyboard", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/#c=not-a-real-config");
  await editorReady(page);
  const handle = page.locator('[data-pane="write"]');
  await expect(handle).toHaveAttribute("aria-expanded", "false");
  await handle.focus();
  await page.keyboard.press("Enter");
  await expect(handle).toHaveAttribute("aria-expanded", "true");
  await expect(page.locator("#panel")).toHaveClass(/\bsheet-open\b/);
  const warning = page.getByRole("alert");
  await expect(warning).toContainText("分享链接已损坏");
  await warning.focus();
  await page.keyboard.press("Escape");
  await expect(warning).toBeHidden();
});

test("play view has a page heading and a named stage", async ({ page }) => {
  await page.goto("/" + (await linkHash("给你的信", {}, true)));
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("天际来信 · SkyLetter");
  // The brand mark renders beside the name but stays out of its accessible text.
  const mark = (await page.locator("#playBrand .mark").boundingBox())!;
  expect(mark.width).toBeGreaterThan(10);
  await expect(page.locator("#playBrand .mark")).toHaveAttribute("aria-hidden", "true");
  await expect(page.getByRole("main")).toHaveCount(1);
  await expect(page.getByRole("img", { name: "天际来信灯光秀" })).toBeVisible();
  await expect(page.locator("#playToggle")).toHaveAttribute("data-playing", "true");
});

test("no console errors or warnings across editor, share sheet and play view", async ({ page }) => {
  const messages: string[] = [];
  page.on("console", (m) => {
    if (m.type() === "error" || m.type() === "warning") messages.push(`${m.type()}: ${m.text()}`);
  });
  page.on("pageerror", (e) => messages.push(`pageerror: ${e.message}`));
  await page.goto("/?classic");
  await editorReady(page);
  await page.locator("#text").fill("天际来信 Hello 123");
  await expect(page.locator("#unitLine")).toContainText("天");
  await openEditorPane(page, "scene");
  await page.locator('#themeGrid .theme-card[data-theme="neon-future"]').click();
  await openEditorPane(page, "write");
  await page.locator("#pbMode").selectOption("scroll");
  await editorReady(page);
  await page.locator("#btnShare").click();
  await expect(page.locator("#shareStatus")).toHaveText("");
  const play = await page.locator("#shareLinkText").inputValue();
  await page.locator("#shareClose").click();
  await page.goto("about:blank");
  await page.goto(play);
  await page.locator("#openSilent").click();
  await expect(page.locator("#playChrome")).toBeVisible();
  await page.waitForTimeout(1000);
  expect(messages).toEqual([]);
});

for (const aspect of ["9:16", "4:5"]) test(`phone ${aspect} stage sits fully above the collapsed sheet`, async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/?classic");
  await editorReady(page);
  await openEditorPane(page, "scene");
  await page.locator(`#aspectSeg button[data-aspect="${aspect}"]`).click();
  await page.locator("#sheetHandle").click();
  await expect(page.locator("#panel")).not.toHaveClass(/sheet-open/);
  await page.waitForTimeout(400); // sheet transition
  await expect.poll(async () => {
    const stage = (await page.locator("#stage").boundingBox())!;
    const sheet = (await page.locator("#panel").boundingBox())!;
    return stage.y + stage.height <= sheet.y + 1 && stage.y >= 0;
  }).toBe(true);
  // Immersive mode hides the sheet, so a height-bound 9:16 stage grows back.
  if (aspect !== "9:16") return; // 4:5 at 390px wide is width-bound either way
  const before = (await page.locator("#stage").boundingBox())!.height;
  await page.locator("#btnImmersive").click();
  await expect.poll(async () => (await page.locator("#stage").boundingBox())!.height).toBeGreaterThan(before);
});

for (const loop of [false, true]) test(`recorded WebM carries one full presentation (loop=${loop})`, async ({ page }) => {
  test.setTimeout(60_000);
  const base = createDefaultShowConfig();
  const speed = loop ? 2 : 1;
  await page.goto("/" + (await linkHash("A", {
    playback: { ...base.playback, loop, enterMs: 300, holdMs: 300, exitMs: 300, speed },
  })));
  await editorReady(page);
  const supported = await page.evaluate(() => typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported("video/webm"));
  test.skip(!supported, "this browser build cannot record WebM");
  await page.locator("#btnShare").click();
  await expect(page.locator("#shareRecord")).toBeEnabled();
  const recordedConfig = await decodeLink(await page.locator("#shareLinkText").inputValue());
  expect(recordedConfig.playback.loop).toBe(loop);
  expect(recordedConfig.playback.speed).toBe(speed);
  // Recording is finite even when the authored show loops. Include its
  // opening and return, and convert show-time to real recording time.
  const expectedMs = presentationDuration(effectiveTimelineMs(recordedConfig), false, true) / speed;
  const [download] = await Promise.all([page.waitForEvent("download"), page.locator("#shareRecord").click()]);
  await expect(page.locator("#shareStatus")).toHaveText("录像已保存");
  const path = await download.path();
  const file = new Uint8Array(readFileSync(path));
  let ticks = -1;
  for (let i = 0; i + 11 <= Math.min(file.length, 4096); i++) {
    if (file[i] === 0x44 && file[i + 1] === 0x89 && file[i + 2] === 0x88) {
      ticks = new DataView(file.buffer, file.byteOffset + i + 3, 8).getFloat64(0);
      break;
    }
  }
  // Default TimecodeScale is 1ms. Allow 100ms clock-start skew and
  // the 200ms stop poll plus 400ms scheduling margin, not an extra pass.
  expect(ticks).toBeGreaterThanOrEqual(expectedMs - 100);
  expect(ticks).toBeLessThan(expectedMs + 600);
});

test("a draft saved under the pre-rename key is restored and migrated", async ({ page }) => {
  await page.goto("/?classic");
  await editorReady(page);
  await page.locator("#text").fill("改名前的草稿");
  await expect.poll(() => page.evaluate(() => localStorage.getItem("skyletter.draft.v1"))).toContain("改名前的草稿");
  await page.evaluate(() => {
    localStorage.setItem("windowverse.draft.v1", localStorage.getItem("skyletter.draft.v1")!);
    localStorage.removeItem("skyletter.draft.v1");
  });
  await page.goto("about:blank");
  await page.goto("/?classic");
  await editorReady(page);
  await expect(page.locator("#text")).toHaveValue("改名前的草稿");
  expect(await page.evaluate(() => localStorage.getItem("windowverse.draft.v1"))).toBeNull();
  expect(await page.evaluate(() => localStorage.getItem("skyletter.draft.v1"))).toContain("改名前的草稿");
});

// --- review follow-ups (PR #9) -----------------------------------------------

test("phone fullscreen drops the bottom-sheet padding and restores it on exit", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/?classic");
  await editorReady(page);
  await openEditorPane(page, "scene");
  await page.locator('#aspectSeg button[data-aspect="9:16"]').click();
  await page.locator("#sheetHandle").click();
  await page.waitForTimeout(400);
  const stageHeight = async () => (await page.locator("#stage").boundingBox())!.height;
  const before = await stageHeight();
  await page.locator("#btnFullscreen").click();
  await expect.poll(() => page.evaluate(() => document.fullscreenElement?.id)).toBe("stageWrap");
  expect(await page.locator("#stageWrap").evaluate((el) => getComputedStyle(el).paddingBottom)).toBe("0px");
  await expect.poll(stageHeight).toBeGreaterThan(before);
  await page.evaluate(() => document.exitFullscreen());
  await expect.poll(() => page.evaluate(() => !!document.fullscreenElement)).toBe(false);
  await expect.poll(stageHeight).toBe(before);
});

test("a URL sync that lands between the fragment change and hashchange cannot overwrite the pasted link", async ({ page }) => {
  await page.addInitScript(() => {
    const w = window as any;
    // Hold the app's hashchange until the test re-dispatches it.
    w.__holdHash = false;
    w.__heldHash = null;
    window.addEventListener("hashchange", (e) => {
      if (!w.__holdHash || e.isTrusted === false) return;
      e.stopImmediatePropagation();
      w.__heldHash = { oldURL: e.oldURL, newURL: e.newURL };
    }, true);
    // Gate the codec's gzip read so a URL encode can be left pending.
    w.__gate = null;
    w.__gatePending = 0;
    const real = Response.prototype.arrayBuffer;
    Response.prototype.arrayBuffer = async function (this: Response) {
      if (w.__gate) { w.__gatePending++; await w.__gate; }
      return real.call(this);
    };
  });
  await page.goto("/" + (await linkHash("第一封信")));
  await editorReady(page);
  await page.waitForTimeout(1000); // let the initial load's URL sync finish
  await page.evaluate(() => {
    const w = window as any;
    w.__gate = new Promise<void>((resolve) => { w.__releaseGate = resolve; });
  });
  await page.locator("#text").fill("旧的编辑");
  await expect.poll(() => page.evaluate(() => (window as any).__gatePending)).toBeGreaterThan(0);
  const next = await linkHash("粘贴的新信");
  await page.evaluate((hash) => { (window as any).__holdHash = true; location.hash = hash; }, next);
  await expect.poll(() => page.evaluate(() => !!(window as any).__heldHash)).toBe(true);
  // The pending encode lands now, before the app has seen the navigation.
  await page.evaluate(async () => {
    const w = window as any;
    w.__gate = null;
    w.__releaseGate();
    await new Promise((r) => setTimeout(r, 300));
  });
  expect(await page.evaluate(() => location.hash)).toBe(next);
  await page.evaluate(() => {
    const w = window as any;
    w.__holdHash = false;
    window.dispatchEvent(new HashChangeEvent("hashchange", w.__heldHash));
  });
  await expect(page.locator("#text")).toHaveValue("粘贴的新信");
  await page.waitForTimeout(1200);
  expect((await decodeLink(page.url())).scenes.map((s) => s.text).join("")).toBe("粘贴的新信");
});

test("recording duration is frozen at stop, not after slow finalization", async ({ page }) => {
  test.setTimeout(60_000);
  const base = createDefaultShowConfig();
  await page.goto("/" + (await linkHash("A", {
    playback: { ...base.playback, loop: false, enterMs: 300, holdMs: 300, exitMs: 300, speed: 1 },
  })));
  await editorReady(page);
  const supported = await page.evaluate(() => typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported("video/webm"));
  test.skip(!supported, "this browser build cannot record WebM");
  // Slow Blob I/O during finalization (large recording / slow device).
  await page.evaluate(() => {
    const real = Blob.prototype.arrayBuffer;
    Blob.prototype.arrayBuffer = async function (this: Blob) {
      await new Promise((r) => setTimeout(r, 2000));
      return real.call(this);
    };
  });
  await page.locator("#btnShare").click();
  await expect(page.locator("#shareRecord")).toBeEnabled();
  const [download] = await Promise.all([page.waitForEvent("download"), page.locator("#shareRecord").click()]);
  const showMs = await page.evaluate(() => {
    const t = document.getElementById("clock")!.textContent!; // "x.xs / y.ys"
    return Number(t.split("/")[1]!.trim().replace("s", "")) * 1000;
  });
  const file = new Uint8Array(readFileSync((await download.path())!));
  let ticks = -1;
  for (let i = 0; i + 11 <= Math.min(file.length, 4096); i++) {
    if (file[i] === 0x44 && file[i + 1] === 0x89 && file[i + 2] === 0x88) {
      ticks = new DataView(file.buffer, file.byteOffset + i + 3, 8).getFloat64(0);
      break;
    }
  }
  // Stop is polled every 200ms after the show ends; never the 2s of finalization.
  expect(ticks).toBeGreaterThanOrEqual(showMs - 100);
  expect(ticks).toBeLessThan(showMs + 600);
});

test("Space dismisses the corrupt-link warning without toggling playback", async ({ page }) => {
  await page.goto("/#c=not-a-real-config");
  await editorReady(page);
  const label = await page.locator("#btnPlayPause").textContent();
  const warning = page.getByRole("alert");
  await warning.focus();
  await page.keyboard.press("Space");
  await expect(warning).toBeHidden();
  await page.waitForTimeout(300);
  await expect(page.locator("#btnPlayPause")).toHaveText(label!);
});

test("navigating to a bare fragment retires a link that is still decoding", async ({ page }) => {
  await page.addInitScript(() => {
    const w = window as any;
    w.__decodeGate = null;
    w.__decodePending = 0;
    const Real = DecompressionStream;
    (window as any).DecompressionStream = function (format: CompressionFormat) {
      const real = new Real(format);
      const gate = w.__decodeGate;
      if (!gate) return real;
      w.__decodePending++;
      const hold = new TransformStream({
        async transform(chunk, ctl) { await gate; ctl.enqueue(chunk); },
        async flush() { await gate; },
      });
      return { writable: real.writable, readable: real.readable.pipeThrough(hold) };
    };
  });
  await page.goto("/" + (await linkHash("留在台上的信")));
  await editorReady(page);
  await page.waitForTimeout(1000); // initial URL sync settles
  await page.evaluate(() => {
    const w = window as any;
    w.__decodeGate = new Promise<void>((resolve) => { w.__releaseDecode = resolve; });
  });
  // Short links may decode without decompression; hold a gzip link instead.
  const pending = await gzipLinkHash("还在解码的信");
  await page.evaluate((hash) => { location.hash = hash; }, pending);
  await expect.poll(() => page.evaluate(() => (window as any).__decodePending)).toBeGreaterThan(0);
  await page.evaluate(() => { location.hash = "#about"; }); // e.g. Back to an unrelated fragment
  await page.waitForTimeout(200);
  await page.evaluate(() => { const w = window as any; w.__decodeGate = null; w.__releaseDecode(); });
  await page.waitForTimeout(1500);
  await expect(page.locator("#text")).toHaveValue("留在台上的信");
  expect(await page.evaluate(() => location.hash)).toBe("#about");
  await expect(page.locator("#unitLine")).not.toHaveText(""); // the show is still playing
});

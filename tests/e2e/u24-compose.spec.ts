import { test, expect } from "@playwright/test";
import { decodeSharedShow } from "../../src/sharing/letter";
import { parseShareRoute } from "../../src/sharing/share";
import { COMPOSITION_KEY } from "../../src/app/composition";
import { DRAFT_KEY, serializeDraft, starterEditorState } from "../../src/app/editorState";

test("first input to a sealed letter skips city and mood", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("#loadingOverlay")).toHaveClass(/hidden/);
  await expect(page.locator("#letterText")).toHaveValue("");
  const start = Date.now();
  await page.locator("#letterText").fill("想你 🌙");
  await page.locator("#lightCity").click();
  await page.locator("#sendLetter").click();
  await expect(page.locator("#shareCopy")).toBeEnabled();
  console.log("Input to share ready (ms)", Date.now()-start);
  const url = await page.locator("#shareLinkText").inputValue();
  const route = parseShareRoute(new URL(url).hash);
  expect(route.letter).toBe(true);
  expect((await decodeSharedShow(route.encoded!)).letter).toMatchObject({
    mood:"longing", paragraphs:[{text:"想你 🌙"}],
  });
});

test("storyboard survives a keyboard edit, rotation, refresh and recipient preview", async ({ page }) => {
  await page.setViewportSize({width:375,height:740});
  await page.goto("/");
  const message = page.locator("#letterText");
  await message.fill("第一段");
  await message.press("Control+Enter");
  await page.locator("#addParagraph").click();
  await page.locator("#sendLetter").click();
  await expect(page.locator("#shareSheet")).toBeHidden();
  await expect(page.locator("#letterIssue")).toContainText("第 2 段");
  await message.fill("晚安");
  await page.locator("#emphasis").check();
  await page.locator("#dwell").fill("3100");
  await page.locator("#moveUp").click();
  await page.locator("#undoLetter").click();
  await expect(page.locator("#paragraphIndex")).toHaveValue("1");
  await page.locator("#redoLetter").click();
  await page.locator("#fromName").fill("北");
  await page.locator("#cityTab").click();
  await page.locator('button[value="winter-letter"]').first().click();
  await page.locator("#frameChoice").selectOption("9:16");
  await page.locator("#moodTab").click();
  await page.locator('button[value="goodnight"]').click();
  await page.locator("#writeTab").click();
  await page.reload();
  await expect(message).toHaveValue("晚安");
  await expect(page.locator("#letterDesk")).toBeInViewport();
  await page.setViewportSize({width:740,height:375});
  await expect(page.locator("#dwell")).toHaveValue("3100");
  await page.locator("#sendLetter").click();
  await expect(page.locator("#shareCopy")).toBeEnabled();
  const popup = page.waitForEvent("popup");
  await page.locator("#sharePreview").click();
  const preview = await popup;
  await preview.locator("#openRead").click();
  await expect(preview.locator("#readerText")).toHaveText("晚安\n第一段");
  await expect(preview.locator("#readerSender")).toContainText("北");
  await preview.close();
  await page.locator("#shareVariantEdit").click();
  const url = await page.locator("#shareLinkText").inputValue();
  const decoded = await decodeSharedShow(parseShareRoute(new URL(url).hash).encoded!);
  expect(decoded.letter).toMatchObject({ theme:"winter-letter", aspectRatio:"9:16", mood:"goodnight",
    paragraphs:[{id:"p2",text:"晚安",emphasis:true,durationMs:3100},{id:"p1",text:"第一段"}] });
  await page.locator("#shareClose").click();
  await expect(message).toHaveValue("晚安");
  await page.goto(url);
  await expect(page.locator("#paragraphIndex option")).toHaveCount(2);
  await expect(page.locator("#emphasis")).toBeChecked();
});

test("classic draft remains independent and composition events commit only once", async ({page}) => {
  const original = serializeDraft({...starterEditorState(), text:"旧信", cameraMode:"pan"});
  await page.addInitScript(([key,value]) => localStorage.setItem(key!,value!), [DRAFT_KEY,original]);
  await page.goto("/");
  const text = page.locator("#letterText");
  await text.dispatchEvent("compositionstart");
  await text.fill("ni");
  expect(await page.evaluate(k => localStorage.getItem(k), COMPOSITION_KEY)).toBeNull();
  await text.fill("你");
  await text.dispatchEvent("compositionend");
  await page.locator("#lightCity").click();
  expect(await page.evaluate(k => localStorage.getItem(k), DRAFT_KEY)).toBe(original);
  await page.locator("#classicLink").click();
  await expect(page.locator("#text")).toHaveValue("旧信");
  await expect(page.locator("#camera")).toHaveValue("pan");
  await page.goto("/");
  await page.locator("#resumeLetter").click();
  await expect(text).toHaveValue("你");
});

test("a damaged draft survives new input, an unfinished paragraph survives reload", async ({page}) => {
  await page.addInitScript(key => localStorage.setItem(key, "broken"), COMPOSITION_KEY);
  await page.goto("/");
  await expect(page.locator("#saveIssue")).toContainText("保留原件");
  await page.locator("#letterText").fill("雨");
  await page.locator("#lightCity").click();
  await page.locator("#addParagraph").click();
  expect(await page.evaluate(k => localStorage.getItem(k), COMPOSITION_KEY)).toBe("broken");
  await page.reload();
  await expect(page.locator("#paragraphIndex")).toHaveValue("1");
  await expect(page.locator("#letterText")).toHaveValue("");
  await expect(page.locator("#undoLetter")).toBeDisabled();
  await page.locator("#removeParagraph").click();
  await expect(page.locator("#letterText")).toHaveValue("雨");
});

test("newer device draft wins after history.replaceState fails", async ({page}) => {
  await page.goto("/");
  const message = page.locator("#letterText");
  await message.fill("A");
  await page.evaluate(() => {
    history.replaceState = () => { throw new DOMException("test throttling", "SecurityError"); };
  });
  await message.fill("AB");
  expect(await page.evaluate(key => JSON.parse(localStorage.getItem(key)!).letter.paragraphs[0].text, COMPOSITION_KEY)).toBe("AB");
  expect(await page.evaluate(() => JSON.parse(history.state.composition.raw).letter.paragraphs[0].text)).toBe("A");
  await page.reload();
  await expect(message).toHaveValue("AB");
});

for (const latest of ["ABC", "A"]) {
  test(`history-only edit yields to newer device save (${latest})`, async ({page}) => {
    await page.goto("/");
    const message = page.locator("#letterText");
    await message.fill("A");
    const baseline = await page.evaluate(key => JSON.parse(localStorage.getItem(key)!).saveRevision, COMPOSITION_KEY);
    expect(baseline).toBeTruthy();
    await page.evaluate(key => {
      const set = Storage.prototype.setItem;
      Storage.prototype.setItem = function(k, value) {
        if (k === key) throw new DOMException("test quota", "QuotaExceededError");
        set.call(this, k, value);
      };
    }, COMPOSITION_KEY);
    await message.fill("AB");
    expect(await page.evaluate(key => JSON.parse(localStorage.getItem(key)!).letter.paragraphs[0].text, COMPOSITION_KEY)).toBe("A");
    await page.reload();
    await expect(message).toHaveValue("AB");
    await page.evaluate(() => {
      history.replaceState = () => { throw new DOMException("test throttling", "SecurityError"); };
    });
    await message.fill(latest);
    const revision = await page.evaluate(key => JSON.parse(localStorage.getItem(key)!).saveRevision, COMPOSITION_KEY);
    expect(revision).not.toBe(baseline);
    expect(await page.evaluate(() => JSON.parse(history.state.composition.raw).letter.paragraphs[0].text)).toBe("AB");
    await page.reload();
    await expect(message).toHaveValue(latest);
  });
}

test("English controls and advanced options survive a share round trip", async ({page}) => {
  await page.goto("/");
  // A line that fits the city keeps its enter and exit controls.
  await page.locator("#letterText").fill("晚安");
  await page.locator("#lightCity").click();
  await page.locator("#composeLang").click();
  await expect(page.locator("#sendLetter")).toHaveText("Send");
  await page.locator("#storyboard summary").click();
  await page.locator("#enterChoice").selectOption("domino");
  await page.locator("#exitTime").fill("1800");
  await page.locator("#cityTab").click();
  await page.locator("#cityPage summary").click();
  await page.locator("#matrix").selectOption("32");
  await page.locator("#ambient").press("Home");
  await page.locator("#weatherChoice").selectOption("snow");
  await page.locator("#moodTab").click();
  await page.locator("#lens").selectOption("pan");
  await page.locator("#sendLetter").click();
  await expect(page.locator("#shareCopy")).toBeEnabled();
  const url = await page.locator("#shareLinkText").inputValue();
  const { letter } = await decodeSharedShow(parseShareRoute(new URL(url).hash).encoded!);
  expect(letter).toMatchObject({
    camera:{mode:"pan"}, weather:{kind:"snow"}, lighting:{ambient:0}, typography:{matrixSize:32},
    overrides:{exitMs:1800}, paragraphs:[{text:"晚安", enter:"domino"}],
  });
});

test("offers only the pacing controls that change the letter", async ({page}) => {
  await page.goto("/");
  await expect(page.locator("#loadingOverlay")).toHaveClass(/hidden/);
  const text = page.locator("#letterText"), note = page.locator("#rideNote");
  const paged = ["#dwell", "#enterChoice", "#enterTime", "#holdTime", "#exitChoice", "#exitTime"];
  const mood = (name: string) => page.locator(`#moodChoices button[value="${name}"]`);
  // One screen: everything works, and the captions name each mood's gesture.
  await text.fill("生日快乐");
  await page.locator("#lightCity").click();
  await page.locator("#storyboard summary").click();
  for (const id of paged) await expect(page.locator(id)).toBeEnabled();
  await expect(note).toBeHidden();
  await expect(mood("memorial")).toContainText("固定长镜头");
  await expect(mood("goodnight")).toContainText("缓缓渐暗");
  // Too long for one screen: it rides past, and the page controls step back.
  await text.fill("圣诞快乐，新年再见！");
  for (const id of paged) await expect(page.locator(id)).toBeDisabled();
  await expect(page.locator("#holdChoice")).toBeEnabled();
  await expect(page.locator("#emphasis")).toBeEnabled();
  await expect(note).toContainText("一屏放不下");
  await expect(page.locator("#dwell")).toHaveAccessibleDescription(/一屏放不下/);
  await expect(mood("goodnight")).toContainText("缓慢呼吸");
  // The love finale answers after the words have gone: its length still counts.
  await page.locator("#moodTab").click();
  await mood("love").click();
  await page.locator("#writeTab").click();
  await expect(page.locator("#exitTime")).toBeEnabled();
  await expect(page.locator("#exitChoice")).toBeDisabled();
  await text.fill("Good night");
  await expect(note).toContainText("英文信");
  // Shorten it, or clear it, and they come back.
  await text.fill("晚安");
  for (const id of paged) await expect(page.locator(id)).toBeEnabled();
  await expect(note).toBeHidden();
});

import { test, expect } from "@playwright/test";
import { createServer } from "node:http";
import { existsSync, readFileSync, statSync } from "node:fs";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

// Release check against the real production build: dist/ served with the
// rules from public/_headers (as Cloudflare Pages applies them) and Pages'
// /index.html -> / redirect. Run `npm run build` first; CI does.
const dist = fileURLToPath(new URL("../../dist/", import.meta.url));
const TYPES = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css",
  ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg",
  ".webmanifest": "application/manifest+json", ".json": "application/json",
  ".woff2": "font/woff2",
};

/** Parse Pages' _headers: unindented URL patterns, indented `Name: value` lines. */
function parseHeaders(text) {
  const rules = [];
  for (const line of text.split("\n")) {
    if (!line.trim() || line.trim().startsWith("#")) continue;
    if (!/^\s/.test(line)) rules.push({ pattern: line.trim(), headers: [] });
    else {
      const i = line.indexOf(":");
      rules.at(-1).headers.push([line.slice(0, i).trim(), line.slice(i + 1).trim()]);
    }
  }
  return rules;
}
const matches = (pattern, path) => pattern.endsWith("*") ? path.startsWith(pattern.slice(0, -1)) : path === pattern;

test.skip(!existsSync(join(dist, "index.html")), "needs a production build (npm run build)");

test("production build: headers, CSP-clean boot, offline relaunch of editor and play view", async ({ browser }) => {
  test.setTimeout(90_000);
  const rules = parseHeaders(readFileSync(join(dist, "_headers"), "utf8"));
  const server = createServer((req, res) => {
    const path = new URL(req.url, "http://x").pathname;
    if (path === "/index.html") { res.writeHead(308, { Location: "/" }); res.end(); return; }
    const file = normalize(join(dist, path === "/" ? "index.html" : path));
    if (!file.startsWith(dist) || !existsSync(file) || statSync(file).isDirectory()) { res.writeHead(404); res.end(); return; }
    for (const rule of rules) if (matches(rule.pattern, path)) for (const [k, v] of rule.headers) res.setHeader(k, v);
    res.writeHead(200, { "Content-Type": TYPES[extname(file)] ?? "application/octet-stream" });
    res.end(readFileSync(file));
  });
  await new Promise((resolve, reject) => { server.once("error", reject); server.listen(0, "127.0.0.1", resolve); });
  const origin = `http://127.0.0.1:${server.address().port}`;
  const context = await browser.newContext({ serviceWorkers: "allow" });
  const problems = [];
  await context.addInitScript(() => {
    document.addEventListener("securitypolicyviolation", (e) => console.error(`CSP violation: ${e.violatedDirective} ${e.blockedURI}`));
  });
  context.on("console", (m) => { if (m.type() === "error" || m.type() === "warning") problems.push(`${m.type()}: ${m.text()} ${m.location().url}`); });
  context.on("weberror", (e) => problems.push(`pageerror: ${e.error().message}`));
  const editorReady = async (page) => {
    await expect(page.locator("#loadingOverlay")).toHaveClass(/\bhidden\b/);
    await expect(page.locator("#unitLine")).not.toHaveText("");
  };
  try {
    const page = await context.newPage();
    const res = await page.goto(`${origin}/?classic`);
    const h = res.headers();
    expect(h["content-security-policy"]).toContain("script-src 'self' https://static.cloudflareinsights.com;");
    const scriptSrc = h["content-security-policy"].split(";").find((d) => d.trim().startsWith("script-src"));
    expect(scriptSrc).not.toMatch(/unsafe-inline|unsafe-eval|\*/); // no inline or wildcard scripts
    expect(h["content-security-policy"]).toContain("object-src 'none'");
    expect(h["x-content-type-options"]).toBe("nosniff");
    expect(h["cache-control"]).toBe("no-cache");
    await editorReady(page);
    const asset = await page.evaluate(() => document.querySelector('script[type="module"]').getAttribute("src"));
    // Social and canonical meta point at the production origin, whatever host serves the build.
    expect(await page.locator('link[rel="canonical"]').getAttribute("href")).toBe("https://skyletter.orangely.xyz/");
    expect(await page.locator('meta[property="og:image"]').getAttribute("content")).toBe("https://skyletter.orangely.xyz/og-image.jpg");
    for (const icon of ["/favicon.ico", "/favicon.svg", "/apple-touch-icon.png", "/icon-192.png", "/icon-512.png", "/icon-maskable-512.png", "/og-image.jpg"]) {
      expect((await page.request.get(origin + icon)).status(), icon).toBe(200);
    }
    const assetRes = await page.request.get(origin + asset);
    expect(assetRes.headers()["cache-control"]).toBe("public, max-age=31536000, immutable");
    // Bundled glyph font slices: loaded under the CSP, immutable, licensed.
    const fontUrls = await page.evaluate(() => performance.getEntriesByType("resource").map((e) => e.name).filter((n) => n.includes("/fonts/")));
    expect(fontUrls.length).toBeGreaterThan(0);
    const fontRes = await page.request.get(fontUrls[0]);
    expect(fontRes.status()).toBe(200);
    expect(fontRes.headers()["cache-control"]).toBe("public, max-age=31536000, immutable");
    expect((await page.request.get(fontUrls[0].replace(/[^/]+$/, "LICENSE.txt"))).status()).toBe(200);

    // Share sheet: link, QR and a frame export all work under the CSP.
    await page.locator("#btnShare").click();
    await expect(page.locator("#shareStatus")).toHaveText("");
    await expect(page.locator("#qrBlock")).toBeVisible();
    const playUrl = await page.locator("#shareLinkText").inputValue();
    const [download] = await Promise.all([page.waitForEvent("download"), page.locator("#shareFrame").click()]);
    expect(download.suggestedFilename()).toMatch(/\.png$|^download$/);
    await page.locator("#shareClose").click();

    // The production build registers the worker; once it controls the page
    // the app relaunches offline from its precache.
    await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
    await page.reload();
    await editorReady(page);
    await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
    // Glyph slices are fetched on demand. Write online, then resume the same
    // draft offline with its previously loaded font and the precached UI.
    await page.goto(origin + "/");
    await page.locator("#letterText").fill("Good night");
    await page.locator("#lightCity").click();
    await page.locator("#sendLetter").click();
    await expect(page.locator("#shareCopy")).toBeEnabled();
    // The sheet asks for the serif slices without waiting for them. Let the
    // worker finish fetching them, or going offline turns them into 503s.
    await expect.poll(() => page.evaluate(() => {
      const serif = [...document.fonts].filter((f) => f.family.includes("SkyLetter Serif"));
      return serif.some((f) => f.status === "loaded") && !serif.some((f) => f.status === "loading");
    })).toBe(true);
    await context.setOffline(true);
    const offline = await context.newPage();
    const nav = await offline.goto(`${origin}/?classic`);
    expect(nav?.fromServiceWorker()).toBe(true);
    await editorReady(offline);
    // U2 covers belong to the installed, fingerprinted asset graph.
    await offline.locator('[data-pane="scene"]').click();
    const shipped = ["midnight-gold", "neon-future", "moonlit-city", "winter-letter", "harbor-lights", "minimal-noir", "painted-night", "starry-night"];
    const cards = offline.locator("#themeGrid .theme-card");
    await expect(cards).toHaveCount(shipped.length);
    expect(await cards.evaluateAll(els => els.map(el => el.dataset.theme))).toEqual(shipped);
    const covers = offline.locator("#themeGrid img");
    await expect(covers).toHaveCount(shipped.length);
    for (const cover of await covers.all()) {
      await cover.scrollIntoViewIfNeeded();
      await expect.poll(() => cover.evaluate(el => el.complete && el.naturalWidth === 384 && el.naturalHeight === 216)).toBe(true);
    }
    // The painted themes' worker starts under the CSP, from the precache.
    const [painter] = await Promise.all([
      offline.waitForEvent("worker"),
      offline.locator('#themeGrid .theme-card[data-theme="starry-night"]').click(),
    ]);
    expect(painter.url()).toContain("/assets/worker-");
    await expect.poll(() => painter.evaluate(() => true).catch(() => false)).toBe(true);
    // The default authoring UI and the director must also boot from the precache.
    await offline.goto(origin + "/");
    await offline.locator("#resumeLetter").click();
    await expect(offline.locator("#letterText")).toHaveValue("Good night");
    await offline.locator("#sendLetter").click();
    await expect(offline.locator("#shareCopy")).toBeEnabled();
    await expect(offline.locator("#shareLinkText")).toHaveValue(/#l=n\./);
    // A first letter written offline must not need a world renderer or a
    // network request to generate or fetch the six city covers.
    await offline.goto(origin + "/?renderer=2d");
    await offline.locator("#letterText").fill("Good night");
    await offline.locator("#lightCity").click();
    await offline.locator("#cityTab").click();
    await expect(offline.locator("#layoutChoice")).toHaveValue("midnight-gold-v1");
    const world = offline.locator('#cityChoices img:not([src*="skyletter-theme-"])');
    await expect(world).toHaveCount(6);
    await expect.poll(() => world.evaluateAll(images => images.every(img =>
      img.complete && img.naturalWidth === 384 && img.naturalHeight === 216))).toBe(true);
    const play = await context.newPage();
    await play.goto(playUrl.replace(/^https?:\/\/[^/]+/, origin));
    await play.locator("#openSilent").click();
    await expect(play.locator("#playChrome")).toBeVisible();
    await expect(play.locator("#playSeek")).toBeEnabled({ timeout: 15000 });
    await expect(play.locator("#playError")).toBeHidden();
    await play.locator("#playSeek").press("End");
    await play.locator("#playCta").click();
    await expect(play.locator("#letterText")).toBeFocused();
    await expect(play.locator("#letterText")).toHaveValue("");
    await expect(play.locator("#lightCity")).toBeDisabled();
    await context.setOffline(false);
    expect(problems).toEqual([]);
  } finally {
    await context.close();
    await new Promise((resolve) => server.close(resolve));
  }
});

import { test, expect } from "@playwright/test";
import { createServer } from "node:http";
import { readFileSync } from "node:fs";

// A real redirecting HTTP host and real service worker, with no HTTP cache
// to mask a broken offline install. The minimal HTML/asset graph keeps
// this regression independent of the editor and Vite dev server.
test("first offline launch works on a host redirecting /index.html to /", async ({ browser, request }) => {
  const worker = readFileSync(new URL("../../public/sw.js", import.meta.url), "utf8");
  const files = new Map([
    ["/", ["text/html", '<!doctype html><div id="app">loading</div><script src="/assets/index-a.js"></script>']],
    ["/sw.js", ["text/javascript", worker]],
    ["/sw-build.js", ["text/javascript", 'self.WINDOWVERSE_BUILD_ID="test";self.WINDOWVERSE_BUILD_ASSETS=["/assets/index-a.js"];']],
    ["/assets/index-a.js", ["text/javascript", 'document.getElementById("app").textContent="booted";']],
    ["/manifest.webmanifest", ["application/manifest+json", "{}"]],
    ["/icon.svg", ["image/svg+xml", '<svg xmlns="http://www.w3.org/2000/svg"/>']],
  ]);
  const server = createServer((req, res) => {
    // no-cache (as public/_headers serves the shell) forces revalidation, so
    // the offline pass cannot be satisfied by the HTTP cache. Not no-store:
    // Chromium stalls a SW install fetch of a no-store script the page has
    // just loaded, so the worker never installs (production assets are
    // immutable, never no-store).
    res.setHeader("Cache-Control", "no-cache");
    if (req.url === "/index.html") { res.writeHead(308, { Location: "/" }); res.end(); return; }
    const file = files.get(req.url);
    if (!file) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { "Content-Type": file[0] }); res.end(file[1]);
  });
  await new Promise((resolve, reject) => { server.once("error", reject); server.listen(0, "127.0.0.1", resolve); });
  const origin = `http://127.0.0.1:${server.address().port}`;
  const context = await browser.newContext({ serviceWorkers: "allow" });
  try {
    expect((await request.get(`${origin}/index.html`, { maxRedirects: 0 })).status()).toBe(308);
    const first = await context.newPage();
    await first.goto(`${origin}/`);
    await expect(first.locator("#app")).toHaveText("booted");
    await first.evaluate(async () => {
      await navigator.serviceWorker.register("/sw.js");
      await navigator.serviceWorker.ready;
    });
    await first.close();
    await context.setOffline(true);
    for (const path of ["/", "/index.html"]) {
      const offline = await context.newPage();
      const navigation = await offline.goto(`${origin}${path}`);
      expect(navigation?.fromServiceWorker()).toBe(true);
      await expect(offline.locator("#app")).toHaveText("booted");
      await offline.close();
    }
  } finally {
    await context.close();
    await new Promise((resolve) => server.close(resolve));
  }
});

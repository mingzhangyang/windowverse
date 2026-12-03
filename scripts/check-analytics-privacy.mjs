// Post-deploy privacy check for Cloudflare Web Analytics (docs/RELEASE.md).
// Loads the live site with a unique marker as the letter, in the editor, after
// a hash-only link paste, and in the play view; captures every analytics
// report (never forwarded) and fails if any part of one — URL, body or
// headers — contains the marker, the encoded #c= payload, "#c=" or "play=1".
// The page's CSP is stripped in this browser only, so the edge-injected
// beacon runs exactly as the production CSP allows it to.
// Usage: node scripts/check-analytics-privacy.mjs [origin]
//   CHROMIUM_PATH=/path/to/chromium   optional browser binary
//   HTTPS_PROXY=http://proxy:port     optional proxy
import { chromium } from "@playwright/test";
const B = (process.argv[2] || "https://skyletter.orangely.xyz").replace(/\/+$/, "");
const MARK = "QZXMARK" + Date.now().toString(36).toUpperCase();
const proxy = process.env.HTTPS_PROXY || process.env.https_proxy;
const b = await chromium.launch({
  ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}),
  ...(proxy ? { proxy: { server: proxy } } : {}),
});
// A TLS-intercepting proxy needs its CA trusted; skip that only behind one.
const ctx = await b.newContext({ ignoreHTTPSErrors: !!proxy, serviceWorkers: "block" });
const sent = [];
const capture = async (route) => {
  const r = route.request();
  sent.push({ url: r.url(), body: r.postData() || "", headers: JSON.stringify(await r.allHeaders()) });
  await route.fulfill({ status: 204, body: "" });
};
await ctx.route(/cloudflareinsights\.com\/cdn-cgi\/rum/, capture); // never forwarded
await ctx.route(B + "/**", async (route) => {
  const r = route.request();
  if (r.url().includes("/cdn-cgi/rum")) return capture(route);
  if (r.resourceType() !== "document") return route.continue();
  const res = await route.fetch(); // drop CSP so the injected beacon runs as if allowed (as PR #10 allows it)
  const headers = { ...res.headers() }; delete headers["content-security-policy"];
  await route.fulfill({ response: res, headers });
});
// 1) editor: type the marker so it lands in the URL hash and the local draft
const p = await ctx.newPage();
await p.goto(B + "/");
await p.waitForFunction(() => document.getElementById("unitLine").textContent !== "", null, { timeout: 30000 });
await p.fill("#text", MARK);
await p.waitForFunction(() => location.hash.length > 10 && localStorage.getItem("skyletter.draft.v1")?.includes("QZX"), null, { timeout: 15000 });
const hashA = await p.evaluate(() => location.hash);
// 2) paste another link into the open tab (hashchange), then 3) open a play link
await p.evaluate(() => { location.hash = "#c=raw.eyJ4IjoxfQ"; });
await p.waitForTimeout(1500);
await p.evaluate((h) => { location.hash = h; }, hashA);
await p.waitForTimeout(2500);
const q = await ctx.newPage();
await q.goto(B + "/" + hashA + "&play=1");
await q.waitForTimeout(4000);
for (const pg of [q, p]) { await pg.evaluate(() => { Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true }); document.dispatchEvent(new Event("visibilitychange")); }); await pg.close({ runBeforeUnload: true }); }
await new Promise((r) => setTimeout(r, 2000));
const fragment = decodeURIComponent(hashA.slice(3));
const needles = { marker: MARK, encodedFragment: fragment.slice(3, 40), hashKey: "#c=", hashKeyEnc: "%23c%3D", play: "play=1" };
console.log("payloads captured:", sent.length, "| marker:", MARK);
let leaks = 0;
for (const s of sent) {
  const all = s.url + "\n" + s.body + "\n" + s.headers;
  const hits = Object.entries(needles).filter(([, v]) => all.includes(v)).map(([k]) => k);
  leaks += hits.length;
  let loc = ""; try { loc = JSON.parse(s.body).location ?? ""; } catch {}
  console.log(`- ${s.body.length}B location=${loc} hits=${JSON.stringify(hits)}`);
}
await b.close();
if (sent.length === 0) {
  console.log("RESULT: no analytics reports captured (beacon not injected?) — nothing verified");
  process.exit(2);
}
console.log(leaks === 0 ? "RESULT: no letter content in any analytics payload" : "RESULT: LEAK FOUND");
process.exit(leaks === 0 ? 0 : 1);

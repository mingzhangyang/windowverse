// Post-deploy privacy check for Cloudflare Web Analytics (docs/RELEASE.md).
//
// Release acceptance (default): load the deployed site with its real CSP and
//   1. require the edge-injected beacon (static.cloudflareinsights.com) to
//      load and run under that CSP (no violation for it);
//   2. exercise four scenarios with unique marker letters, each a valid share
//      link: the editor, a hash-only paste of another share link into an open
//      editor (flushed only after the paste), the unopened letter and direct playback;
//   3. capture every analytics report (never forwarded) per scenario, require
//      at least one report from each, and fail if any report's URL, body or
//      headers contain a marker, an encoded share payload, "#c=", "#p=", "letter=1" or
//      "play=1".
// --bypass-csp: diagnostic only (e.g. before the CSP allows the beacon);
//   strips the CSP in this browser and can never count as release acceptance.
//
// Cloudflare injects the beacon on the custom domain only (not on *.pages.dev
// previews), so acceptance runs against production after a deploy.
//
// Usage: node scripts/check-analytics-privacy.mjs [origin] [--bypass-csp]
//   CHROMIUM_PATH=/path/to/chromium   optional browser binary
//   HTTPS_PROXY=http://proxy:port     optional proxy (TLS-intercepting proxies
//                                     need certificate errors ignored)
import { chromium } from "@playwright/test";

const args = process.argv.slice(2);
const BYPASS = args.includes("--bypass-csp");
const B = (args.find((a) => !a.startsWith("--")) || "https://skyletter.orangely.xyz").replace(/\/+$/, "");
const stamp = Date.now().toString(36).toUpperCase();
const MARK_A = "QZXA" + stamp;
const MARK_B = "QZXB" + stamp;
const proxy = process.env.HTTPS_PROXY || process.env.https_proxy;

const browser = await chromium.launch({
  ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}),
  ...(proxy ? { proxy: { server: proxy } } : {}),
});
const ctx = await browser.newContext({ ignoreHTTPSErrors: !!proxy, serviceWorkers: "block" });

const reports = []; // { scenario, url, body, headers }
const violations = []; // CSP violations seen by pages
const scenarioOf = new Map(); // Page -> current scenario label
let beaconLoaded = 0;

await ctx.addInitScript(() => {
  document.addEventListener("securitypolicyviolation", (e) =>
    console.log(`__csp__ ${e.violatedDirective} ${e.blockedURI}`));
});
ctx.on("console", (m) => { if (m.text().startsWith("__csp__ ")) violations.push(m.text().slice(8)); });
ctx.on("response", (r) => {
  if (/^https:\/\/static\.cloudflareinsights\.com\/beacon/.test(r.url()) && r.ok()) beaconLoaded++;
});

async function capture(route) {
  const r = route.request();
  let page = null;
  try { page = r.frame().page(); } catch { /* sendBeacon after unload */ }
  reports.push({
    scenario: (page && scenarioOf.get(page)) || "after-unload",
    url: r.url(),
    body: r.postData() || "",
    headers: JSON.stringify(await r.allHeaders()),
  });
  await route.fulfill({ status: 204, body: "" }); // never forwarded
}
await ctx.route(/cloudflareinsights\.com\/cdn-cgi\/rum/, capture);
await ctx.route(B + "/**", async (route) => {
  const r = route.request();
  if (r.url().includes("/cdn-cgi/rum")) return capture(route);
  if (!BYPASS || r.resourceType() !== "document") return route.continue();
  const res = await route.fetch();
  const headers = { ...res.headers() };
  delete headers["content-security-policy"];
  await route.fulfill({ response: res, headers });
});

const editorReady = (page) => page.waitForFunction(
  () => document.getElementById("unitLine")?.textContent !== "", null, { timeout: 30000 });
async function hide(page) {
  // Ask the beacon to flush, as a backgrounded tab would.
  await page.evaluate(() => {
    Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true });
    document.dispatchEvent(new Event("visibilitychange"));
  }).catch(() => {});
  await page.waitForTimeout(1500);
}
async function typeLetter(page, text) {
  await page.fill("#text", text);
  await page.waitForFunction((t) => {
    const d = localStorage.getItem("skyletter.draft.v1");
    return d && d.includes(t) && location.hash.startsWith("#c=");
  }, text, { timeout: 20000 });
  await page.waitForTimeout(800); // let the URL mirror settle on this letter
  return page.evaluate(() => location.hash);
}

// Scenario 1: editor. Create two valid share links (letters A and B).
const editor = await ctx.newPage();
scenarioOf.set(editor, "setup");
await editor.goto(B + "/");
await editorReady(editor);
const hashB = await typeLetter(editor, MARK_B);
const hashA = await typeLetter(editor, MARK_A);
await editor.goto("about:blank");

const p1 = await ctx.newPage();
scenarioOf.set(p1, "editor");
await p1.goto(B + "/" + hashA);
await editorReady(p1);
await p1.waitForTimeout(2500);
await hide(p1); // flush: reported while the editor shows link A
await p1.close({ runBeforeUnload: true });

// Scenario 2: a fresh editor on link A, then paste share link B into the open
// tab (hash-only navigation). The beacon flushes once per page load, so the
// flush happens only after the paste: that report is made with link B in the
// address bar, i.e. exactly when a fragment leak would show up.
const p2 = await ctx.newPage();
scenarioOf.set(p2, "hash-paste:before");
await p2.goto(B + "/" + hashA);
await editorReady(p2);
await p2.waitForTimeout(1500);
await p2.evaluate((h) => { location.hash = h; }, hashB);
scenarioOf.set(p2, "hash-paste");
await p2.waitForFunction((t) => document.getElementById("text").value === t, MARK_B, { timeout: 20000 });
await p2.waitForTimeout(2500);
await hide(p2);
await p2.close({ runBeforeUnload: true });

// Check the default unopened letter independently of direct playback.
for (const [name, suffix, selector] of [
  ["letter", "&letter=1", "#envelope"],
  ["play", "", "#playChrome"],
]) {
  const page = await ctx.newPage();
  scenarioOf.set(page, name);
  await page.goto(B + "/#p=" + hashA.slice(3) + suffix);
  await page.waitForSelector(selector, { timeout: 30000 });
  await page.waitForTimeout(2500);
  await hide(page);
  await page.close({ runBeforeUnload: true });
}
await new Promise((r) => setTimeout(r, 1500));
await browser.close();

// ---- verdict ---------------------------------------------------------------
const needles = {
  markerA: MARK_A,
  markerB: MARK_B,
  payloadA: decodeURIComponent(hashA.slice(3)).slice(3, 40),
  payloadB: decodeURIComponent(hashB.slice(3)).slice(3, 40),
  "#c=": "#c=",
  "%23c%3D": "%23c%3D",
  "letter=1": "letter=1",
  "letter%3D1": "letter%3D1",
  "#p=": "#p=",
  "%23p%3D": "%23p%3D",
  "play=1": "play=1",
};
let failed = false;
const fail = (msg) => { failed = true; console.log("FAIL: " + msg); };

console.log(`origin ${B}${BYPASS ? "  [--bypass-csp DIAGNOSTIC: not release acceptance]" : ""}`);
console.log(`beacon script loaded: ${beaconLoaded}`);
const beaconBlocked = violations.filter((v) => v.includes("cloudflareinsights"));
const otherViolations = violations.filter((v) => !v.includes("cloudflareinsights") && !/inline$/.test(v));
if (!beaconLoaded) fail("the analytics beacon script never loaded");
if (beaconBlocked.length) fail(`CSP blocks the analytics beacon: ${beaconBlocked[0]}`);
if (otherViolations.length) fail(`unexpected CSP violations: ${otherViolations.join(" | ")}`);

for (const scenario of ["editor", "hash-paste", "letter", "play"]) {
  const mine = reports.filter((r) => r.scenario === scenario);
  if (!mine.length) fail(`no analytics report observed for scenario "${scenario}"`);
  console.log(`scenario ${scenario}: ${mine.length} report(s)`);
}
for (const r of reports) {
  const all = `${r.url}\n${r.body}\n${r.headers}`;
  const hits = Object.entries(needles).filter(([, v]) => v && all.includes(v)).map(([k]) => k);
  let loc = "";
  try { loc = JSON.parse(r.body).location ?? ""; } catch { /* not JSON */ }
  console.log(`  [${r.scenario}] ${r.body.length}B location=${loc} hits=${JSON.stringify(hits)}`);
  if (hits.length) fail(`letter content in a "${r.scenario}" report: ${hits.join(", ")}`);
}
if (BYPASS) {
  console.log(failed ? "RESULT: FAIL (diagnostic)" : "RESULT: diagnostic passed (CSP bypassed; NOT release acceptance)");
  process.exit(failed ? 1 : 3);
}
console.log(failed ? "RESULT: FAIL" : "RESULT: PASS: beacon allowed by the production CSP; no letter content in any report across all three scenarios");
process.exit(failed ? 1 : 0);

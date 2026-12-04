import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { test } from "node:test";
import assert from "node:assert/strict";
const origin = "https://skyletter.test";
const asset = "/assets/index-a.js";
const worker = readFileSync(new URL("../public/sw.js", import.meta.url), "utf8");
const response = (body, type, status = 200) => new Response(body, { status, headers: { "content-type": type } });
function harness() {
  const handlers = new Map(), stores = new Map();
  const path = (request) => new URL(typeof request === "string" ? request : request.url, origin).href;
  const network = new Map([
    ["/", () => response("shell", "text/html")],
    ["/manifest.webmanifest", () => response("{}", "application/manifest+json")], ["/icon.svg", () => response("svg", "image/svg+xml")],
    [asset, () => response("bundle", "text/javascript")],
  ]);
  const self = { location: { origin }, addEventListener: (name, fn) => handlers.set(name, fn) };
  const caches = {
    async open(name) {
      if (!stores.has(name)) stores.set(name, new Map());
      const store = stores.get(name);
      return { async match(req) { return store.get(path(req))?.clone(); }, async put(req, res) { store.set(path(req), res.clone()); } };
    }, async keys() { return [...stores.keys()]; }, async delete(name) { return stores.delete(name); },
  };
  runInNewContext(worker, { self, caches, URL, Response,
    importScripts: () => Object.assign(self, { SKYLETTER_BUILD_ID: "test", SKYLETTER_BUILD_ASSETS: [asset] }),
    fetch: async (req) => { const fn = network.get(new URL(path(req)).pathname); if (!fn) throw Error("offline"); return fn(); },
  });
  function fire(name, request) {
    const waits = []; let result;
    handlers.get(name)({ request, waitUntil: (p) => waits.push(p), respondWith: (p) => { result = p; } });
    return { result, waits };
  }
  const request = (p, mode = "cors") => fire("fetch", { method: "GET", url: path(p), mode });
  return { network, request, fire, stores };
}
test("first install precaches actual bundle; offline shell and JS work with empty HTTP cache", async () => {
  const h = harness(); await Promise.all(h.fire("install").waits); h.network.clear();
  assert.equal(await (await h.request("/", "navigate").result).text(), "shell");
  assert.equal(await (await h.request(asset).result).text(), "bundle");
});
test("bad install asset rejects installation", async () => {
  const h = harness(); h.network.set(asset, () => response("fallback", "text/html"));
  await assert.rejects(Promise.all(h.fire("install").waits), /Precache failed/);
});
test("404/503 and HTML asset fallback never poison cache; good fetch recovers", async () => {
  const h = harness(), p = "/assets/new.js";
  for (const status of [404, 503, 200]) {
    h.network.set(p, () => response("bad", "text/html", status));
    assert.equal(await (await h.request(p).result).text(), "bad");
  }
  h.network.set(p, () => response("good", "application/javascript"));
  assert.equal(await (await h.request(p).result).text(), "good"); h.network.delete(p);
  assert.equal(await (await h.request(p).result).text(), "good");
});
test("failed or changed online shell never replaces installed offline shell", async () => {
  const h = harness(); await Promise.all(h.fire("install").waits);
  h.network.set("/", () => response("outage", "text/html", 503));
  assert.equal((await h.request("/", "navigate").result).status, 503);
  h.network.set("/", () => response("new shell", "text/html"));
  assert.equal(await (await h.request("/", "navigate").result).text(), "new shell");
  h.network.clear(); assert.equal(await (await h.request("/", "navigate").result).text(), "shell");
});
test("stale refresh extends event lifetime, invalid refresh preserves hit, offline miss returns Response", async () => {
  const h = harness(); await Promise.all(h.fire("install").waits);
  let release; h.network.set("/icon.svg", () => new Promise(resolve => { release = resolve; }));
  const event = h.request("/icon.svg"); assert.equal(event.waits.length, 1);
  assert.equal(await (await event.result).text(), "svg");
  release(response("updated", "image/svg+xml")); await Promise.all(event.waits);
  h.network.set("/icon.svg", () => response("bad", "text/html", 503));
  const next = h.request("/icon.svg"); assert.equal(await (await next.result).text(), "updated"); await Promise.all(next.waits);
  h.network.clear(); assert.equal(await (await h.request("/icon.svg").result).text(), "updated");
  assert.equal((await h.request("/unknown.png").result).status, 503);
});
test("canonical shell works offline even when the host redirects /index.html", async () => {
  const h = harness();
  h.network.set("/index.html", () => { throw Error("redirecting alias must not be precached"); });
  await Promise.all(h.fire("install").waits);
  h.network.clear();
  for (const path of ["/", "/index.html"]) {
    const shell = await h.request(path, "navigate").result;
    assert.equal(shell.status, 200);
    assert.equal(shell.redirected, false);
    assert.equal(await shell.text(), "shell");
  }
});
test("a redirected canonical shell cannot be installed", async () => {
  const h = harness();
  h.network.set("/", () => {
    const redirected = response("shell", "text/html");
    Object.defineProperty(redirected, "redirected", { value: true });
    return redirected;
  });
  await assert.rejects(Promise.all(h.fire("install").waits), /Precache failed/);
});

test("fingerprinted JPEG covers never cache an incorrect media type", async () => {
  const h = harness(), p = "/assets/skyletter-theme-winter-letter-hash.jpg";
  h.network.set(p, () => response("wrong", "text/plain"));
  await h.request(p).result;
  h.network.set(p, () => response("cover", "image/jpeg"));
  assert.equal(await (await h.request(p).result).text(), "cover");
  h.network.delete(p);
  assert.equal(await (await h.request(p).result).text(), "cover");
});

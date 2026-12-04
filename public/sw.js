// SkyLetter service worker (M6). The Vite build emits a versioned asset
// graph; import changes also cause the browser to install a new worker.
// No forced activation: a new worker waits for old clients to close.
importScripts("/sw-build.js");
const CACHE_NAME = `skyletter-shell-v4-${self.SKYLETTER_BUILD_ID}`;
// Pages redirects /index.html to /. Cache only the canonical, direct HTML.
const PRECACHE = ["/", "/manifest.webmanifest", "/icon.svg", ...self.SKYLETTER_BUILD_ASSETS];

function route(url, mode) {
  if (mode === "navigate" || url.pathname === "/" || url.pathname === "/index.html") return "network-first";
  if (url.pathname.startsWith("/assets/")) return "cache-first";
  return "stale-while-revalidate";
}

function validResponse(path, response) {
  if (!response || response.status !== 200 || response.type === "opaque") return false;
  const type = (response.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
  if (path === "/" || path.endsWith(".html")) return type === "text/html";
  if (path.endsWith(".js") || path.endsWith(".mjs")) return /^(text|application)\/(javascript|ecmascript|x-javascript)$/.test(type);
  if (path.endsWith(".css")) return type === "text/css";
  if (path.endsWith(".svg")) return type === "image/svg+xml";
  if (path.endsWith(".png")) return type === "image/png";
  if (/\.jpe?g$/.test(path)) return type === "image/jpeg";
  if (path.endsWith(".webmanifest")) return type === "application/manifest+json" || type === "application/json";
  if (path.endsWith(".json")) return type === "application/json";
  if (path.endsWith(".wasm")) return type === "application/wasm";
  if (path.endsWith(".woff2")) return type === "font/woff2" || type === "application/octet-stream";
  if (path.endsWith(".woff")) return type === "font/woff" || type === "application/font-woff" || type === "application/octet-stream";
  return Boolean(type) && type !== "text/html" && type !== "application/xhtml+xml";
}

self.addEventListener("install", (event) => {
  event.waitUntil((async () => {
    // Fetch the whole graph before writing. An incomplete deploy must not
    // install a worker that promises a usable offline shell.
    const entries = await Promise.all(PRECACHE.map(async (path) => {
      const response = await fetch(path, { cache: "reload", redirect: path === "/" ? "error" : "follow" });
      if (!validResponse(path, response) || (path === "/" && response.redirected)) throw new Error(`Precache failed: ${path}`);
      return [path, response];
    }));
    const cache = await caches.open(CACHE_NAME);
    await Promise.all(entries.map(([path, response]) => cache.put(path, response)));
  })());
});

self.addEventListener("activate", (event) => {
  event.waitUntil(caches.keys().then((names) => Promise.all(names
    .filter((name) => (name.startsWith("skyletter-") || name.startsWith("windowverse-")) && name !== CACHE_NAME)
    .map((name) => caches.delete(name)))));
});

const unavailable = () => new Response("Offline", { status: 503, headers: { "Content-Type": "text/plain" } });

async function update(cache, request, path) {
  const response = await fetch(request);
  if (validResponse(path, response)) {
    // A storage quota error must not turn a successful network request into a failure.
    try { await cache.put(request, response.clone()); } catch { /* best effort */ }
  }
  return response;
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  const strategy = route(url, request.mode);
  const cache = caches.open(CACHE_NAME);

  if (strategy === "network-first") {
    // Serve the latest deployed shell online, but keep the installed,
    // fully precached shell for offline use (never mix deployment graphs).
    event.respondWith(fetch(request).catch(async () => {
      const shell = await (await cache).match("/");
      // Navigations use redirect: manual; a followed redirect is not a
      // valid service-worker response for such a request.
      return validResponse("/", shell) && !shell.redirected ? shell : unavailable();
    }));
    return;
  }

  if (strategy === "cache-first") {
    event.respondWith((async () => {
      const store = await cache;
      const hit = await store.match(request);
      if (validResponse(url.pathname, hit)) return hit;
      try { return await update(store, request, url.pathname); }
      catch { return unavailable(); }
    })());
    return;
  }

  // A stale hit can be returned before the refresh, but waitUntil must be
  // registered synchronously and cover the fetch AND the cache write.
  const network = cache.then((store) => update(store, request, url.pathname)).catch(() => undefined);
  event.waitUntil(network.then(() => undefined));
  event.respondWith(cache.then(async (store) => {
    const hit = await store.match(request);
    if (validResponse(url.pathname, hit)) return hit;
    return (await network) ?? unavailable();
  }));
});

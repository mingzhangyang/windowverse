// WindowVerse service worker (M6). Thin shell over the routing decisions
// specified in src/app/swLogic.ts — keep the cache name and routes in
// sync with that module (a unit test pins the cache-name constant).
// Conservative updates: no skipWaiting, no clients.claim — a new worker
// activates only after every old client has closed.
const CACHE_NAME = "windowverse-shell-v1";
const PRECACHE = ["/", "/index.html", "/manifest.webmanifest", "/icon.svg"];

function route(url, mode) {
  if (mode === "navigate" || url.pathname === "/" || url.pathname === "/index.html") {
    return "network-first";
  }
  if (url.pathname.startsWith("/assets/")) return "cache-first";
  return "stale-while-revalidate";
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(PRECACHE)),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((names) =>
        Promise.all(
          names
            .filter((name) => name.startsWith("windowverse-") && name !== CACHE_NAME)
            .map((name) => caches.delete(name)),
        ),
      ),
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  const strategy = route(url, request.mode);

  if (strategy === "network-first") {
    event.respondWith(
      fetch(request)
        .then((response) => {
          const copy = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put("/index.html", copy));
          return response;
        })
        .catch(() => caches.match("/index.html", { ignoreSearch: true })),
    );
    return;
  }

  if (strategy === "cache-first") {
    event.respondWith(
      caches.match(request, { ignoreSearch: true }).then(
        (hit) =>
          hit ??
          fetch(request).then((response) => {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
            return response;
          }),
      ),
    );
    return;
  }

  // stale-while-revalidate for other same-origin statics
  event.respondWith(
    caches.match(request, { ignoreSearch: true }).then((hit) => {
      const network = fetch(request)
        .then((response) => {
          const copy = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
          return response;
        })
        .catch(() => hit);
      return hit ?? network;
    }),
  );
});

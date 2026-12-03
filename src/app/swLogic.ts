// Service-worker routing logic (M6, PWA). Pure functions, unit-tested;
// public/sw.js is a thin shell that mirrors these decisions (a unit test
// pins the cache-name constant in both places so they cannot drift).
//
// Strategy (documented in docs/DEPLOY.md):
// - Navigations: network-first, falling back to the cached shell ONLY
//   when the network fails — the deployed index is never served stale
//   while online, so a fresh deploy takes effect on the next load.
// - Hashed build assets (/assets/*): cache-first — Vite fingerprints
//   them, so a cached copy is immutable by construction.
// - Other same-origin statics (icons, manifest, og-image.jpg): cache-first
//   with background revalidation (stale-while-revalidate).
// - Everything else (cross-origin, non-GET): network-only, untouched.
// The worker never calls skipWaiting: an updated worker waits until all
// old clients are gone (conservative update flow, no forced reloads).

export const SW_VERSION = 4;
// Prefix; production appends the build fingerprint to isolate waiting workers.
export const SW_CACHE_NAME = `skyletter-shell-v${SW_VERSION}`;

/** Static precache entries; the production worker also includes the emitted build graph. */
export const SW_PRECACHE: readonly string[] = [
  "/",
  "/manifest.webmanifest",
  "/icon.svg",
];

export type SwRoute = "network-first" | "cache-first" | "stale-while-revalidate" | "network-only";

export interface SwRequestInfo {
  url: string;
  method: string;
  mode: string; // "navigate" for document loads
  origin: string; // the service worker's own origin
}

export function routeRequest(req: SwRequestInfo): SwRoute {
  if (req.method !== "GET") return "network-only";
  let parsed: URL;
  try {
    parsed = new URL(req.url);
  } catch {
    return "network-only";
  }
  if (parsed.origin !== req.origin) return "network-only";
  if (req.mode === "navigate" || parsed.pathname === "/" || parsed.pathname === "/index.html") {
    return "network-first";
  }
  if (parsed.pathname.startsWith("/assets/")) return "cache-first";
  return "stale-while-revalidate";
}

/** Old app caches to drop on activate (current name survives), including
 *  those from before the WindowVerse → SkyLetter rename. */
export function cachesToDelete(existing: readonly string[], current = SW_CACHE_NAME): string[] {
  return existing.filter((name) => (name.startsWith("skyletter-") || name.startsWith("windowverse-")) && name !== current);
}

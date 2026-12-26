import { test, type Page } from "@playwright/test";

// Keep renderer diagnostics separate. A skyline letter can lose WebGL2 to
// software rendering without ever having been a candidate for world space.
// Never copy raw errors (which can contain URLs) into the baseline.
function fallback(reason: string | null) {
  if (!reason) return null;
  if (reason.includes("software rasterizer")) return "software-rasterizer";
  if (reason.includes("需要 WebGL2") || reason === "WebGL2 is not available") return "no-webgl2";
  if (reason === "no floating-point render targets") return "no-float-targets";
  if (reason.startsWith("frames stayed slow")) return "slow-frames";
  return "other";
}

export async function recordBackend(backend: string, reason: string | null) {
  const result = { backend, world: fallback(reason) };
  await test.info().attach("u30a-backend.json", {
    body: JSON.stringify(result, null, 2), contentType: "application/json",
  });
  return result;
}

/** Read the recipient's last rendered frame, not the requested renderer. */
export async function readBackend(page: Page) {
  const raw = await page.evaluate(async () => {
    const load = (path: string) => import(/* @vite-ignore */ path);
    const world = await load("/src/engine/renderer/world/support.ts");
    const gl = await load("/src/engine/renderer/gl/glSupport.ts");
    return {
      backend: document.getElementById("stage")!.dataset.renderer,
      world: world.worldDisabledReason(), gl: gl.glDisabledReason(), available: gl.glEnvironment(),
    };
  });
  return {
    backend: raw.backend,
    world: raw.available ? fallback(raw.world) : "no-webgl2",
    gl: raw.available ? fallback(raw.gl) : "no-webgl2",
  };
}

// U26c bench guards: context recovery settles exactly once, and the GL
// object count belongs to the context, so a leaked resource stays visible.
import { describe, expect, it, vi } from "vitest";
import { loseAndRestore, trackGlObjects } from "../../experiments/u26c-bench/guards";

/** A canvas whose WEBGL_lose_context fires the real event pair. */
function fakeContext(restores = true) {
  const canvas = new EventTarget();
  const ext = {
    loseContext: vi.fn(() => canvas.dispatchEvent(new Event("webglcontextlost", { cancelable: true }))),
    restoreContext: vi.fn(() => { if (restores) canvas.dispatchEvent(new Event("webglcontextrestored")); }),
  };
  return { canvas, ext };
}

describe("loseAndRestore", () => {
  it("resolves after release and rebuild", async () => {
    const { canvas, ext } = fakeContext();
    const release = vi.fn(), rebuild = vi.fn();
    await expect(loseAndRestore(canvas, ext, release, rebuild)).resolves.toBeUndefined();
    expect(release).toHaveBeenCalledOnce();
    expect(rebuild).toHaveBeenCalledOnce();
  });

  it("rejects instead of hanging when the rebuild throws", async () => {
    const { canvas, ext } = fakeContext();
    const rebuild = vi.fn(() => { throw Error("incomplete framebuffer"); });
    await expect(loseAndRestore(canvas, ext, () => {}, rebuild, 5000)).rejects.toThrow(/rebuilding.*incomplete framebuffer/);
    // Settled and detached: a later restore no longer rebuilds.
    canvas.dispatchEvent(new Event("webglcontextrestored"));
    expect(rebuild).toHaveBeenCalledOnce();
  });

  it("rejects without restoring when the release throws", async () => {
    const { canvas, ext } = fakeContext();
    const rebuild = vi.fn();
    await expect(loseAndRestore(canvas, ext, () => { throw Error("boom"); }, rebuild)).rejects.toThrow(/releasing.*boom/);
    expect(ext.restoreContext).not.toHaveBeenCalled();
    expect(rebuild).not.toHaveBeenCalled();
  });

  it("times out when the context never comes back", async () => {
    const { canvas, ext } = fakeContext(false);
    await expect(loseAndRestore(canvas, ext, () => {}, () => {}, 300)).rejects.toThrow("timed out");
  });
});

describe("trackGlObjects", () => {
  class FakeGl {
    constructor(readonly canvas: object) {}
    createBuffer() { return {}; }
    deleteBuffer(_buffer: object | null) {}
    createTexture() { return {}; }
    deleteTexture(_texture: object | null) {}
  }

  it("counts objects alive on the tracked context and shows one left behind", () => {
    const mine = {}, other = {};
    const objects = trackGlObjects(FakeGl.prototype, (c) => (c as FakeGl).canvas === mine);
    try {
      const gl = new FakeGl(mine), elsewhere = new FakeGl(other);
      const kept = gl.createBuffer(), freed = gl.createBuffer(), texture = gl.createTexture();
      elsewhere.createBuffer();
      expect(objects.live()).toEqual({ Buffer: 2, Texture: 1 });
      // A disposed scene that forgets one buffer: the count stays above zero.
      gl.deleteBuffer(freed);
      gl.deleteTexture(texture);
      expect(objects.live()).toEqual({ Buffer: 1, Texture: 0 });
      expect(objects.total()).toBe(1);
      // Deleting twice, null or a foreign object never goes below zero.
      gl.deleteBuffer(freed);
      gl.deleteBuffer(null);
      gl.deleteBuffer({});
      gl.deleteBuffer(kept);
      expect(objects.total()).toBe(0);
    } finally {
      objects.restore();
    }
    const after = new FakeGl(mine);
    after.createBuffer();
    expect(objects.total()).toBe(0);
  });
});

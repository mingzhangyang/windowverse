// DOM-light helpers of the U26c bench, kept apart so unit tests can drive
// them with fakes (tests/unit/u26c-bench-guards.test.ts).

/** Lose and restore a WebGL context. `release` frees GPU handles while the
 *  context is lost, `rebuild` recreates them after the restore. Settles
 *  exactly once: resolves after a successful rebuild, rejects when either
 *  step throws or the restore does not arrive within `timeoutMs`. */
export function loseAndRestore(
  canvas: EventTarget,
  ext: { loseContext(): void; restoreContext(): void },
  release: () => void,
  rebuild: () => void,
  timeoutMs = 15000,
): Promise<void> {
  return new Promise((resolve, reject) => {
    let settled = false;
    const settle = (error: Error | null): void => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      canvas.removeEventListener("webglcontextlost", lost);
      canvas.removeEventListener("webglcontextrestored", restored);
      if (error) reject(error);
      else resolve();
    };
    const asError = (e: unknown): Error => e instanceof Error ? e : Error(String(e));
    const lost = (e: Event): void => {
      e.preventDefault();
      try {
        release();
      } catch (err) {
        settle(Error(`releasing resources after context loss failed: ${asError(err).message}`));
        return;
      }
      setTimeout(() => ext.restoreContext(), 100);
    };
    const restored = (): void => {
      try {
        rebuild();
        settle(null);
      } catch (err) {
        settle(Error(`rebuilding after context restore failed: ${asError(err).message}`));
      }
    };
    const timer = setTimeout(() => settle(Error("context restore timed out")), timeoutMs);
    canvas.addEventListener("webglcontextlost", lost);
    canvas.addEventListener("webglcontextrestored", restored);
    ext.loseContext();
  });
}

const KINDS = ["Buffer", "Texture", "Framebuffer", "Renderbuffer", "Program", "Shader", "VertexArray", "Query", "Sampler"] as const;
export type GlObjectCounts = Partial<Record<(typeof KINDS)[number], number>>;

/** Count GL objects that are alive (created and not yet deleted) on the
 *  contexts `owns` accepts, by wrapping create* / delete* on `proto`
 *  (WebGL2RenderingContext.prototype in the page). Counts belong to the
 *  context, not to one renderer, so a resource a disposed scene left behind
 *  stays visible to the next scene's reading. */
export function trackGlObjects(proto: object, owns: (context: unknown) => boolean): { live(): GlObjectCounts; total(): number; restore(): void } {
  const target = proto as Record<string, unknown>;
  const counts: GlObjectCounts = {};
  const alive = new WeakSet<object>();
  const undo: (() => void)[] = [];
  for (const kind of KINDS) {
    const create = target[`create${kind}`], remove = target[`delete${kind}`];
    if (typeof create !== "function" || typeof remove !== "function") continue;
    counts[kind] = 0;
    target[`create${kind}`] = function (this: unknown, ...args: unknown[]) {
      const object: unknown = create.apply(this, args);
      if (object && typeof object === "object" && owns(this)) {
        alive.add(object);
        counts[kind]!++;
      }
      return object;
    };
    target[`delete${kind}`] = function (this: unknown, object: unknown, ...args: unknown[]) {
      if (object && typeof object === "object" && alive.has(object)) {
        alive.delete(object);
        counts[kind]!--;
      }
      return remove.call(this, object, ...args);
    };
    undo.push(() => { target[`create${kind}`] = create; target[`delete${kind}`] = remove; });
  }
  return {
    live: () => ({ ...counts }),
    total: () => Object.values(counts).reduce((a, b) => a + b, 0),
    restore: () => { while (undo.length) undo.pop()!(); },
  };
}

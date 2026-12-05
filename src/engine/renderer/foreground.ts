// U12 · Near shore. A quiet, believable foreground instead of loose black
// boxes: a stone quay (coping, block joints) along the bottom edge, an iron
// railing, lamp posts with a small halo, and — only beside the message,
// never in front of it — a tree or a low boathouse roof at the frame edges.
//
// planForeground is a pure function of (seed, shapes, frame size, text
// span): the renderer bakes the plan into a cached layer once, so the near
// shore costs one blit per frame. All sizes are fractions of the frame
// height H, so the composition holds from a 384px cover to a 4K export.
import { mulberry32 } from "../city/city";

export interface ForegroundRect { x: number; y: number; w: number; h: number; bottom: number }
export interface ForegroundLamp { x: number; top: number; arm: -1 | 1 }
export interface ForegroundTree { x: number; trunkTop: number; puffs: [number, number, number][] }
export interface ForegroundShed { x: number; w: number; wallTop: number; ridge: number; ridgeX: number; window: [number, number, number, number] | null }
export interface ForegroundPlan {
  /** where the opaque quay begins (everything below is solid land) */
  shoreTop: number;
  /** highest screen y any foreground part reaches */
  top: number;
  railTop: number;
  posts: number[];
  /** parapet blocks: the city's foreground shapes, base exactly at H */
  blocks: ForegroundRect[];
  /** the blocks that rise above the coping (shorter ones are hidden in the
   *  quay: they are neither drawn nor interrupt the railing) */
  parapets: ForegroundRect[];
  joints: number[];
  lamps: ForegroundLamp[];
  trees: ForegroundTree[];
  sheds: ForegroundShed[];
  /** x-range kept clear of tall parts (the message and its reflection) */
  keepClear: { min: number; max: number };
}

export function planForeground(
  seed: number,
  blocks: ForegroundRect[],
  W: number,
  H: number,
  textSpan: { min: number; max: number } | null,
  minimal: boolean,
): ForegroundPlan {
  const rand = mulberry32(`${seed}|u12-foreground|${Math.round((W / H) * 100)}`);
  // Unchanged M3 geometry: the quay meets the tallest parapet block.
  const shoreTop = blocks.length ? Math.min(...blocks.map((r) => r.y)) + H * 0.008 : H * 0.964;
  const railTop = shoreTop - H * 0.017;
  const parapets = blocks.filter((b) => b.y < shoreTop);
  const margin = H * 0.045;
  const span = textSpan ?? { min: W * 0.3, max: W * 0.7 };
  const keepClear = { min: span.min - margin, max: span.max + margin };
  const ext = Math.max(40, W * 0.08);
  let top = railTop;

  // railing posts, skipping the solid parapet blocks
  const posts: number[] = [];
  const pitch = Math.max(3, H * 0.024);
  for (let x = -ext + rand() * pitch; x < W + ext; x += pitch) {
    if (parapets.some((b) => x > b.x - pitch * 0.3 && x < b.x + b.w + pitch * 0.3)) continue;
    posts.push(x);
  }
  // quay face joints (staggered stone blocks)
  const joints: number[] = [];
  const course = Math.max(6, H * 0.055);
  for (let x = -ext + rand() * course; x < W + ext; x += course * (0.8 + rand() * 0.4)) joints.push(x);

  const lamps: ForegroundLamp[] = [];
  const trees: ForegroundTree[] = [];
  const sheds: ForegroundShed[] = [];
  if (!minimal) {
    const lampTop = shoreTop - H * 0.088;
    const spacing = H * 0.3;
    for (let x = -ext * 0.5 + rand() * spacing; x < W + ext * 0.5; x += spacing) {
      if (x > keepClear.min - H * 0.03 && x < keepClear.max + H * 0.03) continue;
      lamps.push({ x, top: lampTop, arm: x < (span.min + span.max) / 2 ? 1 : -1 });
    }
    if (lamps.length) top = Math.min(top, lampTop - H * 0.03);
    // one tree on one side, a low boathouse on the other (seeded)
    const left = keepClear.min;
    const right = W - keepClear.max;
    const treeLeft = rand() < 0.5;
    const placeTree = (space: number, fromLeft: boolean) => {
      if (space < H * 0.08) return;
      const r = Math.min(H * 0.046, space * 0.3);
      const cx = fromLeft ? Math.min(space - r * 1.5, r * 0.9 + space * 0.18) : W - Math.min(space - r * 1.5, r * 0.9 + space * 0.18);
      const trunkTop = shoreTop - H * 0.03;
      const cy = trunkTop - r * 0.9;
      // A loose crown of small leaf clusters: denser and larger inside,
      // smaller and ragged at the rim, slightly flattened at the base.
      const puffs: [number, number, number][] = [[cx, cy, r * 0.62]];
      const n = 22;
      for (let i = 0; i < n; i++) {
        const a = rand() * Math.PI * 2;
        const d = Math.sqrt(rand()) * r * 0.8;
        const py = cy + Math.sin(a) * d * 0.78;
        puffs.push([cx + Math.cos(a) * d * 1.12, Math.min(py, cy + r * 0.45), r * (0.24 + (1 - d / r) * 0.24 + rand() * 0.08)]);
      }
      for (const [, py, pr] of puffs) top = Math.min(top, py - pr);
      trees.push({ x: cx, trunkTop, puffs });
    };
    const placeShed = (space: number, fromLeft: boolean) => {
      if (space < H * 0.1) return;
      const w = Math.min(space * 0.8, H * 0.2) + ext;
      const x = fromLeft ? -ext : W + ext - w;
      const wallTop = shoreTop - H * 0.038;
      const ridge = wallTop - H * 0.03;
      const ridgeX = x + w * (fromLeft ? 0.66 : 0.34);
      const ww = Math.max(1, H * 0.005);
      const window: ForegroundShed["window"] = rand() < 0.8
        ? [ridgeX + (fromLeft ? -1 : 1) * H * 0.03 - ww / 2, wallTop + H * 0.012, ww, ww * 1.5]
        : null;
      top = Math.min(top, ridge);
      sheds.push({ x, w, wallTop, ridge, ridgeX, window });
    };
    if (treeLeft) { placeTree(left, true); placeShed(right, false); }
    else { placeShed(left, true); placeTree(right, false); }
  }
  return { shoreTop, top, railTop, posts, blocks, parapets, joints, lamps, trees, sheds, keepClear };
}

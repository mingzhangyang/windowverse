// DOM-independent selection of the U26c benchmark matrix.
/** `webglQuay` is production WebGL2 on the U27 鎏金水岸 blueprint city,
 *  the same city U26e (`quay`) builds; the other four paths keep the
 *  default layout of the original U26c comparison. `world` is U26f, the
 *  world-space city built from the same blueprint, measured against the
 *  same `webglQuay` reference. */
export type PathId = "canvas" | "webgl" | "layers" | "three" | "webglQuay" | "quay" | "world";
export type Shot = "fixed" | "motion";
export type SizeId = "720p" | "native";
export type CostKey = "msaa" | "hdr" | "mirror" | "sky" | "mips";
export type QuayCostKey = "rooms" | "glass" | "water" | "bloom" | "sky";
export type Variant = { id: string; label: string; costs: Partial<Record<CostKey | QuayCostKey, boolean>> };
/** U26d · Three.js, `?cost=1`. */
export const VARIANTS: readonly Variant[] = [
  { id: "full", label: "完整", costs: {} },
  { id: "no-msaa", label: "无多重采样", costs: { msaa: false } },
  { id: "no-hdr", label: "无 HDR", costs: { hdr: false } },
  { id: "no-mirror", label: "无倒影", costs: { mirror: false } },
  { id: "no-sky", label: "无天空", costs: { sky: false } },
  { id: "no-mips", label: "无缩略图层", costs: { mips: false } },
  { id: "floor", label: "全部关闭", costs: { msaa: false, hdr: false, mirror: false, sky: false, mips: false } },
  { id: "full-again", label: "完整（复测）", costs: {} },
];
/** U26e · 鎏金水岸, `?cost=quay`. */
export const QUAY_VARIANTS: readonly Variant[] = [
  { id: "full", label: "完整", costs: {} },
  { id: "no-rooms", label: "无室内进深", costs: { rooms: false } },
  { id: "no-glass", label: "无玻璃反光", costs: { glass: false } },
  { id: "no-water", label: "无水面反射", costs: { water: false } },
  { id: "no-bloom", label: "无光晕", costs: { bloom: false } },
  { id: "no-sky", label: "无天空", costs: { sky: false } },
  { id: "floor", label: "全部关闭", costs: { rooms: false, glass: false, water: false, bloom: false, sky: false } },
  { id: "full-again", label: "完整（复测）", costs: {} },
];
/** U26f · 世界城市, `?cost=world`: the same switches as U26e, so the two
 *  splits line up row by row. */
export const WORLD_VARIANTS: readonly Variant[] = QUAY_VARIANTS;
export const PATHS: readonly PathId[] = ["canvas", "webgl", "layers", "three", "webglQuay", "quay", "world"];
const SHOTS: readonly Shot[] = ["fixed", "motion"];
const SIZES: readonly SizeId[] = ["720p", "native"];
export function createBenchPlan(params: URLSearchParams) {
  const cost = params.get("cost");
  const costPath = cost === "1" || cost === "three" ? "three" as const
    : cost === "quay" ? "quay" as const : cost === "world" ? "world" as const : null;
  const mode = costPath ? "cost" as const : "devices" as const;
  const pick = <T extends string>(key: string, all: readonly T[]): T[] => {
    const want = params.get(key)?.split(",");
    return want ? all.filter((x) => want.includes(x)) : [...all];
  };
  const paths = mode === "cost" ? [] : pick("paths", PATHS);
  const sizes: SizeId[] = mode === "cost" && !params.has("sizes") ? ["native"] : pick("sizes", SIZES);
  const cells: { path: PathId; variant?: Variant }[] = costPath === "three"
    ? [{ path: "webgl" }, ...VARIANTS.map((variant) => ({ path: "three" as const, variant }))]
    : costPath === "quay"
      ? [{ path: "webglQuay" }, ...QUAY_VARIANTS.map((variant) => ({ path: "quay" as const, variant }))]
      : costPath === "world"
        ? [{ path: "webglQuay" }, ...WORLD_VARIANTS.map((variant) => ({ path: "world" as const, variant }))]
        : paths.map((path) => ({ path }));
  return { mode, costPath, paths, sizes, shots: pick("shots", SHOTS), cells };
}

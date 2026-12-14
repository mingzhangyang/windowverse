// DOM-independent selection of the U26c benchmark matrix.
export type PathId = "canvas" | "webgl" | "layers" | "three";
export type Shot = "fixed" | "motion";
export type SizeId = "720p" | "native";
export type CostKey = "msaa" | "hdr" | "mirror" | "sky" | "mips";
type Variant = { id: string; label: string; costs: Partial<Record<CostKey, boolean>> };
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
const PATHS: readonly PathId[] = ["canvas", "webgl", "layers", "three"];
const SHOTS: readonly Shot[] = ["fixed", "motion"];
const SIZES: readonly SizeId[] = ["720p", "native"];
export function createBenchPlan(params: URLSearchParams) {
  const mode = params.get("cost") === "1" ? "cost" as const : "devices" as const;
  const pick = <T extends string>(key: string, all: readonly T[]): T[] => {
    const want = params.get(key)?.split(",");
    return want ? all.filter((x) => want.includes(x)) : [...all];
  };
  const paths = mode === "cost" ? [] : pick("paths", PATHS);
  const sizes: SizeId[] = mode === "cost" && !params.has("sizes") ? ["native"] : pick("sizes", SIZES);
  const cells: { path: PathId; variant?: Variant }[] = mode === "cost"
    ? [{ path: "webgl" }, ...VARIANTS.map((variant) => ({ path: "three" as const, variant }))]
    : paths.map((path) => ({ path }));
  return { mode, paths, sizes, shots: pick("shots", SHOTS), cells };
}

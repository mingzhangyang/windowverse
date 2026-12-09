// All five matrix sizes accepted by validateShowConfig.
export const SWEEP_LAYOUTS = ["single-tower", "twin-towers", "continuous-group", "skyline"];
export const SWEEPS = {
  default: { texts: ["我想你了", "生日快乐呀", "LOVE", "520"], seeds: 40, sizes: [16], spacings: [2] },
  expanded: { texts: ["我好想你呀", "HELLO", "1314520", "晚安♡★"], seeds: 12, sizes: [8, 16, 24, 32, 48], spacings: [0, 1, 2, 4] },
};
export const sweepSeedCount = (spec, quick) => quick ? Math.min(3, spec.seeds) : spec.seeds;
export function sweepCells(spec) {
  return spec.sizes.flatMap((size) => spec.spacings.map((spacing) => `${size}x${spacing}`));
}
export function expectedSweepConfigs(spec, aspects, quick, only) {
  const cells = sweepCells(spec);
  if (only !== undefined && !cells.includes(only)) throw Error("unknown sweep cell " + only);
  return (only === undefined ? cells.length : 1) * sweepSeedCount(spec, quick) * SWEEP_LAYOUTS.length * aspects * spec.texts.length;
}
export function sweepHasFailures(tally, expected, rowCount) {
  return !Number.isSafeInteger(expected) || expected <= 0 || tally.expected !== expected ||
    tally.attempted !== expected || rowCount !== expected || tally.configs !== expected ||
    tally.loadErrors !== 0 || tally.headSplitGlyphs !== 0 || tally.incompleteHead !== 0;
}

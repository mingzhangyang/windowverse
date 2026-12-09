import test from "node:test";
import assert from "node:assert/strict";
import { SWEEPS, sweepCells, expectedSweepConfigs, sweepHasFailures } from "../scripts/u16-sweep-spec.mjs";

test("sweep plans cover every supported size and spacing, including quick and single-cell runs", () => {
  assert.deepEqual(SWEEPS.expanded.sizes, [8, 16, 24, 32, 48]);
  assert.equal(new Set(sweepCells(SWEEPS.expanded)).size, 20);
  assert.equal(expectedSweepConfigs(SWEEPS.default, 4, false), 2560);
  assert.equal(expectedSweepConfigs(SWEEPS.expanded, 4, false), 15360);
  assert.equal(expectedSweepConfigs(SWEEPS.default, 4, true), 192);
  assert.equal(expectedSweepConfigs(SWEEPS.expanded, 4, true), 3840);
  assert.equal(expectedSweepConfigs(SWEEPS.expanded, 4, false, "8x0"), 768);
  assert.throws(() => expectedSweepConfigs(SWEEPS.expanded, 4, false, "12x0"), /unknown sweep cell/);
});

test("missing, failed or incomplete evidence cannot pass a sweep", () => {
  const n = 15360;
  const valid = { expected: n, attempted: n, configs: n, loadErrors: 0, headSplitGlyphs: 0, incompleteHead: 0 };
  assert.equal(sweepHasFailures(valid, n, n), false);
  for (const change of [{ expected: 9216 }, { attempted: 9216 }, { configs: 9216 }, { loadErrors: 6144 }, { headSplitGlyphs: 1 }, { incompleteHead: 1 }, { expected: undefined }]) {
    assert.equal(sweepHasFailures({ ...valid, ...change }, n, n), true);
  }
  assert.equal(sweepHasFailures(valid, n, n - 1), true);
  assert.equal(sweepHasFailures(valid, 0, 0), true);
});

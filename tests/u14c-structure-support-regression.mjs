import test from "node:test";
import assert from "node:assert/strict";
import { strongAlphaSupportChanged } from "../scripts/u14c-structure-support.mjs";

const alphas = [0, 1, 4, 5, 255];
// Rows are baseline alpha, columns candidate alpha, in the above order.
const expected = [
  [false, false, false, true, true],
  [false, false, false, true, true],
  [false, false, false, true, true],
  [true, true, true, false, false],
  [true, true, true, false, false],
];
for (const [i, before] of alphas.entries()) {
  for (const [j, after] of alphas.entries()) {
    test(`strong alpha support: ${before} -> ${after}`, () => {
      assert.equal(strongAlphaSupportChanged(before, after), expected[i][j]);
    });
  }
}

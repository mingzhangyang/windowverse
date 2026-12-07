import test from "node:test";
import assert from "node:assert/strict";
import { strongAlphaSupportChanged } from "../scripts/u14c-structure-support.mjs";

const alphas = [0, 1, 2, 3, 4, 5, 6, 7, 255];
// Rows are baseline alpha, columns candidate alpha, in the above order.
// Only a strong-mask crossing larger than two alpha steps is a change.
const expected = [
  [false, false, false, false, false, true, true, true, true],
  [false, false, false, false, false, true, true, true, true],
  [false, false, false, false, false, true, true, true, true],
  [false, false, false, false, false, false, true, true, true],
  [false, false, false, false, false, false, false, true, true],
  [true, true, true, false, false, false, false, false, false],
  [true, true, true, true, false, false, false, false, false],
  [true, true, true, true, true, false, false, false, false],
  [true, true, true, true, true, false, false, false, false],
];
for (const [i, before] of alphas.entries()) {
  for (const [j, after] of alphas.entries()) {
    test(`strong alpha support: ${before} -> ${after}`, () => {
      assert.equal(strongAlphaSupportChanged(before, after), expected[i][j]);
    });
  }
}

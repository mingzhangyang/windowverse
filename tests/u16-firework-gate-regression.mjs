import test from "node:test";
import assert from "node:assert/strict";
import { FIREWORK_LIMITS, fireworkSummary } from "../scripts/u16-firework-gates.mjs";

const measured = (over = {}) => ({
  status: "measured", flashesPerSecond: 1, flashStarts: 0, rocketFrames: 0, maxTileStepOutsideFlash: 0.015,
  registration: { status: "registered", dots: 510, maxError: 0, minInk: 0.9, maxInk: 1 },
  clearance: { topPx: 24.7, roofPx: 15.5, sidePx: 47.6 },
  ...over,
});
// 48 films as in the acceptance matrix: 6 themes x 4 aspects x normal/reduced.
const films = (head = () => ({})) => ["a", "b", "c", "d", "e", "f"].flatMap((theme) => ["16:9", "9:16", "1:1", "4:5"].flatMap((aspect) =>
  [false, true].map((lowMotion) => ({ theme, aspect, lowMotion,
    // The entry misses U16c (registration error 0.088, ink 0.72): reported, never a failure.
    base: measured({ registration: { status: "registered", dots: 510, maxError: 0.088, minInk: 0.72, maxInk: 1 } }),
    head: measured({ ...(lowMotion ? { clearance: null } : { flashStarts: 1 }), ...head({ theme, aspect, lowMotion }) }) }))));
const statuses = (s) => s.failures.map((f) => f.status).sort();

test("clean HEAD evidence passes and the entry's U16c misses are not failures", () => {
  const s = fireworkSummary(films());
  assert.deepEqual(s.failures, []);
  assert.equal(s.perSide.head.measured.of, 48);
  assert.equal(s.perSide.base.registration.maxError, 0.088);
  assert.equal(s.perSide.head.maxTileStepOutsideFlash.verdict, "manual review");
});

test("the reviewer's synthetic case fails: 4 flashes/s, a reduced-motion rocket frame, registration error 0.2", () => {
  const s = fireworkSummary(films(({ theme, aspect, lowMotion }) => theme === "a" && aspect === "16:9"
    ? (lowMotion ? { rocketFrames: 1 } : { flashesPerSecond: 4, registration: { status: "registered", dots: 510, maxError: 0.2, minInk: 0.9, maxInk: 1 } })
    : {}));
  assert.deepEqual(statuses(s), ["flash-rate-exceeded", "reduced-motion-rocket", "registration-error"]);
  assert.ok(s.failures.every((f) => f.side === "head"));
});

test("each documented limit has its own failure reason", () => {
  const one = (over, lowMotion = false) => statuses(fireworkSummary(films((f) => f.theme === "a" && f.aspect === "1:1" && f.lowMotion === lowMotion ? over : {})));
  assert.deepEqual(one({ flashesPerSecond: FIREWORK_LIMITS.maxFlashesPerSecond }), []);
  assert.deepEqual(one({ flashesPerSecond: 3.5 }, true), ["flash-rate-exceeded"]);
  assert.deepEqual(one({ flashStarts: 1 }, true), ["reduced-motion-flash"]);
  assert.deepEqual(one({ rocketFrames: 2 }, true), ["reduced-motion-rocket"]);
  assert.deepEqual(one({ registration: { status: "registered", dots: 510, maxError: 1e-3, minInk: 0.9, maxInk: 1 } }), ["registration-error"]);
  assert.deepEqual(one({ registration: { status: "registered", dots: 510, maxError: 0, minInk: 0.85, maxInk: 1 } }), ["hold-ink-out-of-range"]);
  assert.deepEqual(one({ registration: { status: "registered", dots: 510, maxError: 0, minInk: 0.9, maxInk: 1.2 } }), ["hold-ink-out-of-range"]);
  assert.deepEqual(one({ clearance: { topPx: -1, roofPx: 15, sidePx: 40 } }), ["clearance-violated"]);
  assert.deepEqual(one({ clearance: { topPx: 20, roofPx: 0, sidePx: 40 } }), ["clearance-violated"]);
  assert.deepEqual(one({ clearance: null }), ["clearance-missing"]);
  assert.deepEqual(one({ flashesPerSecond: undefined }), ["flash-rate-exceeded"]);
  // Inapplicable (paginated) holds are not registration-checked, and not counted as registered.
  const pag = fireworkSummary(films((f) => f.theme === "a" ? { registration: { status: "inapplicable-paginated", pages: 2 } } : {}));
  assert.deepEqual(pag.failures, []);
  assert.equal(pag.perSide.head.registration.registeredFilms, 40);
});

test("missing films and count mismatches remain failures", () => {
  const s = fireworkSummary(films((f) => f.theme === "b" && f.aspect === "4:5" ? (f.lowMotion ? { status: "missing-firework-unit" } : { registration: { status: "failed-count-mismatch", dots: 510, sparks: 509 } }) : {}));
  assert.deepEqual(statuses(s), ["failed-count-mismatch", "missing-firework-unit"]);
});

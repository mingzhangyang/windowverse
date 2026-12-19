import test from "node:test";
import assert from "node:assert/strict";
import { pollTimerQueries } from "../src/engine/renderer/gl/timerQueries.ts";
import { guardRun } from "../experiments/u26c-bench/runValidity.ts";

function fakeGl() {
  return {
    QUERY_RESULT_AVAILABLE: 1, QUERY_RESULT: 2, disjoint: false,
    deleted: [], read: [],
    getParameter() { return this.disjoint; },
    getQueryParameter(q, p) {
      if (p === this.QUERY_RESULT_AVAILABLE) return q.ready;
      this.read.push(q);
      return q.ns;
    },
    deleteQuery(q) { this.deleted.push(q); },
  };
}
const timer = { GPU_DISJOINT_EXT: 3 };

test("disjoint deletes even unavailable queries and resets cached time", () => {
  const gl = fakeGl();
  const pending = { ready: false, ns: 90000000 }, ready = { ready: true, ns: 60000000 };
  const queue = [pending, ready];
  assert.deepEqual(pollTimerQueries(gl, timer, queue, 42), { ms: 42, disjoint: false });
  gl.disjoint = true;
  assert.deepEqual(pollTimerQueries(gl, timer, queue, 42), { ms: null, disjoint: true });
  assert.deepEqual(queue, []);
  assert.deepEqual(gl.deleted, [pending, ready]);
  assert.deepEqual(gl.read, []);
  pending.ready = true;
  gl.disjoint = false;
  const fresh = { ready: true, ns: 7000000 };
  queue.push(fresh);
  assert.deepEqual(pollTimerQueries(gl, timer, queue, null), { ms: 7, disjoint: false });
  assert.deepEqual(gl.read, [fresh]);
});

test("a shared-context scene discards queries from an earlier disjoint epoch", () => {
  const gl = fakeGl(), old = { ready: true, ns: 80000000 }, queue = [old];
  assert.deepEqual(pollTimerQueries(gl, timer, queue, 30, true), { ms: null, disjoint: false });
  assert.deepEqual(queue, []);
  assert.deepEqual(gl.deleted, [old]);
  assert.deepEqual(gl.read, []);
});

function fakeSubject() {
  const s = {
    canvas: new EventTarget(), lost: false, epoch: 0, label: "webgl2",
    gl: { isContextLost: () => s.lost },
    backend: () => s.label, gpuEpoch: () => s.epoch,
  };
  return s;
}

test("context loss during warm-up or measurement rejects the cell immediately", () => {
  const s = fakeSubject(), guard = guardRun(s, null);
  try {
    guard.draw(() => {});
    assert.throws(() => guard.draw(() => { s.lost = true; }), /context lost/);
  } finally { guard.dispose(); }
});

test("a loss event remains fatal after restore between frames", () => {
  const s = fakeSubject(), guard = guardRun(s, null);
  try {
    s.canvas.dispatchEvent(new Event("webglcontextlost"));
    s.canvas.dispatchEvent(new Event("webglcontextrestored"));
    assert.throws(() => guard.draw(() => assert.fail("must not draw")), /context lost/);
  } finally { guard.dispose(); }
  const next = guardRun(s, null);
  try { next.draw(() => {}); } finally { next.dispose(); }
});

test("the cost-mode reference's still must use the measured backend", () => {
  const s = fakeSubject(), guard = guardRun(s, "webgl2");
  try {
    guard.draw(() => {});
    assert.throws(() => guard.draw(() => { s.label = "canvas2d"; }), /Renderer fallback/);
  } finally { guard.dispose(); }
});

test("a disjoint observed during warm-up, measurement or still rejects the cell", () => {
  const s = fakeSubject(), guard = guardRun(s, "webgl2");
  try {
    guard.draw(() => {});
    assert.throws(() => guard.draw(() => { s.epoch++; }), /GPU timer disjoint/);
  } finally { guard.dispose(); }
});

test("the production offscreen context can report a loss independently of the stage canvas", () => {
  const s = fakeSubject();
  s.contextLost = () => true;
  const guard = guardRun(s, "webgl2");
  try { assert.throws(() => guard.draw(() => assert.fail("must not draw")), /context lost/); }
  finally { guard.dispose(); }
});

// A timer flag can become true after the last frame's initial timer poll.
// The guard must actively poll again, even when no further draw is planned.
function lateDisjointSubject() {
  const s = fakeSubject(), gl = fakeGl();
  const pending = { ready: false, ns: 50000000 }, queue = [pending];
  let ms = 12, polls = 0;
  s.pollGpuTiming = () => {
    polls++;
    const result = pollTimerQueries(gl, timer, queue, ms);
    ms = result.ms;
    if (result.disjoint) s.epoch++;
  };
  return { s, gl, queue, pending, ms: () => ms, polls: () => polls };
}

test("final validity poll rejects a disjoint raised after the last no-still draw", () => {
  const { s, gl, queue, pending, ms, polls } = lateDisjointSubject();
  const guard = guardRun(s, null);
  try {
    guard.draw(() => { s.pollGpuTiming(); gl.disjoint = true; });
    assert.equal(s.epoch, 0); // The per-draw check has not observed the raw flag.
    assert.equal(polls(), 1);
    assert.throws(() => guard.finish(), /GPU timer disjoint/);
    assert.equal(polls(), 2);
    assert.equal(ms(), null);
    assert.deepEqual(queue, []);
    assert.deepEqual(gl.deleted, [pending]);
  } finally { guard.dispose(); }
});

test("final validity poll rejects disjoint during still readback before publication", () => {
  const { s, gl, queue, ms } = lateDisjointSubject();
  const guard = guardRun(s, "webgl2");
  let published = false;
  try {
    guard.draw(() => s.pollGpuTiming());
    gl.disjoint = true; // Simulate GPU work during canvas pixel readback.
    assert.throws(() => { guard.finish(); published = true; }, /GPU timer disjoint/);
    assert.equal(published, false);
    assert.equal(ms(), null);
    assert.deepEqual(queue, []);
  } finally { guard.dispose(); }
});

test("a clean final poll accepts a cell without waiting for pending queries", () => {
  const { s, queue, polls } = lateDisjointSubject();
  const guard = guardRun(s, "webgl2");
  try {
    guard.draw(() => s.pollGpuTiming());
    assert.doesNotThrow(() => guard.finish());
    assert.equal(polls(), 2);
    assert.equal(queue.length, 1);
  } finally { guard.dispose(); }
});

test("cost=quay splits U26e against production on the same blueprint city", async () => {
  const { createBenchPlan, QUAY_VARIANTS } = await import("../experiments/u26c-bench/plan.ts");
  const plan = createBenchPlan(new URLSearchParams("cost=quay"));
  assert.equal(plan.mode, "cost");
  assert.equal(plan.costPath, "quay");
  assert.deepEqual(plan.sizes, ["native"]);
  assert.deepEqual(plan.cells.map((c) => c.path), ["webglQuay", ...QUAY_VARIANTS.map(() => "quay")]);
  assert.deepEqual(plan.cells.slice(1).map((c) => c.variant.id), QUAY_VARIANTS.map((v) => v.id));
  const floor = QUAY_VARIANTS.find((v) => v.id === "floor");
  assert.deepEqual(Object.keys(floor.costs).sort(), ["bloom", "glass", "rooms", "sky", "water"]);
  // The historical U26d split keeps its query and cells.
  for (const q of ["cost=1", "cost=three"]) {
    const old = createBenchPlan(new URLSearchParams(q));
    assert.equal(old.costPath, "three");
    assert.deepEqual([...new Set(old.cells.map((c) => c.path))], ["webgl", "three"]);
  }
  // Device mode now carries U26e and its reference; paths= still selects.
  assert.deepEqual(createBenchPlan(new URLSearchParams("")).paths, ["canvas", "webgl", "layers", "three", "webglQuay", "quay"]);
  assert.deepEqual(createBenchPlan(new URLSearchParams("paths=quay,webglQuay")).paths, ["webglQuay", "quay"]);
});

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

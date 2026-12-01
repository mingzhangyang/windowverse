import { describe, expect, it } from "vitest";
import { ShowRecorder, type MediaRecorderLike } from "../../src/app/recorder";

class DeferredRecorder implements MediaRecorderLike {
  state = "inactive";
  mimeType = "video/webm";
  ondataavailable: ((event: { data: Blob }) => void) | null = null;
  onstop: (() => void) | null = null;
  onerror: ((event: unknown) => void) | null = null;
  failStart = false;
  failStop = false;
  start() { if (this.failStart) throw new Error("start"); this.state = "recording"; }
  stop() { if (this.failStop) throw new Error("stop"); this.state = "inactive"; }
}

function harness(mode = "ok") {
  const native = new DeferredRecorder();
  native.failStart = mode === "start";
  native.failStop = mode === "stop";
  const result = { stopped: 0, errors: 0, videos: 0 };
  const recorder = new ShowRecorder({
    getStream: () => ({ getTracks: () => [{ stop: () => { result.stopped++; } }] }),
    createRecorder: () => { if (mode === "create") throw new Error("create"); return native; },
    isTypeSupported: () => true,
    onError: () => { result.errors++; },
    onFinalize: () => { result.videos++; },
  });
  return { native, recorder, result };
}

describe("recording terminal paths", () => {
  it("discards finalizing recording and ignores late stop/data/error after reopening", () => {
    const old = harness();
    old.recorder.start();
    const lateStop = old.native.onstop!;
    const lateData = old.native.ondataavailable!;
    const lateError = old.native.onerror!;
    old.recorder.stop();
    expect(old.recorder.state).toBe("finalizing");
    expect(old.recorder.cancel()).toBe(true);
    const next = harness();
    next.recorder.start();
    lateData({ data: new Blob(["old"]) }); lateStop(); lateError(new Error("old"));
    expect(old.result).toEqual({ stopped: 1, errors: 0, videos: 0 });
    expect(next.recorder.state).toBe("recording");
    next.native.ondataavailable!({ data: new Blob(["new"]) });
    next.recorder.stop(); next.native.onstop!();
    expect(next.result).toEqual({ stopped: 1, errors: 0, videos: 1 });
  });
  it("zero-byte stop publishes one error and permits retry", () => {
    const { recorder, native, result } = harness();
    recorder.start(); const stop = native.onstop!;
    native.ondataavailable!({ data: new Blob([]) });
    recorder.stop(); stop(); stop();
    expect(result).toEqual({ stopped: 1, errors: 1, videos: 0 });
    expect(recorder.state).toBe("idle"); expect(recorder.start()).toBe(true);
    recorder.cancel(); expect(result.stopped).toBe(2);
  });
  for (const mode of ["create", "start", "stop", "error", "cancel"]) {
    it(`releases capture tracks exactly once on ${mode}`, () => {
      const { recorder, native, result } = harness(mode);
      recorder.start();
      if (mode === "stop") recorder.stop();
      if (mode === "error") { const error = native.onerror!; error(new Error("native")); error(new Error("late")); }
      if (mode === "cancel") recorder.cancel();
      expect(recorder.state).toBe("idle");
      expect(result).toEqual({ stopped: 1, errors: mode === "cancel" ? 0 : 1, videos: 0 });
    });
  }
});

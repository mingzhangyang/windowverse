// M6 tests (§13/§14/PWA): deterministic frame export, the recorder state
// machine with fakes, the initial-quality heuristic, and service-worker
// routing logic (+ a drift pin between swLogic and public/sw.js).
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { createCanvas } from "@napi-rs/canvas";
import { setCanvasFactory } from "../../src/engine/renderer/canvasFactory";
import { CityLightEngineImpl } from "../../src/engine/engine";
import { createDefaultShowConfig } from "../../src/engine/config/showConfig";
import { QualityScaler } from "../../src/engine/renderer/renderer";
import {
  exportFileName,
  renderFrameExportCanvas,
} from "../../src/app/frameExport";
import {
  ShowRecorder,
  fileExtensionForMime,
  pickMimeType,
  type MediaRecorderLike,
} from "../../src/app/recorder";
import { initialQualityLevel } from "../../src/app/editorState";
import {
  SW_CACHE_NAME,
  SW_PRECACHE,
  SW_VERSION,
  cachesToDelete,
  routeRequest,
} from "../../src/app/swLogic";

setCanvasFactory((w, h) => createCanvas(w, h));

// ---------------------------------------------------------------------------
// Frame export (§14): offscreen deterministic render, not a screenshot.
// ---------------------------------------------------------------------------

function samplePixels(canvas: { width: number; height: number; getContext: (t: "2d") => any }, step = 613): number[] {
  const ctx = canvas.getContext("2d");
  const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const out: number[] = [];
  for (let i = 0; i < img.data.length; i += 4 * step) out.push(img.data[i]!, img.data[i + 1]!, img.data[i + 2]!);
  return out;
}

describe("M6 frame export", () => {
  it("exported frame pixels equal a direct renderAt at the same time (sampled)", async () => {
    const cfg = { ...createDefaultShowConfig(), seed: 42 };
    const direct = createCanvas(640, 360);
    const engine = new CityLightEngineImpl(direct as never);
    await engine.load(cfg);
    engine.renderAt(1600);
    const expected = samplePixels(direct as never);
    engine.destroy();

    const exported = await renderFrameExportCanvas(cfg, 1600, 640, 360, 1);
    expect(exported.width).toBe(640);
    expect(exported.height).toBe(360);
    expect(samplePixels(exported as never)).toEqual(expected);
  });

  it("×2 export doubles both dimensions", async () => {
    const cfg = { ...createDefaultShowConfig(), seed: 42 };
    const exported = await renderFrameExportCanvas(cfg, 1600, 640, 360, 2);
    expect(exported.width).toBe(1280);
    expect(exported.height).toBe(720);
  });

  it("file names are sanitized and carry text + theme", () => {
    expect(exportFileName("我想你了♡", "midnight-gold", "png")).toBe(
      "skyletter-我想你了-midnight-gold.png",
    );
    // slug = first 6 graphemes, sanitized ("Happy birthday!" → "Happy")
    expect(exportFileName("Happy birthday!", "neon-future", "jpeg")).toBe(
      "skyletter-Happy-neon-future.jpg",
    );
    expect(exportFileName("!!!", "minimal-noir", "png")).toBe("skyletter-show-minimal-noir.png");
    expect(exportFileName("a/b\\c:d", "harbor-lights", "png")).toBe("skyletter-a-b-c-harbor-lights.png");
  });
});

// ---------------------------------------------------------------------------
// Recorder (§14): state machine + mime negotiation with fakes.
// ---------------------------------------------------------------------------

class FakeRecorder implements MediaRecorderLike {
  state = "inactive";
  mimeType: string;
  ondataavailable: ((e: { data: Blob }) => void) | null = null;
  onstop: (() => void) | null = null;
  onerror: ((e: unknown) => void) | null = null;
  constructor(mimeType = "video/webm;codecs=vp9") {
    this.mimeType = mimeType;
  }
  start(): void {
    this.state = "recording";
  }
  stop(): void {
    this.state = "inactive";
    this.onstop?.();
  }
  emit(text: string): void {
    this.ondataavailable?.({ data: new Blob([text]) });
  }
}

function makeRecorder(opts: {
  supported?: (m: string) => boolean;
  fake?: FakeRecorder;
  failCreate?: boolean;
} = {}) {
  const fake = opts.fake ?? new FakeRecorder();
  const finalized: { blob: Blob; mimeType: string }[] = [];
  const errors: unknown[] = [];
  const states: string[] = [];
  const recorder = new ShowRecorder({
    getStream: () => ({}),
    createRecorder: () => {
      if (opts.failCreate) throw new Error("no recorder");
      return fake;
    },
    isTypeSupported: opts.supported ?? (() => true),
    onFinalize: (blob, mimeType) => finalized.push({ blob, mimeType }),
    onError: (e) => errors.push(e),
    onStateChange: (s) => states.push(s),
  });
  return { recorder, fake, finalized, errors, states };
}

describe("M6 recorder", () => {
  it("mime preference: vp9 → vp8 → webm → browser default", () => {
    expect(pickMimeType(() => true)).toBe("video/webm;codecs=vp9");
    expect(pickMimeType((m) => m.includes("vp8"))).toBe("video/webm;codecs=vp8");
    expect(pickMimeType((m) => m === "video/webm")).toBe("video/webm");
    expect(pickMimeType(() => false)).toBeUndefined();
    expect(
      pickMimeType((m) => {
        if (m.includes("vp9")) throw new Error("probe failed");
        return m.includes("vp8");
      }),
    ).toBe("video/webm;codecs=vp8");
  });

  it("extension follows the recorder mime type", () => {
    expect(fileExtensionForMime("video/webm;codecs=vp9")).toBe("webm");
    expect(fileExtensionForMime("video/mp4")).toBe("mp4");
    expect(fileExtensionForMime("")).toBe("webm");
  });

  it("start → chunks → stop assembles one blob and returns to idle", async () => {
    const { recorder, fake, finalized, states } = makeRecorder();
    expect(recorder.start()).toBe(true);
    expect(recorder.state).toBe("recording");
    expect(recorder.start()).toBe(false); // already recording
    fake.emit("aaa");
    fake.emit("bb");
    expect(recorder.stop()).toBe(true);
    expect(recorder.state).toBe("idle");
    expect(finalized.length).toBe(1);
    expect(finalized[0]!.mimeType).toBe("video/webm;codecs=vp9");
    expect(finalized[0]!.blob.size).toBe(5);
    expect(await finalized[0]!.blob.text()).toBe("aaabb");
    expect(states).toEqual(["arming", "recording", "finalizing", "idle"]);
  });

  it("cancel discards chunks — no blob is produced", () => {
    const { recorder, fake, finalized } = makeRecorder();
    recorder.start();
    fake.emit("data");
    expect(recorder.cancel()).toBe(true);
    expect(recorder.state).toBe("idle");
    expect(finalized.length).toBe(0);
    expect(recorder.cancel()).toBe(false); // idle: nothing to cancel
    expect(recorder.stop()).toBe(false); // idle: nothing to stop
  });

  it("a failing recorder factory reports an error and stays idle", () => {
    const { recorder, errors } = makeRecorder({ failCreate: true });
    expect(recorder.start()).toBe(false);
    expect(recorder.state).toBe("idle");
    expect(errors.length).toBe(1);
  });
});

// ---------------------------------------------------------------------------
// Initial quality heuristic (§13).
// ---------------------------------------------------------------------------

describe("M6 initial quality heuristic", () => {
  const plain = { coarsePointer: false, smallScreen: false, saveData: false };
  it("explicit choice always wins over the environment", () => {
    expect(initialQualityLevel("high", { coarsePointer: true, smallScreen: true, saveData: true })).toBe(0);
    expect(initialQualityLevel("low", plain)).toBe(2);
    expect(initialQualityLevel("medium", plain)).toBe(1);
  });
  it("auto starts at full quality everywhere except on save-data (art first)", () => {
    expect(initialQualityLevel("auto", { ...plain, coarsePointer: true })).toBeNull();
    expect(initialQualityLevel("auto", { ...plain, smallScreen: true })).toBeNull();
    expect(initialQualityLevel("auto", { ...plain, saveData: true })).toBe(1);
    expect(initialQualityLevel("auto", plain)).toBeNull();
  });
  it("the scaler resets to its seeded start level", () => {
    const scaler = new QualityScaler();
    scaler.startLevel = 1;
    scaler.level = 0;
    scaler.reset();
    expect(scaler.level).toBe(1);
  });
});

// ---------------------------------------------------------------------------
// Service worker routing (PWA).
// ---------------------------------------------------------------------------

describe("M6 service worker logic", () => {
  const origin = "https://skyletter.orangely.xyz";
  const req = (url: string, mode = "cors", method = "GET") => ({ url, method, mode, origin });
  it("navigations are network-first (never a stale shell while online)", () => {
    expect(routeRequest(req(`${origin}/`, "navigate"))).toBe("network-first");
    expect(routeRequest(req(`${origin}/index.html`, "navigate"))).toBe("network-first");
  });
  it("hashed assets are cache-first; other statics revalidate in background", () => {
    expect(routeRequest(req(`${origin}/assets/index-abc123.js`))).toBe("cache-first");
    expect(routeRequest(req(`${origin}/icon-512.png`))).toBe("stale-while-revalidate");
    expect(routeRequest(req(`${origin}/og-image.jpg`))).toBe("stale-while-revalidate");
  });
  it("cross-origin and non-GET requests are left alone", () => {
    expect(routeRequest(req("https://example.com/x.js"))).toBe("network-only");
    expect(routeRequest(req(`${origin}/assets/x.js`, "cors", "POST"))).toBe("network-only");
    expect(routeRequest(req(":::not a url"))).toBe("network-only");
  });
  it("old caches are selected for deletion, the current one survives", () => {
    expect(
      cachesToDelete(["windowverse-shell-v3", "skyletter-shell-v0", SW_CACHE_NAME, "other-app-v1"]),
    ).toEqual(["windowverse-shell-v3", "skyletter-shell-v0"]);
  });
  it("public/sw.js carries the same cache name (drift pin)", () => {
    const sw = readFileSync(new URL("../../public/sw.js", import.meta.url), "utf8");
    expect(sw).toContain(`skyletter-shell-v${SW_VERSION}`);
    // conservative updates: the worker must never CALL skipWaiting/claim
    expect(sw).not.toContain(".skipWaiting(");
    expect(sw).not.toContain("clients.claim(");
    for (const path of SW_PRECACHE) {
      expect(sw).toContain(`"${path}"`);
    }
  });
  it("the manifest parses and names the app", () => {
    const manifest = JSON.parse(
      readFileSync(new URL("../../public/manifest.webmanifest", import.meta.url), "utf8"),
    );
    expect(manifest.name).toContain("天际来信");
    expect(manifest.short_name).toBe("天际来信");
    expect(manifest.display).toBe("standalone");
    const purposes = manifest.icons.map((i: { purpose: string }) => i.purpose);
    expect(purposes).toContain("maskable");
  });
});

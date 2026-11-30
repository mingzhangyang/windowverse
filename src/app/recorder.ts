// Video export (§14, M6): record the live show to WebM via
// canvas.captureStream + MediaRecorder. The recorder is a small explicit
// state machine — idle → arming → recording → finalizing → idle — with
// every browser capability injected, so the full lifecycle (mime
// negotiation, chunk assembly, cancel-discards) is unit-testable with
// fakes and the DOM wiring stays a thin shell.
//
// Honest support contract: where MediaRecorder or captureStream is
// missing (older Safari), the UI disables recording with a note instead
// of failing mid-flow. When no WebM mime candidate is accepted we let
// the browser pick its default (newer Safari records MP4) and name the
// file from the recorder's actual mimeType.

export type RecorderState = "idle" | "arming" | "recording" | "finalizing";

/** Minimal structural slice of MediaRecorder this module relies on. */
export interface MediaRecorderLike {
  readonly state: string;
  readonly mimeType: string;
  start(timesliceMs?: number): void;
  stop(): void;
  ondataavailable: ((e: { data: Blob }) => void) | null;
  onstop: (() => void) | null;
  onerror: ((e: unknown) => void) | null;
}

export interface RecorderDeps {
  /** canvas.captureStream(fps) — injected so tests never touch a canvas. */
  getStream: () => unknown;
  createRecorder: (stream: unknown, mimeType: string | undefined) => MediaRecorderLike;
  isTypeSupported: (mimeType: string) => boolean;
  /** Called once with the assembled video when a recording finalizes. */
  onFinalize?: (blob: Blob, mimeType: string) => void;
  onStateChange?: (state: RecorderState) => void;
  onError?: (error: unknown) => void;
}

/** WebM mime preference order: best codec first, plain WebM last. */
export const MIME_CANDIDATES: readonly string[] = [
  "video/webm;codecs=vp9",
  "video/webm;codecs=vp8",
  "video/webm",
];

/** First supported candidate, or undefined → let the browser default. */
export function pickMimeType(isTypeSupported: (mimeType: string) => boolean): string | undefined {
  for (const candidate of MIME_CANDIDATES) {
    try {
      if (isTypeSupported(candidate)) return candidate;
    } catch {
      /* a throwing probe counts as unsupported */
    }
  }
  return undefined;
}

/** Download extension for a recorder mime type (parameters stripped). */
export function fileExtensionForMime(mimeType: string): string {
  const base = mimeType.split(";")[0]!.trim().toLowerCase();
  if (base === "video/mp4") return "mp4";
  return "webm";
}

export class ShowRecorder {
  state: RecorderState = "idle";
  private recorder: MediaRecorderLike | null = null;
  private chunks: Blob[] = [];
  private discarding = false;

  constructor(private deps: RecorderDeps) {}

  get isRecording(): boolean {
    return this.state === "recording" || this.state === "arming";
  }

  private setState(next: RecorderState): void {
    this.state = next;
    this.deps.onStateChange?.(next);
  }

  /** idle → arming → recording. No-op (false) unless idle. */
  start(): boolean {
    if (this.state !== "idle") return false;
    this.setState("arming");
    this.chunks = [];
    this.discarding = false;
    try {
      const stream = this.deps.getStream();
      const mimeType = pickMimeType(this.deps.isTypeSupported);
      const recorder = this.deps.createRecorder(stream, mimeType);
      this.recorder = recorder;
      recorder.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) this.chunks.push(e.data);
      };
      recorder.onstop = () => this.handleStop();
      recorder.onerror = (e) => {
        this.discarding = true;
        this.deps.onError?.(e);
        if (recorder.state !== "inactive") {
          try { recorder.stop(); } catch { /* handleStop still runs */ }
        } else {
          this.handleStop();
        }
      };
      recorder.start(250);
    } catch (e) {
      this.recorder = null;
      this.setState("idle");
      this.deps.onError?.(e);
      return false;
    }
    this.setState("recording");
    return true;
  }

  /** recording → finalizing; the blob arrives via onFinalize on stop. */
  stop(): boolean {
    if (this.state !== "recording" || !this.recorder) return false;
    this.setState("finalizing");
    try {
      this.recorder.stop();
    } catch (e) {
      this.discarding = true;
      this.deps.onError?.(e);
      this.handleStop();
    }
    return true;
  }

  /** Discard the in-progress recording; no blob is produced. */
  cancel(): boolean {
    if (this.state !== "recording" && this.state !== "arming") return false;
    this.discarding = true;
    if (this.recorder && this.recorder.state !== "inactive") {
      this.setState("finalizing");
      try {
        this.recorder.stop();
      } catch {
        this.handleStop();
      }
    } else {
      this.handleStop();
    }
    return true;
  }

  private handleStop(): void {
    const recorder = this.recorder;
    this.recorder = null;
    const chunks = this.chunks;
    this.chunks = [];
    const discard = this.discarding;
    this.discarding = false;
    this.setState("idle");
    if (!discard && recorder && chunks.length > 0) {
      const mimeType = recorder.mimeType || "video/webm";
      this.deps.onFinalize?.(new Blob(chunks, { type: mimeType }), mimeType);
    }
  }
}

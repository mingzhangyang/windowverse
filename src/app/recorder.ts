// Video export (§14, M6). Own the recorder and capture tracks for the
// entire session; late native events must never affect a later recording.
export type RecorderState = "idle" | "arming" | "recording" | "finalizing";

export interface MediaRecorderLike {
  readonly state: string;
  readonly mimeType: string;
  start(timesliceMs?: number): void;
  stop(): void;
  ondataavailable: ((e: { data: Blob }) => void) | null;
  onstop: (() => void) | null;
  onerror: ((e: unknown) => void) | null;
}

export interface CaptureStreamLike {
  getTracks?: () => { stop(): void }[];
}

export interface RecorderDeps {
  getStream: () => CaptureStreamLike;
  createRecorder: (stream: CaptureStreamLike, mimeType: string | undefined) => MediaRecorderLike;
  isTypeSupported: (mimeType: string) => boolean;
  mp4First?: boolean;
  onFinalize?: (blob: Blob, mimeType: string) => void;
  onStateChange?: (state: RecorderState) => void;
  onError?: (error: unknown) => void;
}

/** U18c art first: record at 60 fps. A night city of tiny lit panes is the
 *  worst case for a codec, so the bitrate follows the stage's pixels
 *  (≈0.12 bit per pixel per frame), between 12 and 60 Mbit/s. */
export const RECORD_FPS = 60;
export function recordingBitrate(width: number, height: number, fps = RECORD_FPS): number {
  return Math.round(Math.min(60_000_000, Math.max(12_000_000, width * height * fps * 0.12)));
}

export const MIME_CANDIDATES: readonly string[] = [
  "video/webm;codecs=vp9",
  "video/webm;codecs=vp8",
  "video/webm",
];

const AUDIO_MIME_CANDIDATES = [
  "video/webm;codecs=vp9,opus",
  "video/webm;codecs=vp8,opus",
  "video/mp4;codecs=avc1.42E01E,mp4a.40.2",
];

/** `mp4First` is for iPhone and iPad: recent versions can record WebM too,
 *  but Photos only takes MP4. */
export function pickMimeType(
  isTypeSupported: (mimeType: string) => boolean, audio = false, mp4First = false,
): string | undefined {
  const webmFirst = audio ? AUDIO_MIME_CANDIDATES : MIME_CANDIDATES;
  const mp4 = audio ? AUDIO_MIME_CANDIDATES.filter(m => m.startsWith("video/mp4")) : ["video/mp4"];
  for (const candidate of mp4First ? [...mp4, ...webmFirst] : webmFirst) {
    try {
      if (isTypeSupported(candidate)) return candidate;
    } catch { /* a throwing probe counts as unsupported */ }
  }
  return undefined;
}

export function fileExtensionForMime(mimeType: string): string {
  return mimeType.split(";")[0]!.trim().toLowerCase() === "video/mp4" ? "mp4" : "webm";
}

/** Duration metadata is needed only when saving a WebM, not on first paint.
 *  If a lazy chunk cannot load, keep the recording instead of losing it. */
export async function finalizeRecordingBlob(
  blob: Blob, mimeType: string, recordedMs: number,
  loadDuration = () => import("./webmDuration"),
): Promise<Blob> {
  if (fileExtensionForMime(mimeType) !== "webm" || !(recordedMs > 0)) return blob;
  const duration = await loadDuration().catch(() => null);
  if (!duration) return blob;
  const fixed = duration.setWebmDuration(new Uint8Array(await blob.arrayBuffer()), recordedMs);
  return new Blob([fixed as Uint8Array<ArrayBuffer>], { type: blob.type || mimeType });
}

export class ShowRecorder {
  state: RecorderState = "idle";
  private recorder: MediaRecorderLike | null = null;
  private stream: CaptureStreamLike | null = null;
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

  start(): boolean {
    if (this.state !== "idle") return false;
    this.setState("arming");
    this.chunks = [];
    this.discarding = false;
    try {
      this.stream = this.deps.getStream();
      const recorder = this.deps.createRecorder(this.stream, pickMimeType(this.deps.isTypeSupported, false, this.deps.mp4First));
      this.recorder = recorder;
      recorder.ondataavailable = (e) => {
        if (this.recorder === recorder && !this.discarding && e.data.size > 0) this.chunks.push(e.data);
      };
      recorder.onstop = () => {
        if (this.recorder === recorder) this.finish();
      };
      recorder.onerror = (e) => {
        if (this.recorder === recorder) this.fail(e);
      };
      recorder.start(250);
      if (this.recorder !== recorder) return false;
    } catch (e) {
      if (this.recorder || this.stream || (this.state as RecorderState) !== "idle") this.fail(e);
      return false;
    }
    this.setState("recording");
    return true;
  }

  stop(): boolean {
    if (this.state !== "recording" || !this.recorder) return false;
    const recorder = this.recorder;
    this.setState("finalizing");
    try { recorder.stop(); }
    catch (e) { if (this.recorder === recorder) this.fail(e); }
    return true;
  }

  /** Cancellation is terminal even while native stop events are queued. */
  cancel(): boolean {
    if (this.state === "idle") return false;
    const recorder = this.recorder;
    this.discarding = true;
    if (this.state !== "finalizing") {
      this.setState("finalizing");
      try { if (recorder && recorder.state !== "inactive") recorder.stop(); }
      catch { /* discard still completes */ }
    }
    if (this.recorder === recorder && this.state === "finalizing") this.finish();
    return true;
  }

  private fail(error: unknown): void {
    const recorder = this.recorder;
    this.discarding = true;
    // Detach callbacks and release tracks before publishing the terminal error.
    this.finish();
    try { if (recorder && recorder.state !== "inactive") recorder.stop(); }
    catch { /* the owned capture tracks have already been released */ }
    this.deps.onError?.(error);
  }

  private finish(): void {
    const recorder = this.recorder;
    const chunks = this.chunks;
    const discard = this.discarding;
    this.recorder = null;
    this.chunks = [];
    this.discarding = false;
    if (recorder) {
      recorder.ondataavailable = null;
      recorder.onstop = null;
      recorder.onerror = null;
    }
    const stream = this.stream;
    this.stream = null;
    for (const track of new Set(stream?.getTracks?.() ?? [])) {
      try { track.stop(); } catch { /* release the remaining tracks */ }
    }
    this.setState("idle");
    if (discard) return;
    if (!recorder || chunks.length === 0) {
      this.deps.onError?.(new Error("Recording produced no video data"));
      return;
    }
    const mimeType = recorder.mimeType || "video/webm";
    this.deps.onFinalize?.(new Blob(chunks, { type: mimeType }), mimeType);
  }
}

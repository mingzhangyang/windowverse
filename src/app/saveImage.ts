// Saving an image or a video where the visitor expects to find it. iPhone and iPad
// browsers put an `<a download>` image in the Files app; only the system
// share sheet offers "Save Image" or "Save Video", which adds it to Photos.

import { downloadBlob } from "./frameExport";

export type ShareNavigator = Pick<Navigator, "userAgent" | "platform" | "maxTouchPoints">
  & Partial<Pick<Navigator, "share" | "canShare">>;

/** True on iPhone and iPad (which can report itself as a Mac), and only when
 *  the browser confirms that it can share an image file. */
export function savesThroughShareSheet(nav: ShareNavigator = navigator): boolean {
  const appleMobile = /iPad|iPhone|iPod/.test(nav.userAgent)
    || (nav.platform === "MacIntel" && nav.maxTouchPoints > 1);
  if (!appleMobile || typeof nav.share !== "function" || typeof nav.canShare !== "function") return false;
  try {
    return nav.canShare({ files: [new File(["x"], "probe.png", { type: "image/png" })] });
  } catch {
    return false;
  }
}

/** A recording as a file that the share sheet can save to Photos, or null
 *  where it should be downloaded: other devices, and WebM. */
export function videoForPhotos(blob: Blob, name: string, nav: ShareNavigator = navigator): File | null {
  if (!name.endsWith(".mp4") || !savesThroughShareSheet(nav)) return null;
  const file = new File([blob], name, { type: "video/mp4" });
  try { return nav.canShare!({ files: [file] }) ? file : null; } catch { return null; }
}

/** Open the share sheet with the file alone: no title, text or link. */
export async function shareFile(nav: ShareNavigator, file: File): Promise<"shared" | "cancelled" | "needsTap" | "failed"> {
  try {
    if (!nav.canShare!({ files: [file] })) return "failed";
    await nav.share!({ files: [file] });
    return "shared";
  } catch (e) {
    const name = (e as Error | undefined)?.name;
    if (name === "AbortError") return "cancelled";
    return name === "NotAllowedError" ? "needsTap" : "failed";
  }
}

export interface RenderedImage { blob: Blob; name: string }

/** - `needsTap`: the image is kept; the same save must be tapped once more.
 *  - `ignored`: nothing was saved and there is nothing to report (the render
 *    went stale, or another tap already owns this save). */
export type SaveImageResult = "saved" | "cancelled" | "needsTap" | "ignored";

/**
 * Saves rendered images. On iPhone and iPad they go through the share sheet,
 * which the browser opens only shortly after a tap. When rendering outlasts
 * the tap, the image is kept for a second one. Everywhere else: a download.
 */
export class ImageSaver {
  private prepared: { key: string; file: File } | null = null;
  private active: { key: string } | null = null;

  constructor(
    private readonly nav: ShareNavigator = navigator,
    private readonly download: (blob: Blob, name: string) => void = downloadBlob,
  ) {}

  /**
   * `key` identifies the content: a kept image is only used for the same key.
   * `render` runs synchronously within the call, and resolves to null when
   * its result is no longer wanted. Call this straight from the click handler,
   * with no await before it, or a kept image cannot open the share sheet.
   */
  async save(key: string, render: () => Promise<RenderedImage | null>): Promise<SaveImageResult> {
    if (!savesThroughShareSheet(this.nav)) {
      const image = await render();
      if (!image) return "ignored";
      this.download(image.blob, image.name);
      return "saved";
    }
    // An impatient tap must not open a second sheet for the same image.
    if (this.active?.key === key) return "ignored";
    const job = this.active = { key };
    const kept = this.prepared?.key === key ? this.prepared.file : null;
    this.prepared = null;
    try {
      let file = kept;
      if (!file) {
        const image = await render();
        if (!image || this.active !== job) return "ignored";
        file = new File([image.blob], image.name, { type: image.blob.type });
      }
      const result = await shareFile(this.nav, file);
      if (result === "shared") return "saved";
      if (result === "cancelled") return "cancelled";
      if (this.active !== job) return "ignored";
      if (result === "needsTap" && !kept) {
        this.prepared = { key, file };
        return "needsTap";
      }
      this.download(file, file.name);
      return "saved";
    } catch (e) {
      if (this.active !== job) return "ignored"; // a stale failure is not news
      throw e;
    } finally {
      if (this.active === job) this.active = null;
    }
  }

  /** The options behind keys starting with `prefix` changed: forget such an
   *  image, kept or still rendering. True if there was one. */
  drop(prefix: string): boolean {
    if (!(this.prepared ?? this.active)?.key.startsWith(prefix)) return false;
    this.reset();
    return true;
  }

  /** Forget the kept image and any save still rendering. */
  reset(): void {
    this.prepared = this.active = null;
  }
}

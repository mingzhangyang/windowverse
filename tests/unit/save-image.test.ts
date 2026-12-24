import { describe, expect, it, vi } from "vitest";
import { pickMimeType } from "../../src/app/recorder";
import { ImageSaver, savesThroughShareSheet, videoForPhotos, type ShareNavigator } from "../../src/app/saveImage";

const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Safari/604.1";
const MAC = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Safari/605.1.15";
const ANDROID = "Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 Chrome/130.0 Mobile Safari/537.36";

function device(over: Partial<ShareNavigator> = {}) {
  return {
    userAgent: IPHONE, platform: "iPhone", maxTouchPoints: 5,
    canShare: ({ files }: ShareData = {}) => !!files?.length,
    share: vi.fn(async (_: ShareData = {}) => {}),
    ...over,
  };
}
const refuse = (name: string) => vi.fn(async (_: ShareData = {}) => { throw new DOMException("no", name); });
function setup(over: Partial<ShareNavigator> = {}) {
  const share = vi.fn(async (_: ShareData = {}) => {});
  const nav = { ...device(over), share: (over.share as typeof share | undefined) ?? share };
  const download = vi.fn();
  const image = (name = "a.png") => vi.fn(async () => ({ blob: new Blob(["x"], { type: "image/png" }), name }));
  return { nav, download, image, saver: new ImageSaver(nav, download) };
}

describe("savesThroughShareSheet", () => {
  it("takes iPhone and an iPad that reports a Mac, and nothing else", () => {
    expect(savesThroughShareSheet(device())).toBe(true);
    expect(savesThroughShareSheet(device({ userAgent: MAC, platform: "MacIntel", maxTouchPoints: 5 }))).toBe(true);
    expect(savesThroughShareSheet(device({ userAgent: MAC, platform: "MacIntel", maxTouchPoints: 0 }))).toBe(false);
    expect(savesThroughShareSheet(device({ userAgent: ANDROID, platform: "Linux armv8l" }))).toBe(false);
  });
  it("needs canShare to confirm files", () => {
    expect(savesThroughShareSheet(device({ share: undefined }))).toBe(false);
    expect(savesThroughShareSheet(device({ canShare: undefined }))).toBe(false);
    expect(savesThroughShareSheet(device({ canShare: () => false }))).toBe(false);
    expect(savesThroughShareSheet(device({ canShare: () => { throw new TypeError(); } }))).toBe(false);
  });
});

describe("ImageSaver", () => {
  it("shares the file alone", async () => {
    const { nav, saver, download, image } = setup();
    expect(await saver.save("a", image())).toBe("saved");
    const data = nav.share.mock.calls[0]![0]!;
    expect(Object.keys(data)).toEqual(["files"]);
    expect(data.files).toHaveLength(1);
    expect(data.files![0]).toMatchObject({ name: "a.png", type: "image/png" });
    expect(download).not.toHaveBeenCalled();
  });

  it("does not download after a cancelled sheet", async () => {
    const { saver, download, image } = setup({ share: refuse("AbortError") });
    expect(await saver.save("a", image())).toBe("cancelled");
    expect(download).not.toHaveBeenCalled();
  });

  it("keeps an image that outlasted the tap and shares it synchronously", async () => {
    const { nav, saver, image } = setup();
    nav.share.mockRejectedValueOnce(new DOMException("no", "NotAllowedError"));
    const render = image();
    expect(await saver.save("a", render)).toBe("needsTap");
    const second = saver.save("a", render);
    expect(nav.share).toHaveBeenCalledTimes(2); // before anything is awaited
    expect(nav.share.mock.calls[1]![0]!.files![0]).toBe(nav.share.mock.calls[0]![0]!.files![0]);
    expect(await second).toBe("saved");
    expect(render).toHaveBeenCalledTimes(1);
  });

  it("downloads when refused twice, or on any other error", async () => {
    const twice = setup({ share: refuse("NotAllowedError") });
    expect(await twice.saver.save("a", twice.image())).toBe("needsTap");
    expect(twice.download).not.toHaveBeenCalled();
    expect(await twice.saver.save("a", twice.image())).toBe("saved");
    expect(twice.download).toHaveBeenCalledTimes(1);
    const other = setup({ share: refuse("DataError") });
    expect(await other.saver.save("a", other.image())).toBe("saved");
    expect(other.download).toHaveBeenCalledTimes(1);
  });

  it("never uses a kept image for other content", async () => {
    for (const retire of [(s: ImageSaver) => s.reset(), (s: ImageSaver) => { expect(s.drop("a")).toBe(true); }, null]) {
      const { nav, saver, image } = setup();
      nav.share.mockRejectedValueOnce(new DOMException("no", "NotAllowedError"));
      await saver.save("a:1", image("old.png"));
      expect(saver.drop("b")).toBe(false);
      retire?.(saver);
      expect(await saver.save(retire ? "a:1" : "a:2", image("new.png"))).toBe("saved");
      expect(nav.share.mock.calls[1]![0]!.files![0]!.name).toBe("new.png");
    }
  });

  it("opens one sheet for repeated taps and drops a superseded render", async () => {
    const { nav, saver, download, image } = setup();
    const first = saver.save("a", image());
    expect(await saver.save("a", image())).toBe("ignored");
    expect(await first).toBe("saved");
    const old = saver.save("a", image("old.png"));
    const latest = saver.save("b", image("new.png"));
    expect(await old).toBe("ignored");
    expect(await latest).toBe("saved");
    expect(nav.share).toHaveBeenCalledTimes(2);
    expect(download).not.toHaveBeenCalled();
  });

  it("reports a render failure unless it is stale, and recovers", async () => {
    const { saver, image } = setup();
    const broken = async () => { throw new Error("render"); };
    await expect(saver.save("a", broken)).rejects.toThrow("render");
    const stale = saver.save("a", broken);
    saver.reset();
    expect(await stale).toBe("ignored");
    expect(await saver.save("a", image())).toBe("saved");
  });

  it("downloads on other devices even when they can share files", async () => {
    const { nav, saver, download, image } = setup({ userAgent: ANDROID, platform: "Linux armv8l" });
    expect(await saver.save("a", image())).toBe("saved");
    expect(download).toHaveBeenCalledTimes(1);
    expect(nav.share).not.toHaveBeenCalled();
    expect(await saver.save("a", async () => null)).toBe("ignored");
    expect(download).toHaveBeenCalledTimes(1);
  });
});

describe("recordings for Photos", () => {
  it("prefers MP4 only when asked, and falls back to what the recorder has", () => {
    expect(pickMimeType(() => true, false, true)).toBe("video/mp4");
    expect(pickMimeType(() => true, true, true)).toBe("video/mp4;codecs=avc1.42E01E,mp4a.40.2");
    expect(pickMimeType(m => m.includes("webm"), false, true)).toBe("video/webm;codecs=vp9");
    expect(pickMimeType(m => m.includes("webm"), true, true)).toBe("video/webm;codecs=vp9,opus");
    expect(pickMimeType(() => true)).toBe("video/webm;codecs=vp9");
  });

  it("offers an MP4 on iPhone alone, with a plain type", () => {
    const blob = new Blob(["film"], { type: "video/mp4;codecs=avc1" });
    expect(videoForPhotos(blob, "a.mp4", device())).toMatchObject({ name: "a.mp4", type: "video/mp4", size: 4 });
    expect(videoForPhotos(blob, "a.webm", device())).toBeNull();
    expect(videoForPhotos(blob, "a.mp4", device({ userAgent: ANDROID, platform: "Linux armv8l" }))).toBeNull();
    const imagesOnly = ({ files }: ShareData = {}) => files![0]!.type === "image/png";
    expect(videoForPhotos(blob, "a.mp4", device({ canShare: imagesOnly }))).toBeNull();
  });
});

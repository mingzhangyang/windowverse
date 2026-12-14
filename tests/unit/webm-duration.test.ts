import { describe, it, expect } from "vitest";
import { setWebmDuration } from "../../src/app/webmDuration";
import { finalizeRecordingBlob } from "../../src/app/recorder";

const bytes = (...parts: (number | number[] | Uint8Array)[]) =>
  Uint8Array.from(parts.flatMap((p) => (typeof p === "number" ? [p] : [...p])));
const UNKNOWN = [0x01, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff];
const header = bytes(0x1a, 0x45, 0xdf, 0xa3, 0x84, 0x42, 0x86, 0x81, 0x01);
const timecodeScale = (ns: number) => bytes(0x2a, 0xd7, 0xb1, 0x83, (ns >> 16) & 0xff, (ns >> 8) & 0xff, ns & 0xff);
const muxingApp = bytes(0x4d, 0x80, 0x81, 0x78);
const cluster = bytes(0x1f, 0x43, 0xb6, 0x75, 0x81, 0x00);
const info = (children: Uint8Array) => bytes(0x15, 0x49, 0xa9, 0x66, 0x80 | children.length, children);
const f64 = (v: number) => { const b = new Uint8Array(8); new DataView(b.buffer).setFloat64(0, v); return b; };

/** Duration ticks stored in the first Duration element, or null. */
function readDuration(b: Uint8Array): number | null {
  for (let i = 0; i + 11 <= b.length; i++) {
    if (b[i] === 0x44 && b[i + 1] === 0x89 && b[i + 2] === 0x88) return new DataView(b.buffer, b.byteOffset + i + 3, 8).getFloat64(0);
  }
  return null;
}

describe("recording duration lazy loading", () => {
  it("loads and stamps duration only when finalizing a WebM", async () => {
    const input = bytes(header, 0x18, 0x53, 0x80, 0x67, UNKNOWN, info(bytes(timecodeScale(1_000_000))), cluster);
    const blob = new Blob([input], { type: "video/webm" });
    const output = await finalizeRecordingBlob(blob, "video/webm", 2_500);
    expect(output.type).toBe("video/webm");
    expect(readDuration(new Uint8Array(await output.arrayBuffer()))).toBe(2_500);
    expect(readDuration(new Uint8Array(await blob.arrayBuffer()))).toBe(null);
  });

  it("does not request the duration module for MP4 or unknown duration", async () => {
    const blob = new Blob(["video"]);
    let loads = 0;
    const load = async () => { loads++; throw Error("unexpected import"); };
    expect(await finalizeRecordingBlob(blob, "video/mp4", 2_500, load)).toBe(blob);
    expect(await finalizeRecordingBlob(blob, "video/webm", 0, load)).toBe(blob);
    expect(loads).toBe(0);
  });

  it("preserves the original video when the lazy module cannot load", async () => {
    const blob = new Blob(["video"], { type: "video/webm" });
    let loads = 0;
    const load = async () => { loads++; throw Error("chunk unavailable"); };
    expect(await finalizeRecordingBlob(blob, "video/webm", 2_500, load)).toBe(blob);
    expect(loads).toBe(1);
  });
});

describe("setWebmDuration (MediaRecorder output)", () => {
  it("appends Duration to Info inside an unknown-size Segment", () => {
    const children = bytes(timecodeScale(1_000_000), muxingApp);
    const input = bytes(header, 0x18, 0x53, 0x80, 0x67, UNKNOWN, info(children), cluster);
    const out = setWebmDuration(input, 15_000);
    expect(out.length).toBe(input.length + 11);
    expect(readDuration(out)).toBe(15_000);
    // Info's size grew by the new element; the cluster is untouched at the end.
    const infoAt = header.length + 4 + 8;
    expect(out[infoAt + 4]).toBe(0x80 | (children.length + 11));
    expect([...out.slice(-cluster.length)]).toEqual([...cluster]);
  });

  it("honours a non-default TimecodeScale", () => {
    const input = bytes(header, 0x18, 0x53, 0x80, 0x67, UNKNOWN, info(bytes(timecodeScale(1000), muxingApp)), cluster);
    expect(readDuration(setWebmDuration(input, 2_000))).toBe(2_000_000);
  });

  it("keeps a valid Duration the muxer already wrote", () => {
    const children = bytes(timecodeScale(1_000_000), 0x44, 0x89, 0x88, f64(4_321), muxingApp);
    const input = bytes(header, 0x18, 0x53, 0x80, 0x67, UNKNOWN, info(children), cluster);
    expect(setWebmDuration(input, 9_500)).toBe(input);
  });

  it("overwrites a zero Duration in place", () => {
    const children = bytes(timecodeScale(1_000_000), 0x44, 0x89, 0x88, f64(0), muxingApp);
    const input = bytes(header, 0x18, 0x53, 0x80, 0x67, UNKNOWN, info(children), cluster);
    const out = setWebmDuration(input, 9_500);
    expect(out.length).toBe(input.length);
    expect(readDuration(out)).toBe(9_500);
    expect(readDuration(input)).toBe(0); // the input is not mutated
  });

  it("grows a known Segment size along with Info", () => {
    const body = bytes(info(bytes(timecodeScale(1_000_000))), cluster);
    const input = bytes(header, 0x18, 0x53, 0x80, 0x67, 0x40, body.length, body);
    const out = setWebmDuration(input, 1_000);
    const segSizeAt = header.length + 4;
    expect(((out[segSizeAt]! & 0x3f) << 8) | out[segSizeAt + 1]!).toBe(body.length + 11);
    expect(readDuration(out)).toBe(1_000);
  });

  it("returns unrecognised or unsafe input unchanged", () => {
    const notWebm = bytes(0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70); // mp4 'ftyp'
    expect(setWebmDuration(notWebm, 1_000)).toBe(notWebm);
    const clusterFirst = bytes(header, 0x18, 0x53, 0x80, 0x67, UNKNOWN, cluster, info(bytes(muxingApp)));
    expect(setWebmDuration(clusterFirst, 1_000)).toBe(clusterFirst);
    const good = bytes(header, 0x18, 0x53, 0x80, 0x67, UNKNOWN, info(bytes(muxingApp)), cluster);
    const truncated = good.slice(0, header.length + 14);
    expect(setWebmDuration(truncated, 1_000)).toBe(truncated);
    expect(setWebmDuration(good, 0)).toBe(good);
    expect(setWebmDuration(good, Number.NaN)).toBe(good);
  });
});

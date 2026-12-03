// WebM duration patch (§14 recording). Browsers' MediaRecorder streams
// WebM live, so the Segment›Info element never gets a Duration: players
// then show no length and cannot seek, and some upload pipelines reject the
// file. Once recording ends we know the length, so write it into Info.
//
// Pure and defensive: any structure we do not recognise returns the input
// unchanged — a file without a duration still beats no file at all.

const ID_EBML = 0x1a45dfa3;
const ID_SEGMENT = 0x18538067;
const ID_INFO = 0x1549a966;
const ID_CLUSTER = 0x1f43b675;
const ID_TIMECODE_SCALE = 0x2ad7b1;
const ID_DURATION = 0x4489;

interface Vint {
  length: number;
  value: number;
  unknown: boolean;
}

/** Element ID: the length marker bit is kept as part of the ID. */
function readId(b: Uint8Array, pos: number): Vint | null {
  const first = b[pos];
  if (first === undefined || first === 0) return null;
  const length = Math.clz32(first) - 23; // 1..4 for valid IDs
  if (length < 1 || length > 4 || pos + length > b.length) return null;
  let value = 0;
  for (let i = 0; i < length; i++) value = value * 256 + b[pos + i]!;
  return { length, value, unknown: false };
}

/** Data size: marker bit stripped; all value bits set means "unknown". */
function readSize(b: Uint8Array, pos: number): Vint | null {
  const first = b[pos];
  if (first === undefined || first === 0) return null;
  const length = Math.clz32(first) - 23; // 1..8
  if (length < 1 || length > 8 || pos + length > b.length) return null;
  let value = first & (0xff >> length);
  let allOnes = value === 0xff >> length;
  for (let i = 1; i < length; i++) {
    const byte = b[pos + i]!;
    value = value * 256 + byte;
    if (byte !== 0xff) allOnes = false;
  }
  return { length, value, unknown: allOnes };
}

/** Encode `value` as a size vint of exactly `length` bytes, or null if it does not fit. */
function encodeSize(value: number, length: number): Uint8Array | null {
  if (length < 1 || length > 8 || value >= 2 ** (7 * length) - 1) return null;
  const out = new Uint8Array(length);
  let v = value;
  for (let i = length - 1; i >= 0; i--) {
    out[i] = v % 256;
    v = Math.floor(v / 256);
  }
  out[0]! |= 0x80 >> (length - 1);
  return out;
}

function minimalSize(value: number): Uint8Array {
  for (let len = 1; len <= 8; len++) {
    const enc = encodeSize(value, len);
    if (enc) return enc;
  }
  throw new Error("size too large");
}

function readUint(b: Uint8Array, pos: number, len: number): number {
  let v = 0;
  for (let i = 0; i < len; i++) v = v * 256 + b[pos + i]!;
  return v;
}

/**
 * Return `bytes` with Segment›Info›Duration set to `durationMs`. A valid
 * (positive) Duration the muxer already wrote is kept — it comes from the
 * media timestamps, which beat a wall-clock estimate; a zero/invalid one is
 * overwritten in place; a missing one is appended to Info. Unrecognised
 * input is returned unchanged.
 */
export function setWebmDuration(bytes: Uint8Array, durationMs: number): Uint8Array {
  if (!(durationMs > 0) || !Number.isFinite(durationMs)) return bytes;
  try {
    const ebml = readId(bytes, 0);
    if (!ebml || ebml.value !== ID_EBML) return bytes;
    const ebmlSize = readSize(bytes, ebml.length);
    if (!ebmlSize || ebmlSize.unknown) return bytes;
    const segPos = ebml.length + ebmlSize.length + ebmlSize.value;
    const seg = readId(bytes, segPos);
    if (!seg || seg.value !== ID_SEGMENT) return bytes;
    const segSize = readSize(bytes, segPos + seg.length);
    if (!segSize) return bytes;
    const segData = segPos + seg.length + segSize.length;
    const segEnd = segSize.unknown ? bytes.length : Math.min(bytes.length, segData + segSize.value);

    // Find Info among the Segment's top-level children (it precedes Clusters).
    let pos = segData;
    while (pos < segEnd) {
      const id = readId(bytes, pos);
      if (!id) return bytes;
      const size = readSize(bytes, pos + id.length);
      if (!size || size.unknown) return bytes;
      const dataStart = pos + id.length + size.length;
      if (id.value === ID_CLUSTER) return bytes;
      if (id.value === ID_INFO) {
        return patchInfo(bytes, pos, id.length, size, dataStart, durationMs, segPos + seg.length, segSize);
      }
      pos = dataStart + size.value;
    }
    return bytes;
  } catch {
    return bytes;
  }
}

function patchInfo(
  bytes: Uint8Array,
  infoPos: number,
  idLength: number,
  size: Vint,
  dataStart: number,
  durationMs: number,
  segSizePos: number,
  segSize: Vint,
): Uint8Array {
  const dataEnd = dataStart + size.value;
  if (dataEnd > bytes.length) return bytes;
  let timecodeScale = 1_000_000; // ns per tick; default per the Matroska spec
  let durationAt = -1;
  let durationLen = 0;
  for (let pos = dataStart; pos < dataEnd; ) {
    const id = readId(bytes, pos);
    if (!id) return bytes;
    const s = readSize(bytes, pos + id.length);
    if (!s || s.unknown) return bytes;
    const at = pos + id.length + s.length;
    if (id.value === ID_TIMECODE_SCALE && s.value >= 1 && s.value <= 8) timecodeScale = readUint(bytes, at, s.value) || timecodeScale;
    if (id.value === ID_DURATION) {
      durationAt = at;
      durationLen = s.value;
    }
    pos = at + s.value;
  }
  const ticks = (durationMs * 1_000_000) / timecodeScale;

  if (durationAt >= 0) {
    if (durationLen !== 4 && durationLen !== 8) return bytes;
    const current = new DataView(bytes.buffer, bytes.byteOffset + durationAt, durationLen);
    const existing = durationLen === 8 ? current.getFloat64(0) : current.getFloat32(0);
    if (Number.isFinite(existing) && existing > 0) return bytes;
    const out = bytes.slice();
    const view = new DataView(out.buffer, out.byteOffset, out.byteLength);
    if (durationLen === 8) view.setFloat64(durationAt, ticks);
    else view.setFloat32(durationAt, ticks);
    return out;
  }

  // Append Duration (ID 0x4489, size 8, float64 BE) to Info.
  const element = new Uint8Array(11);
  element[0] = 0x44;
  element[1] = 0x89;
  element[2] = 0x88;
  new DataView(element.buffer).setFloat64(3, ticks);
  const newInfoSize = encodeSize(size.value + element.length, size.length) ?? minimalSize(size.value + element.length);
  const growth = element.length + (newInfoSize.length - size.length);

  // A known Segment size must grow too, in its existing width.
  let newSegSize: Uint8Array | null = null;
  if (!segSize.unknown) {
    newSegSize = encodeSize(segSize.value + growth, segSize.length);
    if (!newSegSize) return bytes;
  }

  const sizeAt = infoPos + idLength;
  const out = new Uint8Array(bytes.length + growth);
  out.set(bytes.subarray(0, sizeAt), 0);
  out.set(newInfoSize, sizeAt);
  let w = sizeAt + newInfoSize.length;
  out.set(bytes.subarray(dataStart, dataEnd), w);
  w += dataEnd - dataStart;
  out.set(element, w);
  w += element.length;
  out.set(bytes.subarray(dataEnd), w);
  if (newSegSize) out.set(newSegSize, segSizePos);
  return out;
}

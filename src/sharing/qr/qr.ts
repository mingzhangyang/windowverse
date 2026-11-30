// QR code encoder (M5, spec §11) — byte mode, error-correction level M,
// automatic version fit (1–40). Vendored as a single dependency-free file:
// no npm runtime dependency, works offline in the browser and in tests.
//
// The Reed–Solomon block table (level M) and the alignment-pattern position
// table below are QR-specification data transcribed from qrcode-generator
// 1.4.4 by Kazuhiko Arase (MIT License, http://www.d-project.com/), the
// reference implementation most JS QR encoders derive from. The encoder
// code itself (GF arithmetic, bit packing, placement, mask evaluation) is
// written for this project following ISO/IEC 18004 layout rules.
//
// Correctness is guarded three ways in tests/unit/m5.test.ts: structural
// invariants (finder / timing / format-info BCH / version-info BCH), a
// zero-syndrome check on every RS block, and — outside the test suite, at
// authoring time — an independent decode of a rendered code with jsQR.

// ---------------------------------------------------------------- GF(256)
const GF_EXP = new Array<number>(512);
const GF_LOG = new Array<number>(256);
{
  let x = 1;
  for (let i = 0; i < 255; i++) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) GF_EXP[i] = GF_EXP[i - 255]!;
}
const gfMul = (a: number, b: number): number =>
  a === 0 || b === 0 ? 0 : GF_EXP[GF_LOG[a]! + GF_LOG[b]!]!;

/** Generator polynomial of degree n as coefficients (highest degree first). */
function rsGenerator(n: number): number[] {
  let poly = [1];
  for (let i = 0; i < n; i++) {
    // multiply by (x + α^i), coefficients highest-degree first:
    // next[j] takes poly[j] (from ×x) and next[j+1] takes poly[j]·α^i
    const next = new Array<number>(poly.length + 1).fill(0);
    for (let j = 0; j < poly.length; j++) {
      next[j] = next[j]! ^ poly[j]!;
      next[j + 1] = next[j + 1]! ^ gfMul(poly[j]!, GF_EXP[i]!);
    }
    poly = next;
  }
  return poly;
}

/** Reed–Solomon parity bytes for one data block. */
export function rsEncode(data: readonly number[], ecLen: number): number[] {
  const gen = rsGenerator(ecLen);
  const res = new Array<number>(ecLen).fill(0);
  for (const d of data) {
    const factor = d ^ res.shift()!;
    res.push(0);
    for (let i = 0; i < ecLen; i++) res[i] = res[i]! ^ gfMul(gen[i + 1]!, factor);
  }
  return res;
}

/** True when data+ecc is a valid RS codeword (all syndromes zero). */
export function rsCheck(codeword: readonly number[], ecLen: number): boolean {
  for (let i = 0; i < ecLen; i++) {
    let sum = 0;
    for (const c of codeword) sum = gfMul(sum, GF_EXP[i]!) ^ c;
    if (sum !== 0) return false;
  }
  return true;
}

// ------------------------------------------------------- spec data (level M)
/** [blockCount, totalCodewordsPerBlock, dataCodewordsPerBlock] groups. */
const RS_BLOCKS_M: readonly (readonly number[])[] = [
  [1, 26, 16], [1, 44, 28], [1, 70, 44], [2, 50, 32], [2, 67, 43],
  [4, 43, 27], [4, 49, 31], [2, 60, 38, 2, 61, 39], [3, 58, 36, 2, 59, 37],
  [4, 69, 43, 1, 70, 44], [1, 80, 50, 4, 81, 51], [6, 58, 36, 2, 59, 37],
  [8, 59, 37, 1, 60, 38], [4, 64, 40, 5, 65, 41], [5, 65, 41, 5, 66, 42],
  [7, 73, 45, 3, 74, 46], [10, 74, 46, 1, 75, 47], [9, 69, 43, 4, 70, 44],
  [3, 70, 44, 11, 71, 45], [3, 67, 41, 13, 68, 42], [17, 68, 42],
  [17, 74, 46], [4, 75, 47, 14, 76, 48], [6, 73, 45, 14, 74, 46],
  [8, 75, 47, 13, 76, 48], [19, 74, 46, 4, 75, 47], [22, 73, 45, 3, 74, 46],
  [3, 73, 45, 23, 74, 46], [21, 73, 45, 7, 74, 46], [19, 75, 47, 10, 76, 48],
  [2, 74, 46, 29, 75, 47], [10, 74, 46, 23, 75, 47], [14, 74, 46, 21, 75, 47],
  [14, 74, 46, 23, 75, 47], [12, 75, 47, 26, 76, 48], [6, 75, 47, 34, 76, 48],
  [29, 74, 46, 14, 75, 47], [13, 74, 46, 32, 75, 47], [40, 75, 47, 7, 76, 48],
  [18, 75, 47, 31, 76, 48],
];
/** Alignment-pattern center coordinates per version (index 0 = version 1). */
const ALIGNMENT_CENTERS: readonly (readonly number[])[] = [
  [], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38], [6, 24, 42],
  [6, 26, 46], [6, 28, 50], [6, 30, 54], [6, 32, 58], [6, 34, 62],
  [6, 26, 46, 66], [6, 26, 48, 70], [6, 26, 50, 74], [6, 30, 54, 78],
  [6, 30, 56, 82], [6, 30, 58, 86], [6, 34, 62, 90], [6, 28, 50, 72, 94],
  [6, 26, 50, 74, 98], [6, 30, 54, 78, 102], [6, 28, 54, 80, 106],
  [6, 32, 58, 84, 110], [6, 30, 58, 86, 114], [6, 34, 62, 90, 118],
  [6, 26, 50, 74, 98, 122], [6, 30, 54, 78, 102, 126], [6, 26, 52, 78, 104, 130],
  [6, 30, 56, 82, 108, 134], [6, 34, 60, 86, 112, 138], [6, 30, 58, 86, 114, 142],
  [6, 34, 62, 90, 118, 146], [6, 30, 54, 78, 102, 126, 150],
  [6, 24, 50, 76, 102, 128, 154], [6, 28, 54, 80, 106, 132, 158],
  [6, 32, 58, 84, 110, 136, 162], [6, 26, 54, 82, 110, 138, 166],
  [6, 30, 58, 86, 114, 142, 170],
];
/** Remainder bits appended after the interleaved codewords, per version. */
const REMAINDER_BITS: readonly number[] = [
  0, 7, 7, 7, 7, 7, 0, 0, 0, 0, 0, 0, 0, 0, 3, 3, 3, 3, 3, 3, 3,
  4, 4, 4, 4, 4, 4, 4, 3, 3, 3, 3, 3, 3, 3, 0, 0, 0, 0, 0, 0,
];

function dataCapacity(version: number): { dataCodewords: number; blocks: { data: number; total: number }[] } {
  const row = RS_BLOCKS_M[version - 1]!;
  const blocks: { data: number; total: number }[] = [];
  let dataCodewords = 0;
  for (let i = 0; i < row.length; i += 3) {
    for (let j = 0; j < row[i]!; j++) {
      blocks.push({ data: row[i + 2]!, total: row[i + 1]! });
      dataCodewords += row[i + 2]!;
    }
  }
  return { dataCodewords, blocks };
}

/** Byte-mode payload capacity (bytes) of a version at level M. */
export function byteCapacity(version: number): number {
  const headerBits = version <= 9 ? 4 + 8 : 4 + 16;
  return Math.floor((dataCapacity(version).dataCodewords * 8 - headerBits) / 8);
}

// ------------------------------------------------------------- bit packing
class BitBuffer {
  bytes: number[] = [];
  length = 0;
  put(value: number, bits: number): void {
    for (let i = bits - 1; i >= 0; i--) this.putBit(((value >>> i) & 1) === 1);
  }
  putBit(bit: boolean): void {
    if (this.length % 8 === 0) this.bytes.push(0);
    if (bit) this.bytes[this.bytes.length - 1]! |= 0x80 >>> (this.length % 8);
    this.length++;
  }
}

export interface QrBlocks {
  version: number;
  blocks: { data: number[]; ecc: number[] }[];
  /** interleaved final codewords (data then ECC), before remainder bits */
  codewords: number[];
}

/** Pack text into versioned RS blocks (exported for syndrome tests). */
export function buildBlocks(text: string): QrBlocks {
  const bytes = new TextEncoder().encode(text);
  let version = 0;
  for (let v = 1; v <= 40; v++) {
    if (bytes.length <= byteCapacity(v)) { version = v; break; }
  }
  if (!version) throw new Error(`QR payload too long (${bytes.length} bytes > V40-M capacity)`);
  const { dataCodewords, blocks: spec } = dataCapacity(version);
  const buf = new BitBuffer();
  buf.put(0b0100, 4); // byte mode
  buf.put(bytes.length, version <= 9 ? 8 : 16);
  for (const b of bytes) buf.put(b, 8);
  const capacityBits = dataCodewords * 8;
  buf.put(0, Math.min(4, capacityBits - buf.length)); // terminator
  while (buf.length % 8 !== 0) buf.putBit(false);
  for (let pad = 0xec; buf.bytes.length < dataCodewords; pad ^= 0xec ^ 0x11) buf.put(pad, 8);

  const blocks: QrBlocks["blocks"] = [];
  let offset = 0;
  for (const s of spec) {
    const data = buf.bytes.slice(offset, offset + s.data);
    offset += s.data;
    blocks.push({ data, ecc: rsEncode(data, s.total - s.data) });
  }
  const codewords: number[] = [];
  const maxData = Math.max(...blocks.map((b) => b.data.length));
  const maxEcc = Math.max(...blocks.map((b) => b.ecc.length));
  for (let i = 0; i < maxData; i++) for (const b of blocks) if (i < b.data.length) codewords.push(b.data[i]!);
  for (let i = 0; i < maxEcc; i++) for (const b of blocks) if (i < b.ecc.length) codewords.push(b.ecc[i]!);
  return { version, blocks, codewords };
}

// ------------------------------------------------------------ matrix build
const MASKS: readonly ((r: number, c: number) => boolean)[] = [
  (r, c) => (r + c) % 2 === 0,
  (r) => r % 2 === 0,
  (_r, c) => c % 3 === 0,
  (r, c) => (r + c) % 3 === 0,
  (r, c) => (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0,
  (r, c) => ((r * c) % 2) + ((r * c) % 3) === 0,
  (r, c) => (((r * c) % 2) + ((r * c) % 3)) % 2 === 0,
  (r, c) => (((r + c) % 2) + ((r * c) % 3)) % 2 === 0,
];

function bchDigit(data: number): number {
  let digit = 0;
  let d = data;
  while (d !== 0) { digit++; d >>>= 1; }
  return digit;
}
function bchTypeInfo(data: number): number {
  let d = data << 10;
  const g = 0x537;
  while (bchDigit(d) - bchDigit(g) >= 0) d ^= g << (bchDigit(d) - bchDigit(g));
  return ((data << 10) | d) ^ 0x5412;
}
function bchTypeNumber(data: number): number {
  let d = data << 12;
  const g = 0x1f25;
  while (bchDigit(d) - bchDigit(g) >= 0) d ^= g << (bchDigit(d) - bchDigit(g));
  return (data << 12) | d;
}

export interface QrCode {
  version: number;
  size: number;
  /** modules[row][col], true = dark. No quiet zone (renderers add it). */
  modules: boolean[][];
}

function buildMatrix(version: number, dataBits: BitBuffer, mask: number): boolean[][] {
  const size = version * 4 + 17;
  const modules: (boolean | null)[][] = Array.from({ length: size }, () => new Array<boolean | null>(size).fill(null));
  const set = (r: number, c: number, dark: boolean) => { modules[r]![c] = dark; };

  // finder patterns + separators
  const finder = (r0: number, c0: number) => {
    for (let dr = -1; dr <= 7; dr++) {
      for (let dc = -1; dc <= 7; dc++) {
        const r = r0 + dr, c = c0 + dc;
        if (r < 0 || r >= size || c < 0 || c >= size) continue;
        const inCore = dr >= 0 && dr <= 6 && (dc === 0 || dc === 6);
        const inMid = dc >= 0 && dc <= 6 && (dr === 0 || dr === 6);
        const inCenter = dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4;
        set(r, c, inCore || inMid || inCenter);
      }
    }
  };
  finder(0, 0);
  finder(0, size - 7);
  finder(size - 7, 0);
  // timing
  for (let i = 8; i < size - 8; i++) {
    set(6, i, i % 2 === 0);
    set(i, 6, i % 2 === 0);
  }
  // alignment patterns
  const centers = ALIGNMENT_CENTERS[version - 1]!;
  const last = centers.length - 1;
  for (let i = 0; i < centers.length; i++) {
    for (let j = 0; j < centers.length; j++) {
      // skip the three combinations that would overlap the finder patterns
      if ((i === 0 && j === 0) || (i === 0 && j === last) || (i === last && j === 0)) continue;
      const r = centers[i]!, c = centers[j]!;
      for (let dr = -2; dr <= 2; dr++) {
        for (let dc = -2; dc <= 2; dc++) {
          set(r + dr, c + dc, Math.max(Math.abs(dr), Math.abs(dc)) !== 1 || (dr === 0 && dc === 0));
        }
      }
    }
  }
  // format info (test pattern first; real bits written after masking below)
  const reserveFormat = () => {
    for (let i = 0; i < 15; i++) {
      // vertical copy
      if (i < 6) set(i, 8, false);
      else if (i < 8) set(i + 1, 8, false);
      else set(size - 15 + i, 8, false);
      // horizontal copy
      if (i < 8) set(8, size - i - 1, false);
      else if (i < 9) set(8, 15 - i, false);
      else set(8, 15 - i - 1, false);
    }
    set(size - 8, 8, true); // dark module
  };
  reserveFormat();
  // version info
  if (version >= 7) {
    for (let i = 0; i < 18; i++) {
      const mod = ((bchTypeNumber(version) >>> i) & 1) === 1;
      set(Math.floor(i / 3), (i % 3) + size - 11, mod);
      set((i % 3) + size - 11, Math.floor(i / 3), mod);
    }
  }
  // data placement (zigzag, skipping column 6), mask applied to data cells
  const maskFn = MASKS[mask]!;
  let row = size - 1;
  let inc = -1;
  let bitIndex = 0;
  const totalBits = dataBits.length;
  for (let col = size - 1; col > 0; col -= 2) {
    if (col === 6) col -= 1;
    for (;;) {
      for (let c = 0; c < 2; c++) {
        const cc = col - c;
        if (modules[row]![cc] === null) {
          let dark = false;
          if (bitIndex < totalBits) {
            dark = ((dataBits.bytes[Math.floor(bitIndex / 8)]! >>> (7 - (bitIndex % 8))) & 1) === 1;
          }
          if (maskFn(row, cc)) dark = !dark;
          set(row, cc, dark);
          bitIndex++;
        }
      }
      row += inc;
      if (row < 0 || row >= size) { row -= inc; inc = -inc; break; }
    }
  }
  // format info with the real mask id (level M indicator bits = 0b00)
  const bits = bchTypeInfo((0b00 << 3) | mask);
  for (let i = 0; i < 15; i++) {
    const mod = ((bits >>> i) & 1) === 1;
    if (i < 6) set(i, 8, mod);
    else if (i < 8) set(i + 1, 8, mod);
    else set(size - 15 + i, 8, mod);
    if (i < 8) set(8, size - i - 1, mod);
    else if (i < 9) set(8, 15 - i, mod);
    else set(8, 15 - i - 1, mod);
  }
  set(size - 8, 8, true);
  return modules as boolean[][];
}

// ------------------------------------------------------------ mask scoring
function penalty(m: boolean[][]): number {
  const size = m.length;
  let score = 0;
  const linePenalty = (line: boolean[]): void => {
    let run = 1;
    for (let i = 1; i <= line.length; i++) {
      if (i < line.length && line[i] === line[i - 1]) run++;
      else { if (run >= 5) score += 3 + (run - 5); run = 1; }
    }
    // finder-like 1:1:3:1:1 with a 4-module light guard on either side
    for (let i = 0; i + 7 <= line.length; i++) {
      const pat = [true, false, true, true, true, false, true];
      let ok = true;
      for (let j = 0; j < 7; j++) if (line[i + j] !== pat[j]) { ok = false; break; }
      if (!ok) continue;
      const before = i >= 4 && !line[i - 1] && !line[i - 2] && !line[i - 3] && !line[i - 4];
      const after = i + 11 <= line.length && !line[i + 7] && !line[i + 8] && !line[i + 9] && !line[i + 10];
      if (before || after) score += 40;
    }
  };
  for (let r = 0; r < size; r++) linePenalty(m[r]!);
  for (let c = 0; c < size; c++) linePenalty(m.map((row) => row[c]!));
  for (let r = 0; r < size - 1; r++) {
    for (let c = 0; c < size - 1; c++) {
      const v = m[r]![c]!;
      if (m[r]![c + 1] === v && m[r + 1]![c] === v && m[r + 1]![c + 1] === v) score += 3;
    }
  }
  let dark = 0;
  for (const row of m) for (const v of row) if (v) dark++;
  const ratio = (dark * 100) / (size * size);
  score += Math.floor(Math.abs(ratio - 50) / 5) * 10;
  return score;
}

/** Encode text as a QR code (byte mode, ECC level M, best mask). */
export function encodeQr(text: string): QrCode {
  const { version, codewords } = buildBlocks(text);
  const buf = new BitBuffer();
  for (const cw of codewords) buf.put(cw, 8);
  for (let i = 0; i < REMAINDER_BITS[version - 1]!; i++) buf.putBit(false);
  let best: boolean[][] | null = null;
  let bestScore = Infinity;
  for (let mask = 0; mask < 8; mask++) {
    const m = buildMatrix(version, buf, mask);
    const s = penalty(m);
    if (s < bestScore) { bestScore = s; best = m; }
  }
  return { version, size: version * 4 + 17, modules: best! };
}

/** Draw a QR code into a 2D context at (x, y) with the given module size,
 * including the mandatory 4-module quiet zone (drawn in `light`). */
export function drawQr(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  ctx: { fillStyle: any; fillRect: (x: number, y: number, w: number, h: number) => void },
  qr: QrCode,
  x: number,
  y: number,
  moduleSize: number,
  dark = "#000000",
  light = "#ffffff",
): void {
  const total = qr.size + 8;
  ctx.fillStyle = light;
  ctx.fillRect(x, y, total * moduleSize, total * moduleSize);
  ctx.fillStyle = dark;
  for (let r = 0; r < qr.size; r++) {
    for (let c = 0; c < qr.size; c++) {
      if (qr.modules[r]![c]) ctx.fillRect(x + (c + 4) * moduleSize, y + (r + 4) * moduleSize, moduleSize, moduleSize);
    }
  }
}

// Alpha 0-4 is weak antialias coverage; alpha 5-255 is strong support.
// Compare the same mask in both directions, not absolute opacity values.
// A crossing by at most ANTIALIAS_TOLERANCE alpha steps (e.g. 4 <-> 5) is
// edge-coverage quantization from a recoloured fill, not new or lost mass.
export const STRONG_ALPHA = 5;
export const ANTIALIAS_TOLERANCE = 2;
export function strongAlphaSupportChanged(before, after) {
  return (before >= STRONG_ALPHA) !== (after >= STRONG_ALPHA) &&
    Math.abs(after - before) > ANTIALIAS_TOLERANCE;
}

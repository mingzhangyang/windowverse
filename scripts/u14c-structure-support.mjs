// Alpha 0-4 is weak antialias coverage; alpha 5-255 is strong support.
// Compare the same mask in both directions, not absolute opacity values.
export function strongAlphaSupportChanged(before, after) {
  return (before > 4) !== (after > 4);
}

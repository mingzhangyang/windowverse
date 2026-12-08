// U16a: compact, deterministic emergency masks for numerals and symbols.
// Production font rasterization remains the preferred path.
export const SYMBOL_ALIASES: Record<string, string> = {
  "❤": "♥", "❤️": "♥", "❤︎": "♥", "♥️": "♥", "♥︎": "♥",
  "♡️": "♡", "♡︎": "♡", "⭐": "★", "⭐️": "★", "⭐︎": "★", "★️": "★", "★︎": "★",
};

const DIGITS = [
  [".###.", "##.##", "##.##", "##.##", "##.##", "##.##", ".###."],
  ["..#..", ".##..", "..#..", "..#..", "..#..", "..#..", ".###."],
  [".###.", "##.##", "...##", "..##.", ".##..", "##...", "#####"],
  ["####.", "...##", "...##", ".###.", "...##", "...##", "####."],
  ["...#.", "..##.", ".###.", "##.#.", "#####", "...#.", "...#."],
  ["#####", "##...", "##...", "####.", "...##", "##.##", ".###."],
  [".###.", "##...", "##...", "####.", "##.##", "##.##", ".###."],
  ["#####", "...##", "...##", "..##.", "..##.", ".##..", ".##.."],
  [".###.", "##.##", "##.##", ".###.", "##.##", "##.##", ".###."],
  [".###.", "##.##", "##.##", ".####", "...##", "...##", ".###."],
];
const BLANK = ".".repeat(16);
function digitMask(rows: string[]): string[] {
  return [BLANK, ...rows.flatMap(row => {
    const expanded = "..." + [...row].map(c => c + c).join("") + "...";
    return [expanded, expanded];
  }), BLANK];
}

// A hollow heart must not become the filled heart in fallback mode.
const OUTLINE = [
  "................", "..####....####..", ".##..##..##..##.",
  ".#....####....#.", ".#............#.", ".#............#.",
  "..#..........#..", "...#........#...", "....#......#....",
  ".....#....#.....", "......#..#......", ".......##.......",
  "................", "................", "................", "................",
];
// The same silhouette with the interior lit. Preserve the negative space
// between the two lobes, and use the same baseline as the outline.
const FILLED = OUTLINE.map(row => {
  const a = row.indexOf("#"), b = row.lastIndexOf("#");
  return a < 0 ? row : row.slice(0, a) + "#".repeat(b - a + 1) + row.slice(b + 1);
});
// Keep the indentation between lobes in the top two ink rows.
FILLED[1] = OUTLINE[1]!;
FILLED[2] = ".######..######.";

export const SYMBOL_MASKS: Record<string, string[]> = {
  "♡": OUTLINE, "♥": FILLED,
  ...Object.fromEntries(DIGITS.map((rows, i) => [String(i), digitMask(rows)])),
};

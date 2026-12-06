import type { Building } from "./city";

export type NoirVolume = "monolith" | "plinth";

/** Select at most one tall anchor on either flank of the display cluster.
 * Pick the tallest suitable plot, keeping the original order for ties.
 * Empty/aspect-cropped flanks stay empty rather than crowding the message. */
export function selectNoirMonoliths(buildings: readonly Building[]): Set<string> {
  const display = buildings.filter(b => b.isDisplay);
  const anchors = new Set<string>();
  if (!display.length) return anchors;
  const lo = Math.min(...display.map(b => b.x));
  const hi = Math.max(...display.map(b => b.x + b.width));
  let left: Building | undefined, right: Building | undefined;
  for (const b of buildings) {
    if (b.isDisplay || b.stratum === "display" || b.width < 40 || b.height < 150) continue;
    if (b.x + b.width <= lo && (!left || b.height > left.height)) left = b;
    if (b.x >= hi && (!right || b.height > right.height)) right = b;
  }
  if (left) anchors.add(left.id);
  if (right) anchors.add(right.id);
  return anchors;
}

/** A genuinely windowless sculpture, not an office with blackened lights.
 * Its new footprint fits inside the old plot. Preserve the old horizontal
 * and vertical firework obstacle envelope and keep display objects exact. */
export function composeNoirVolume(b: Building, anchor: boolean, rnd: () => number): Building {
  if (b.isDisplay || b.stratum === "display") return b;
  const monolith = anchor && b.width >= 40 && b.height >= 150;
  const fraction = monolith ? 0.50 + rnd() * 0.16 : 0.66 + rnd() * 0.20;
  const width = Math.min(b.width, Math.max(1, Math.round(b.width * fraction)));
  const height = Math.min(b.height, Math.max(1, Math.round(monolith
    ? b.height * (0.80 + rnd() * 0.15)
    : Math.min(52, b.height * (0.19 + rnd() * 0.17)))));
  return {
    ...b, x: b.x + (b.width - width) / 2, width, height,
    type: monolith ? "office" : "low-rise", material: "concrete", facade: "grid", roof: "flat",
    antennaHeight: 0, noirVolume: monolith ? "monolith" : "plinth",
    fireworkRoofEnvelope: b.height + b.antennaHeight,
    fireworkRoofSpan: { x: b.x, width: b.width },
    // Decorative volumes have no floor/window grid. The renderer only
    // visits real window cells; no fake off lamps or per-frame flicker.
    floors: 0, windowRows: 0, windowCols: 0, windows: [],
    ambientLight: { ...b.ambientLight, level: 0 },
  };
}

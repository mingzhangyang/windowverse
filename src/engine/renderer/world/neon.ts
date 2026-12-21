// U26f · 霓虹天轨: crowns, station lobbies, the sky guideway and its train.
//
// Materials live in neonShaders.ts (kinds 30+). The generic grid attribute
// of kinds >= 20 tapers or pitches a box (harborVertex); pane.x marks the
// instances that ride the guideway and pane.y is the deck's rise per world
// unit, so the vertex shader moves a car along the incline from one
// uniform (trainX).
import type { NeonRoof } from "../../city/neonArchitecture";

const PANEL = 30, LIGHT = 31, BODY = 32;
/** Tones of LIGHT. */
const CYAN = 0, VIOLET = 1, PINK = 2, SILVER = 3, GLASS = 4;

/** Half the guideway's length either side of the skyline centre. */
export const DECK_HALF = 2400;
const CAR = 62, PITCH = 70, CARS = 3;
/** Full train length: three cars at their pitch, couplers included. */
export const TRAIN_LENGTH = PITCH * (CARS - 1) + CAR;
/** The 2D train crosses its frame in 8 s at 1.2 widths plus its own
 *  length; this speed keeps that pace in world units (width 1300). */
const SPEED = 221;
/** Ground-to-deck height of the bridge girders and the deck plate. */
const GIRDER = 8, SLAB = 2;

export interface Station { x: number; h: number; z: number; w: number; d: number; light: number }

/** Where the train's centre is, relative to the skyline centre: left to
 *  right, wrapping from past the left end to past the right end. The
 *  seeking-safe clock is the show time; low motion parks it mid-span. */
export function neonTrainOffset(ms: number, reduced: boolean): number {
  const length = 2 * DECK_HALF + TRAIN_LENGTH;
  const period = length / SPEED * 1000;
  const phase = ((reduced ? 0 : ms) / period + 0.5) % 1;
  return phase * length - length / 2;
}

export interface Deck {
  /** Rise per world unit along +x, and the deck's top at x = 0. */
  slope: number; top: (x: number) => number; z: number;
}

/** The deck joins the two interchanges at the tops of their lobbies. */
export function neonDeck(stations: readonly Station[]): Deck | null {
  if (stations.length < 2) return null;
  const a = stations[0]!, b = stations[stations.length - 1]!;
  const slope = (b.h - a.h) / (b.x - a.x);
  const base = a.h + LOBBY_DECK;
  return { slope, top: (x) => base + slope * (x - a.x), z: (a.z + b.z) / 2 };
}
/** Height of the deck above an interchange's facade top, and of its lobby. */
const LOBBY_DECK = 8;
export const LOBBY = 31;
/** The tallest part of a car above the deck's top: the roof's pantographs. */
export const CAR_TOP = 19.4;

function part(batch: number[], cx: number, base: number, cz: number, width: number, height: number,
  depth: number, kind: number, tone = 0, pitch = 0, ride = 0, slope = 0) {
  batch.push(cx, base + height / 2, cz, kind, width, height, depth, tone,
    0, 0, pitch, 0, ride, slope, 0, 0);
}

/** One tower's crown. `x`, `z` are the footprint centre; `h` the facade top. */
export function neonBuilding(batch: number[], x: number, h: number, z: number, w: number, d: number,
  roof: NeonRoof, station: Station | null): void {
  const front = z + d / 2;
  const side = (u: number) => x - w / 2 + (roof.facing === 1 ? u : 1 - u) * w;
  const rise = roof.rise;
  // A dark cornice with a thin lit lip.
  part(batch, x, h, z, w + 3, 1.6, d + 3, PANEL);
  part(batch, x, h + .8, front + 1.6, w + 3, .5, .4, LIGHT, CYAN);
  let base = h + 1.6;
  if (station) {
    // The lobby the guideway runs through: a solid box that hides the
    // train between its two ends, with a glazed band facing the water.
    const lobby = LOBBY;
    part(batch, x, h, z, w + 6, lobby, d + 6, PANEL);
    const lip = station.light;
    part(batch, x, h + lobby - 1, front + 3.4, w + 7, .9, .5, LIGHT, lip);
    part(batch, x, h + 2.6, front + 3.4, w + 7, .7, .5, LIGHT, VIOLET);
    const cells = 5, pane = w * .13;
    for (let i = 0; i < cells; i++) {
      const px = x - w / 2 + w * (i + .5) / cells;
      part(batch, px, h + 7.5, front + 3.3, pane, 9, .5, LIGHT, i === 2 ? lip : GLASS);
    }
    base = h + lobby;
  }
  if (roof.kind === "split") {
    const left = side(.08), mid = side(.5), right = side(.94);
    const tier = (a: number, b: number, top: number) => {
      const cx = (a + b) / 2, width = Math.abs(b - a);
      if (top <= base) return;
      part(batch, cx, base, z, width, top - base, d * .86, PANEL);
      part(batch, cx, top - .5, front - d * .07 + .3, width, 1, .4, LIGHT, CYAN);
    };
    tier(left, mid, Math.max(base + 5, h + rise * .58));
    tier(mid, right, Math.max(base + 5, h + rise));
    return;
  }
  if (roof.kind === "cantilever") {
    // A thin sky deck across the whole plot.
    const thick = Math.max(2, rise * .4);
    part(batch, x, base, z, w, thick, d, PANEL);
    part(batch, x, base + thick - .5, front + .3, w, 1, .4, LIGHT, CYAN);
    return;
  }
  // Blade: a single pitch rising from half height at one end to full
  // height at the other. The slab is as tall as the crown plus a metre,
  // centred so its lower edge stays inside the tower under the roof.
  const near = side(.06), far = side(.94);
  const slope = rise * .5 / (far - near) * (roof.facing === 1 ? 1 : -1);
  const centre = (near + far) / 2, topCentre = h + rise * .75, tall = rise + 1;
  part(batch, centre, topCentre - tall, z, Math.abs(far - near), tall, d * .86, PANEL, 0, slope);
  part(batch, centre, topCentre - .7, front - d * .07 + .3, Math.abs(far - near), 1, .4, LIGHT, CYAN, slope);
}

/** The deck, its lights and the three-car train at its home pose. */
export function neonGuideway(batch: number[], cx: number, deck: Deck): void {
  const { slope, top, z } = deck;
  const length = 2 * DECK_HALF;
  const y = top(cx) - SLAB;
  part(batch, cx, y - GIRDER, z, length, GIRDER, 14, PANEL, 0, slope);
  part(batch, cx, y, z, length, SLAB, 17, PANEL, 0, slope);
  // Cyan along the top of the deck's front edge, violet under the girder.
  part(batch, cx, y + SLAB - .2, z + 8.6, length, 1.1, .5, LIGHT, CYAN, slope);
  part(batch, cx, y - GIRDER + 1.6, z + 7.2, length, 1, .4, LIGHT, VIOLET, slope);
  // Silver ties, one every 54 units.
  const first = Math.ceil((cx - DECK_HALF) / 54);
  for (let i = first; i * 54 < cx + DECK_HALF; i++) {
    const x = i * 54;
    part(batch, x, top(x) - .4, z + 8.5, 5, 1, .6, LIGHT, SILVER, slope);
  }

  for (let i = 0; i < CARS; i++) {
    const cxCar = cx + (1 - i) * PITCH, base = top(cxCar) + .4;
    const car = (dx: number, dy: number, dz: number, w: number, h: number, d: number, kind: number, tone = 0) =>
      part(batch, cxCar + dx, base + dy, z + dz, w, h, d, kind, tone, slope, 1, slope);
    car(0, 0, 0, CAR, 16, 13, BODY);
    car(0, 16, 0, CAR - 6, 1.4, 11, PANEL);
    for (const dx of [-18, 14]) car(dx, 17.4, 0, 9, 2, 6, PANEL);
    car(0, 2.2, 6.7, CAR - 2, 1, .3, LIGHT, VIOLET);
    for (let j = 0; j < 6; j++) car(-25 + 10 * j, 8, 6.7, 7, 5, .3, LIGHT, j === 3 && i === 1 ? SILVER : CYAN);
    if (i === 0) car(CAR / 2 - .2, 5.5, 0, .6, 4, 6, LIGHT, SILVER);
    if (i === CARS - 1) car(-CAR / 2 + .2, 5.5, 0, .6, 3, 5, LIGHT, PINK);
  }
}

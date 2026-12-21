// U26f · One world-space city for every frame shape.
//
// The engine builds the City from the blueprint's landscape
// composition (`worldConfig` pins the show to 16:9). This module places that
// City in world space once: x from the blueprint, setback and footprint depth
// as real depth, heights as authored. 16:9, 1:1, 9:16 and 4:5 only choose a
// camera (camera.ts). Pane keys and their order follow City.windows, so the
// engine's FrameResult drives the facades unchanged.
import { winterBuilding } from "./winterBuildings";
import { addTrain } from "./train";
import { addBeacons, addPromenade, addTraffic } from "./street";
import { moonlitBuilding } from "./moonlit";
import { neonBuilding, neonDeck, neonGuideway, type Station } from "./neon";
import { harborBuilding, harborQuay, type Beacon } from "./harbor";
import type { Building, City } from "../../city/city";
import { mulberry32 } from "../../city/city";
import type { CityComposition } from "../../city/cityBlueprint";
import type { ShowConfig } from "../../config/showConfig";

/** The aspect the world city is generated at, whatever the output frame. */
export const WORLD_ASPECT = "16:9";
/** Lit-pane atlas width; pane i lives at texel (i % 256, i / 256). */
export const atlasWidth = 256;
/** Floats per instance: centre + kind, size + parameter, grid, pane. */
export const stride = 16;
export const waterY = -7;
/** The near promenade the camera stands behind, measured from the water's edge. */
export const nearBankZ = 700;

/** Keep the pages already directed for the output aspect. Only the city's
 *  geometry and pane mapping use the landscape composition. */
export function worldConfig(cfg: ShowConfig): ShowConfig {
  return { ...cfg, aspectRatio: WORLD_ASPECT };
}

/** World units per blueprint unit across the skyline and in depth. The 2D
 *  player draws a blueprint's landscape shot with horizontal pixels at this
 *  fraction of vertical ones (sceneProjection: W / worldWidth against
 *  0.74 H / worldHeight). Applying it once keeps every facade, pane and
 *  glyph at the proportions the blueprint was authored for, and the world
 *  stays isotropic from then on. Heights stay in blueprint units. */
export function horizontalScale(shot: Pick<CityComposition, "worldWidth">, worldHeight: number): number {
  return (16 / 9) * worldHeight / (0.74 * shot.worldWidth);
}

export interface Facade {
  /** World x of the facade's left edge, its top (y) and front plane (z). */
  left: number; top: number; z: number;
  /** First pane's top-left corner, measured from the facade's top-left. */
  ox: number; oy: number;
  pitchX: number; pitchY: number; paneW: number; paneH: number;
  cols: number; rows: number;
}

export interface World {
  winter: boolean;
  /** 静夜留白: quiet materials, no far districts or promenade furniture. */
  noir: boolean;
  /** 霓虹天轨: the guideway train rides trainX (neonTrainOffset). */
  neon: boolean;
  beacon?: Beacon;
  instances: Float32Array;
  /** Instances from here on belong to the shore program (SHORE). */
  shoreStart: number;
  /** Pane key (`buildingId:row:col`) → atlas index, in City.windows order. */
  indices: Map<string, number>;
  facades: Map<string, Facade>;
  scale: number;
  /** Composition centre (including the lighthouse) and message facade plane. */
  cx: number; plane: number;
  /** Extent of the message towers, including their crowns. */
  textLeft: number; textRight: number; textTop: number;
  /** textRight − textLeft: what the narrow frame shapes are sized from. */
  textWidth: number;
  lampSpacing: number; lampZ: number;
}

/** Height a building's authored crown adds above its roof line, whichever
 *  theme's roof it carries. */
export function crownRise(b: Building): number {
  return (b.decoRoof ?? b.winterRoof ?? b.harborRoof ?? b.moonlitRoof ?? b.neonRoof)?.rise ?? 0;
}

export function buildWorld(city: City): World {
  const plan = city.blueprint;
  if (!plan || !plan.key.endsWith(":landscape")) {
    throw Error("U26f 需要蓝图城市的横幅构图（worldConfig）");
  }
  const winter = plan.theme.id === "winter-letter";
  const neon = plan.theme.id === "neon-future";
  const noir = plan.theme.id === "minimal-noir";
  const stations: Station[] = [];
  const shot = plan.composition;
  if (shot.skyline.length !== city.buildings.length) throw Error("蓝图与城市不一致");
  const K = horizontalScale(shot, city.worldHeight);
  const boxes: number[] = [];
  let beacon: Beacon | undefined;
  const indices = new Map<string, number>();
  const facades = new Map<string, Facade>();
  function box(x: number, y: number, z: number, w: number, h: number, d: number, kind: number, value = 0) {
    boxes.push(x, y, z, kind, w, h, d, value, 0, 0, 0, 0, 0, 0, 0, 0);
  }
  const display = city.buildings.filter((b) => b.isDisplay);
  const plane = -Math.min(...shot.skyline.filter((p) => p.role === "display").map((p) => p.setback)) * K;
  const textLeft = Math.min(...display.map((b) => b.x)) * K;
  const textRight = Math.max(...display.map((b) => b.x + b.width)) * K;
  const textTop = Math.max(...display.map((b) => b.height + crownRise(b)));
  const lampSpacing = 28, lampZ = plane / 2;

  city.buildings.forEach((b: Building, i) => {
    const plot = shot.skyline[i]!;
    if (plot.id !== b.id) throw Error(`蓝图顺序不一致：${b.id}`);
    const left = b.x * K, w = b.width * K, h = b.height;
    const front = -plot.setback * K, d = plot.footprintDepth * K;
    const x = left + w / 2, z = front - d / 2;
    const first = b.windows[0];
    if (first) {
      const facade: Facade = {
        left, top: h, z: front, ox: first.x * K, oy: first.y,
        pitchX: (b.windowWidth + b.windowGapX) * K, pitchY: b.windowHeight + b.windowGapY,
        paneW: b.windowWidth * K, paneH: b.windowHeight, cols: b.windowCols, rows: b.windowRows,
      };
      facades.set(b.id, facade);
      boxes.push(x, h / 2, z, b.isDisplay ? 1 : 2, w, h, d, b.windowRows,
        facade.ox, facade.oy, facade.pitchX, facade.pitchY,
        facade.paneW, facade.paneH, b.windowCols, indices.size);
      for (const win of b.windows) indices.set(`${b.id}:${win.row}:${win.col}`, indices.size);
    } else {
      box(x, h / 2, z, w, h, d, noir ? (plot.noirVolume === "monolith" ? 40 : 41) : 7);
    }
    if (noir) {
      box(x, waterY / 2, z, w, -waterY, d, 41);
      // Message towers carry one pale line down the left edge and one
      // along the top, as the 2D painter does; nothing else is added.
      if (b.isDisplay) {
        box(x - w / 2 + 0.7, h / 2, z + d / 2 + 0.3, 1.4, h, 0.5, 4, 0.34);
        box(x, h - 0.7, z + d / 2 + 0.3, w, 1.4, 0.5, 4, 0.34);
      }
      return;
    }
    if (winter && b.winterRoof) {
      winterBuilding(boxes, x, h, z, w, d, b.winterRoof, plot.role === "landmark", i);
      return;
    }
    if (b.harborRoof) {
      const lens = harborBuilding(boxes, x, h, z, w, d, b.harborRoof, K);
      if (lens) beacon = lens;
      return;
    }
    // Bronze piers within the blind margins, a cornice and a shallow lobby.
    const pier = Math.min(3.4, (first?.x ?? 4) * K * 0.8);
    const trim = neon ? 0.22 : b.isDisplay ? 1 : plot.material === "metal" ? 0.8 : 0.36;
    for (const side of [-1, 1]) box(x + side * (w - pier) / 2, h / 2, front, pier, h + 2, 4, 9, trim);
    if (!neon) box(x, h + 0.8, z, w + 3, 1.6, d + 3, 9, trim);
    if (plot.role === "landmark") {
      box(x, 9, front + 6, w + 10, 18, 12, 10, 0.45);
      box(x, 18, front + 6.5, w + 12, 2, 14, 9, 0.53);
    } else if (b.isDisplay) {
      box(x, 4.5, front + 1.6, w - 2 * pier, 9, 3.2, 10, (i * 0.37) % 1);
    }
    if (neon && b.neonRoof) {
      const interchange = plot.role === "landmark" ? { x, h, z, w, d, light: stations.length ? 0 : 2 } : null;
      if (interchange) stations.push(interchange);
      neonBuilding(boxes, x, h, z, w, d, b.neonRoof, interchange);
      return;
    }
    if (b.moonlitRoof) {
      moonlitBuilding(boxes, x, h, z, w, d, b.moonlitRoof);
      return;
    }
    const roof = b.decoRoof;
    if (!roof) return;
    const tiers = roof.kind === "finial" ? [0.88, 0.62, 0.34, 0.065] :
      roof.kind === "lantern" ? [0.91, 0.66] : [0.88, 0.61, 0.32];
    const rise = roof.rise / tiers.length;
    tiers.forEach((r, k) => {
      box(x, h + (k + 0.5) * rise, z, w * r, rise, d * r, 3, k);
      box(x, h + (k + 1) * rise, z, w * r + 1.2, 1.25, d * r + 1.2, 4, 0.54 + 0.31 * k);
    });
  });

  const deck = neon ? neonDeck(stations) : null;
  if (deck) neonGuideway(boxes, (textLeft + textRight) / 2, deck);

  const cx = (textLeft + (beacon ? beacon.x + 36 : textRight)) / 2;
  // Far districts recede into haze behind the blueprint skyline. Their
  // windows are a filtered pattern on each wall, not panes.
  const rnd = mulberry32("u26f-world:background");
  const back = Math.min(...shot.skyline.map((p) => -(p.setback + p.footprintDepth) * K));
  if (!noir) for (let row = 0; row < 3; row++) for (let i = -13; i <= 13; i++) {
    const x = cx + i * 126 + 40 * rnd();
    const h = beacon ? 34 + (66 + row * 48) * rnd() : 75 + (96 + row * 50) * rnd();
    const w = 60 + 55 * rnd(), tone = rnd();
    const z = back - 200 - row * 240 + (beacon ? 126 * (rnd() - .5) : 0);
    box(x, h / 2, z, w, h, 80, 5, tone);
    if (winter) {
      const rise = 10 + 20 * tone;
      boxes.push(x, h + rise / 2, z, 14, w + 1, rise, 81, 0, .55, 1, 0, 0, 0, 0, 0, 0);
    } else if (tone > 0.6) box(x + w * 0.1, h + 6, z, w * 0.63, 12, 54, 5, tone);
  }
  // Flank the blueprint skyline so wide and oblique shots never run out of city.
  const span = shot.worldWidth * K;
  if (!noir) for (const side of [-1, 1]) for (let i = 0; i < 12; i++) {
    const h = beacon ? 44 + 56 * rnd() : 82 + 115 * rnd();
    const x = side < 0 ? -60 - 112 * i : span + 60 + 112 * i;
    box(x, h / 2, back - 60, 76, h, 98, 5, rnd());
  }
  // Land behind the water's edge, the quay wall, the river and promenade lamps.
  // Noir stands in open water: the river reaches the horizon, with no
  // land behind the towers, no quay wall and no promenade in front.
  if (!noir) {
    box(cx, -6, -3000, 12000, 12, 6000, 6);
    box(cx, -4, 0, 9000, 8, 2, 7, 1);
  }
  if (noir) box(cx, waterY - 1, -2500, 12000, 2, 8000, 11);
  else box(cx, waterY - 1, nearBankZ / 2, 9000, 2, nearBankZ, 11);
  const lamps = Math.ceil(3000 / lampSpacing);
  for (let i = -lamps; i < lamps && !noir; i++) {
    const lx = (i + 0.5) * lampSpacing;
    if (Math.abs(lx - cx) > 3000) continue;
    box(lx, 6, lampZ, 1, 12, 1, 7);
    box(lx, 12, lampZ, 2.3, 2, 2.3, 4, 2.4 + 1.4 * Math.sin(lx * 0.041));
  }
  // The near promenade: a low wall, trees and lamps below the readable
  // region of every frame. The camera stands behind it, never over it.
  if (!noir) box(cx, -2.5, nearBankZ + 600, 9000, 9, 1200, 6);
  if (winter) {
    addTrain(boxes, cx, textRight - textLeft, nearBankZ);
  } else if (beacon) {
    harborQuay(boxes, cx, nearBankZ, beacon);
  } else if (!noir) {
    addPromenade(boxes, cx, nearBankZ);
  }
  if (!noir) addTraffic(boxes, cx, lampZ, winter ? 16 : beacon ? 14 : 46);
  if (!noir && !winter && !beacon) {
    addBeacons(boxes, city.buildings.map((b, i) => {
      const plot = shot.skyline[i]!;
      return { x: (b.x + b.width / 2) * K, y: b.isDisplay ? 0 : b.height + crownRise(b), z: -(plot.setback + plot.footprintDepth / 2) * K };
    }));
  }
  // City first, then the near bank, its trees and the traffic.
  const city3d: number[] = [], shore: number[] = [];
  for (let i = 0; i < boxes.length; i += stride) {
    const kind = boxes[i + 3]!;
    const near = kind === 8 || kind >= 50 || (kind === 6 && boxes[i + 2]! > nearBankZ);
    const list = near ? shore : city3d;
    for (let k = 0; k < stride; k++) list.push(boxes[i + k]!);
  }
  return {
    shoreStart: city3d.length / stride,
    winter, noir, neon: neon && !!deck, beacon, instances: new Float32Array([...city3d, ...shore]), indices, facades, scale: K, cx, plane,
    textLeft, textRight, textWidth: textRight - textLeft, textTop, lampSpacing, lampZ,
  };
}

/** World-space rectangle of one pane on its facade's front plane. */
export function paneRect(world: World, key: string) {
  const at = key.lastIndexOf(":"), mid = key.lastIndexOf(":", at - 1);
  const f = world.facades.get(key.slice(0, mid));
  if (!f) return null;
  const row = Number(key.slice(mid + 1, at)), col = Number(key.slice(at + 1));
  const x = f.left + f.ox + col * f.pitchX, y = f.top - f.oy - row * f.pitchY;
  return { x0: x, x1: x + f.paneW, y0: y - f.paneH, y1: y, z: f.z };
}

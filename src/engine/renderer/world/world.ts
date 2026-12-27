// U26f · One world-space city for every frame shape.
//
// The engine builds the City from the blueprint's landscape
// composition (`worldConfig` pins the show to 16:9). This module places that
// City in world space once: x from the blueprint, setback and footprint depth
// as real depth, heights as authored. 16:9, 1:1, 9:16 and 4:5 only choose a
// camera (camera.ts). Pane keys and their order follow City.windows, so the
// engine's FrameResult drives the facades unchanged.
import { addResidences, addWaterfront, crownHeight, podiumHeight, rowScale } from "./waterfront";
import { winterBuilding } from "./winterBuildings";
import { addDistrict } from "./district";
import { addTrain } from "./train";
import { addBeacons, addPromenade, addTraffic } from "./street";
import { moonlitBuilding } from "./moonlit";
import { neonBuilding } from "./neon";
import { harborBuilding, harborQuay, type Beacon } from "./harbor";
import type { Building, City } from "../../city/city";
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
  waterfront?: boolean;
  winter: boolean;
  /** 静夜留白: quiet materials, no far districts or promenade furniture. */
  noir: boolean;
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

export function buildWorld(city: City, residential = false): World {
  const plan = city.blueprint;
  if (!plan || !plan.key.endsWith(":landscape")) {
    throw Error("U26f 需要蓝图城市的横幅构图（worldConfig）");
  }
  const winter = plan.theme.id === "winter-letter";
  const neon = plan.theme.id === "neon-future";
  const noir = plan.theme.id === "minimal-noir";
  const shot = plan.composition;
  if (shot.skyline.length !== city.buildings.length) throw Error("蓝图与城市不一致");
  // Only change the projected grid. The original logical rows, keys and
  // atlas offsets are also used by the timeline, picker and fallback.
  const waterfront = residential && plan.theme.id === "midnight-gold";
  const K = waterfront ? 1.085 : horizontalScale(shot, city.worldHeight);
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
  const height = (b: Building) => !waterfront ? b.height :
    b.isDisplay ? podiumHeight + b.height * rowScale : b.height * .67;
  const textTop = Math.max(...display.map((b) => height(b) + (waterfront ? crownHeight(b.id) : crownRise(b))));
  const lampSpacing = waterfront ? 61 : 28, lampZ = waterfront ? -1.65 : plane / 2;

  city.buildings.forEach((b: Building, i) => {
    const plot = shot.skyline[i]!;
    if (plot.id !== b.id) throw Error(`蓝图顺序不一致：${b.id}`);
    const sx = waterfront && b.isDisplay ? K * .935 : K;
    const w = b.width * sx, left = b.x * K + (b.width * K - w) / 2, h = height(b);
    const sy = !waterfront ? 1 : b.isDisplay ? rowScale : .67;
    const front = -plot.setback * K - (waterfront && !b.isDisplay ? 320 : 0), d = plot.footprintDepth * K;
    const x = left + w / 2, z = front - d / 2;
    const first = b.windows[0], firstIndex = indices.size;
    if (first) {
      const facade: Facade = {
        left, top: h, z: front, ox: first.x * sx, oy: first.y * sy,
        pitchX: (b.windowWidth + b.windowGapX) * sx, pitchY: (b.windowHeight + b.windowGapY) * sy,
        paneW: b.windowWidth * sx, paneH: b.windowHeight * sy, cols: b.windowCols, rows: b.windowRows,
      };
      facades.set(b.id, facade);
      boxes.push(x, h / 2, z, b.isDisplay ? 1 : 2, w, h, d, b.windowRows,
        facade.ox, facade.oy, facade.pitchX, facade.pitchY,
        facade.paneW, facade.paneH, b.windowCols, firstIndex);
      for (const win of b.windows) indices.set(`${b.id}:${win.row}:${win.col}`, indices.size);
    } else {
      box(x, h / 2, z, w, h, d, noir ? (plot.noirVolume === "monolith" ? 40 : 41) : 7);
    }
    if (waterfront) {
      if (b.isDisplay) addResidences(boxes, b.id, facades.get(b.id)!, w, d, firstIndex);
      return;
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
      neonBuilding(boxes, x, h, z, w, d, b.neonRoof);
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
      box(x, h + (k + 1) * rise, z, w * r + 1.2, 1.25, d * r + 1.2, 4, 0.3 + 0.16 * k);
    });
  });

  const cx = (textLeft + (beacon ? beacon.x + 36 : textRight)) / 2;
  const back = Math.min(...shot.skyline.map((p) => -(p.setback + p.footprintDepth) * K));
  if (waterfront) addWaterfront(boxes, cx, plane);
  if (!noir) addDistrict(boxes, {
    quarter: winter ? "gabled" : beacon ? "docks" : "highrise",
    left: 0, right: shot.worldWidth * K, back: waterfront ? back - 320 : back, textLeft, textRight, textTop,
  });
  // Land behind the water's edge, the quay wall, the river and promenade lamps.
  // Noir stands in open water: the river reaches the horizon, with no
  // land behind the towers, no quay wall and no promenade in front.
  if (!noir) {
    box(cx, -6, -3000, 12000, 12, 6000, 6);
    box(cx, -4, 0, 9000, 8, 2, 7, 1);
  }
  if (noir) box(cx, waterY - 1, -2500, 12000, 2, 8000, 11);
  else {
    const reach = waterfront ? 1450 : nearBankZ;
    box(cx, waterY - 1, reach / 2, 9000, 2, reach, 11);
  }
  const lamps = Math.ceil(3000 / lampSpacing);
  for (let i = -lamps; i < lamps && !noir; i++) {
    const centre = (i + 0.5) * lampSpacing;
    // Match quayLight() in the material, lens and reflection passes.
    const lx = waterfront ? centre + 11 * Math.sin(centre * .038) : centre;
    if (Math.abs(lx - cx) > 3000) continue;
    const pole = waterfront ? 25 : 12;
    box(lx, pole / 2, lampZ, 1, pole, 1, 7);
    box(lx, pole, lampZ, waterfront ? 3.4 : 2.3, waterfront ? 3 : 2, 2.3, 4,
      waterfront ? 1.7 + 1.5 * Math.sin(lx * .041) : 2.4 + 1.4 * Math.sin(lx * 0.041));
  }
  // The near promenade: a low wall, trees and lamps below the readable
  // region of every frame. The camera stands behind it, never over it.
  if (!noir && !waterfront) box(cx, -2.5, nearBankZ + 600, 9000, 9, 1200, 6);
  if (winter) {
    addTrain(boxes, cx, textRight - textLeft, nearBankZ);
  } else if (beacon) {
    harborQuay(boxes, cx, nearBankZ, beacon);
  } else if (!noir && !waterfront) {
    addPromenade(boxes, cx, nearBankZ);
  }
  if (!noir) addTraffic(boxes, cx, lampZ, winter ? 16 : beacon ? 14 : 46);
  if (!noir && !winter && !beacon && !waterfront) {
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
    waterfront, winter, noir, beacon, instances: new Float32Array([...city3d, ...shore]), indices, facades, scale: K, cx, plane,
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

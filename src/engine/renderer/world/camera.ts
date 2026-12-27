// U26f · Cameras over one world city.
//
// Every frame shape uses the same fixed eye across the river. Its pitch is
// zero, so facades stay vertical and the message plane maps to the screen
// by scale and offset only; a vertical lens shift (as in architectural
// photography) places the waterline. Frame shapes differ only in focal
// length and shift. The aerial shot descends onto that pose and then
// drifts slowly sideways.
import { horizontalScale, type World } from "./world";

export type View = "fixed" | "film";
export type Shape = "landscape" | "square" | "portrait" | "poster";
export interface Framing {
  /** World units visible across the frame at the message plane. */
  span: number;
  /** Foot of the message towers, as a fraction of frame height from the top. */
  base: number;
}

/** Eye height above the water's edge and distance from the message plane. */
export const EYE_Y = 120;
export const DISTANCE = 1160;
/** Landing time of the aerial shot, and its full length. */
export const LAND_MS = 2400;
export const FILM_MS = 15000;
export const NEAR = 40, FAR = 8000;

/** Landscape shows the whole waterfront as the 2D shot does; the narrower
 *  frames keep all four message towers with a margin either side. */
export const FRAMINGS: Readonly<Record<Shape, Framing>> = {
  landscape: { span: 1300, base: 0.755 },
  square: { span: 700, base: 0.76 },
  portrait: { span: 660, base: 0.70 },
  poster: { span: 680, base: 0.72 },
};

/** The message width, in world units, that the spans above were tuned for:
 *  鎏金水岸's four message towers (blueprint x 504 to 1356). Every other
 *  city sizes its narrow frames by the same ratio to its own message width,
 *  so a pane keeps its on-screen size relative to the tower it belongs to. */
export const REFERENCE_TEXT_WIDTH = 852 * horizontalScale({ worldWidth: 1880 }, 540);

/** Same thresholds as framingForAspect and the blueprint poster rule. */
export function shapeFor(aspect: number): Shape {
  if (!(aspect > 0)) throw RangeError("画幅无效");
  if (aspect >= 1.24) return "landscape";
  if (aspect > 1 / 1.24) return "square";
  return aspect >= 0.75 ? "poster" : "portrait";
}
/** The frame for `aspect`. `textWidth` is the city's message width; leave it
 *  out for 鎏金水岸. Landscape always shows the whole waterfront, which is
 *  the same width in every blueprint (their world widths are normalised). */
export function framingFor(aspect: number, textWidth = REFERENCE_TEXT_WIDTH): Framing {
  const shape = shapeFor(aspect), f = FRAMINGS[shape];
  // Wider than 16:9 keeps the landscape frame height instead of shrinking it.
  if (shape === "landscape") return { ...f, span: f.span * Math.max(1, aspect / (16 / 9)) };
  return { ...f, span: f.span * textWidth / REFERENCE_TEXT_WIDTH };
}

type CameraCity = Pick<World, "cx" | "plane" | "textWidth" | "beacon" | "waterfront">;

/** The harbour entrance sits beyond the last display tower. Frame the
 *  combined waterfront even in portrait, leaving room for the gallery. */
export function cityFraming(world: CameraCity, aspect: number): Framing {
  const frame = framingFor(aspect, world.textWidth);
  if (world.waterfront) {
    const base = shapeFor(aspect) === "landscape" ? .774 : aspect < .75 ? .65 : .71;
    return { span: frame.span, base };
  }
  if (!world.beacon) return frame;
  const span = Math.max(frame.span, 2 * (world.beacon.x - world.cx + 60));
  return { span, base: shapeFor(aspect) === "landscape" ? .66 : frame.base };
}

const smooth = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);
const clamp01 = (t: number) => Math.max(0, Math.min(1, t));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

export class Camera {
  readonly eye = new Float32Array(3);
  /** Column-major rows right, up, forward: view = basis * (p - eye). */
  readonly basis = new Float32Array(9);
  /** NDC = view.xy / view.z * focal + shift. */
  readonly focal = new Float32Array(2);
  readonly shift = new Float32Array(2);
  yaw = 0;
  pitch = 0;

  /** Eye position, yaw (positive looks towards +x), pitch, focal and shift. */
  set(x: number, y: number, z: number, yaw: number, pitch: number, focalX: number, aspect: number, shiftY: number) {
    this.eye.set([x, y, z]);
    this.yaw = yaw; this.pitch = pitch;
    const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
    const f = [sy * cp, sp, -cy * cp];
    const r = [cy, 0, sy];
    const u = [r[1]! * f[2]! - r[2]! * f[1]!, r[2]! * f[0]! - r[0]! * f[2]!, r[0]! * f[1]! - r[1]! * f[0]!];
    this.basis.set([r[0]!, u[0]!, f[0]!, r[1]!, u[1]!, f[1]!, r[2]!, u[2]!, f[2]!]);
    this.focal.set([focalX, focalX * aspect]);
    this.shift.set([0, shiftY]);
  }

  /** Pose for a frame of `aspect` at show time `ms`. */
  move(world: CameraCity, aspect: number, view: View, ms: number) {
    const { span, base } = cityFraming(world, aspect);
    const focalX = 2 * DISTANCE / span;
    const shiftY = 1 - 2 * base + EYE_Y * focalX * aspect / DISTANCE;
    const { cx, plane } = world;
    if (view === "fixed") {
      this.set(cx, EYE_Y, plane + DISTANCE, 0, 0, focalX, aspect, shiftY);
      return this;
    }
    // Descend from high over the eastern river onto the fixed pose, then
    // drift west along the bank, turning back towards the towers.
    const target = 210;
    let yaw: number, dist: number, height: number, pitch: number, shift: number, focal: number;
    if (ms < LAND_MS) {
      const e = smooth(clamp01(ms / LAND_MS));
      const start = { yaw: -0.5, dist: DISTANCE * 1.3, height: 560 };
      yaw = mix(start.yaw, 0, e);
      dist = mix(start.dist, DISTANCE, e);
      height = mix(start.height, EYE_Y, e);
      pitch = mix(Math.atan2(target - start.height, start.dist), 0, e);
      shift = mix(0, shiftY, e);
      focal = mix(focalX * 0.82, focalX, e);
    } else {
      const v = clamp01((ms - LAND_MS) / (FILM_MS - LAND_MS));
      yaw = (world.beacon ? .11 : .2) * smooth(v);
      dist = DISTANCE; height = EYE_Y; pitch = 0; shift = shiftY; focal = focalX;
    }
    this.set(cx - Math.sin(yaw) * dist, height, plane + Math.cos(yaw) * dist, yaw, pitch, focal, aspect, shift);
    return this;
  }

  /** Pixel position (y down) of a world point in a w×h frame, or null behind the eye. */
  project(x: number, y: number, z: number, w: number, h: number) {
    const m = this.basis;
    x -= this.eye[0]!; y -= this.eye[1]!; z -= this.eye[2]!;
    const depth = m[2]! * x + m[5]! * y + m[8]! * z;
    if (depth <= NEAR) return null;
    const nx = (m[0]! * x + m[3]! * y + m[6]! * z) / depth * this.focal[0]! + this.shift[0]!;
    const ny = (m[1]! * x + m[4]! * y + m[7]! * z) / depth * this.focal[1]! + this.shift[1]!;
    return { x: (nx + 1) / 2 * w, y: (1 - ny) / 2 * h };
  }
}

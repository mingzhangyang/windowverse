// U26f phase 2 · The U28 camera track in world coordinates.
//
// Production U28a frames a blueprint letter in three parts (src/engine/
// renderer/camera.ts):
//   opening: a crop that starts 18× into one lit pane and pulls back to the
//            whole skyline (openingZoom), before the first stroke;
//   letter:  one track across all pages (letterCameraAt), a pan, a push and
//            a rise within the composition's travel limits, fitted so the
//            text and the near shore stay clear of each other and the frame;
//   closing: the opening crop in reverse, back into the same pane.
// Here the same clock drives a real camera over the world city:
//   opening and closing dolly the eye along the ray through the pane, so the
//            pane stays where the skyline shot puts it while the city opens up
//            around it with true parallax, rendered at full resolution;
//   letter:  the push is a dolly, the pan a truck along the bank, the rise a
//            crane up; pitch stays zero, so facades stay vertical, and the lens
//            shift keeps the towers' feet where the frame puts them.
// Reduced motion holds the fixed frame throughout, as production does.
import { letterCameraAt, openingZoom } from "../camera";
import { FULL } from "../../animation/presentation";
import type { CameraTransform } from "../camera";
import { Camera, DISTANCE, EYE_Y, cityFraming, shapeFor, type Shape } from "./camera";
import type { CityBlueprint } from "../../city/cityBlueprint";
import { nearBankZ, paneRect, type World } from "./world";

/** What the track needs from a loaded presentation show. */
export interface Script {
  openingMs: number;
  /** Letter content length: one pass, before the closing. */
  contentMs: number;
  loop: boolean;
  reduced: boolean;
  /** The opening pane (`buildingId:row:col`), or null for none. */
  pane: string | null;
  /** Camera limits per frame shape, from the blueprint composition that
   *  production uses for that shape: a portrait frame travels less. */
  limits: Readonly<Record<Shape, Limits>>;
  /** Every pane that carries text at some point of the letter. */
  text: Iterable<string>;
}

export interface Limits { maxZoom: number; maxPanX: number; maxPanY: number }

export interface Pose {
  x: number; y: number; z: number;
  yaw: number; pitch: number; focal: number; shift: number;
}

/** Highest near-shore silhouette (tree crowns) and its far face. */
export const SHORE_TOP = 38, SHORE_Z = nearBankZ + 4;
/** Clearance in NDC: about 2 px on a 720 px side, like production's fit. */
const MARGIN = 2 / 360;

export type Phase = "opening" | "letter" | "closing" | "fixed";
export interface Track {
  /** Pose at show time `ms` for a frame of `aspect`, applied to `cam`. */
  (cam: Camera, aspect: number, ms: number): Camera;
  poseAt(aspect: number, ms: number): Pose & { phase: Phase; zoom: number };
  /** Text envelope points on their facades. */
  readonly envelope: readonly (readonly [number, number, number])[];
  /** World x the letter frames are centred on: text midpoint or harbour composition centre. */
  readonly centre: number;
  /** The opening pane's centre, if any. */
  readonly focus: readonly [number, number, number] | null;
  /** Close-up shade for a camera already posed at `ms`: the pane's uv
   *  (origin bottom left) and a strength, 0 outside the close-up. */
  spot(cam: Camera, aspect: number, ms: number): readonly [number, number, number];
}

export function apply(cam: Camera, pose: Pose, aspect: number): Camera {
  cam.set(pose.x, pose.y, pose.z, pose.yaw, pose.pitch, pose.focal, aspect, pose.shift);
  return cam;
}

export function createTrack(world: World, script: Script): Track {
  // Envelope: each tower's text panes as one rectangle on its own facade.
  const boxes = new Map<number, [number, number, number, number]>();
  for (const key of script.text) {
    const r = paneRect(world, key);
    if (!r) continue;
    const b = boxes.get(r.z) ?? [Infinity, Infinity, -Infinity, -Infinity];
    boxes.set(r.z, [Math.min(b[0], r.x0), Math.min(b[1], r.y0), Math.max(b[2], r.x1), Math.max(b[3], r.y1)]);
  }
  const envelope: [number, number, number][] = [];
  for (const [z, [x0, y0, x1, y1]] of boxes) envelope.push([x0, y0, z], [x1, y0, z], [x0, y1, z], [x1, y1, z]);
  // The harbour keeps the beacon beside the letter. Elsewhere aim at
  // the text, since a short page can leave whole display towers dark.
  const xs = envelope.map((p) => p[0]);
  const centre = !world.beacon && xs.length ? (Math.min(...xs) + Math.max(...xs)) / 2 : world.cx;
  const r = script.pane ? paneRect(world, script.pane) : null;
  const focus = r ? [(r.x0 + r.x1) / 2, (r.y0 + r.y1) / 2, r.z] as const : null;
  const probe = new Camera();

  /** Letter pose for a production camera transform, before fitting. */
  function letterPose(aspect: number, t: CameraTransform): Pose {
    const { span, base } = cityFraming(world, aspect);
    const focal = 2 * DISTANCE / span;
    const zoom = Math.max(1e-3, t.zoom);
    const d = DISTANCE / zoom;
    // Visible width and height at the message plane at this distance.
    const width = span / zoom, height = width / aspect;
    return {
      x: centre - t.panX * width, y: EYE_Y + t.panY * height, z: world.plane + d,
      yaw: 0, pitch: 0, focal,
      // Keeps the towers' feet at `base` for the dolly; the crane then moves the scene down.
      shift: 1 - 2 * base + EYE_Y * focal * aspect / d,
    };
  }

  /** Whether the text envelope sits inside the frame and above the near shore. */
  function clear(pose: Pose, aspect: number): boolean {
    apply(probe, pose, aspect);
    let bottom = Infinity;
    for (const [x, y, z] of envelope) {
      const p = probe.project(x, y, z, 2, 2);
      if (!p) return false;
      const nx = p.x - 1, ny = 1 - p.y;
      if (Math.abs(nx) > 1 - MARGIN || Math.abs(ny) > 1 - MARGIN) return false;
      bottom = Math.min(bottom, ny);
    }
    if (world.beacon) {
      const { x, y, z } = world.beacon;
      const edge = probe.project(x + 36, y, z, 2, 2);
      if (!edge || edge.x > 2 - MARGIN || edge.y < MARGIN) return false;
    }
    if (!envelope.length) return true;
    const shore = probe.project(pose.x, SHORE_TOP, SHORE_Z, 2, 2);
    return !shore || bottom > 1 - shore.y + MARGIN;
  }

  /** Production transform scaled back, by bisection, until the text is clear. */
  function fitted(aspect: number, t: CameraTransform): Pose {
    const at = (w: number) => letterPose(aspect, { zoom: 1 + (t.zoom - 1) * w, panX: t.panX * w, panY: t.panY * w });
    const full = at(1);
    if (clear(full, aspect)) return full;
    let lo = 0, hi = 1;
    for (let i = 0; i < 14; i++) {
      const mid = (lo + hi) / 2;
      if (clear(at(mid), aspect)) lo = mid; else hi = mid;
    }
    return at(lo);
  }

  /** The pose `zoom`× along the ray from `pose`'s eye to the focus pane. */
  function dolly(pose: Pose, zoom: number): Pose {
    if (!focus || zoom <= 1) return pose;
    const k = 1 / zoom;
    return {
      ...pose,
      x: focus[0] + (pose.x - focus[0]) * k,
      y: focus[1] + (pose.y - focus[1]) * k,
      z: focus[2] + (pose.z - focus[2]) * k,
    };
  }

  const identity = { zoom: 1, panX: 0, panY: 0 };
  function poseAt(aspect: number, ms: number): Pose & { phase: Phase; zoom: number } {
    const { openingMs, contentMs, loop } = script;
    const limits = script.limits[shapeFor(aspect)];
    if (script.reduced || contentMs <= 0) return { ...letterPose(aspect, identity), phase: "fixed", zoom: 1 };
    const t = Math.max(0, ms);
    const letter = (p: number) => fitted(aspect, letterCameraAt(p, limits, loop));
    if (t < openingMs) {
      // Production: openingZoom((t − 2 s) / 8.5 s) on the full clock.
      const zoom = openingZoom((t - 2000) / 8500);
      return { ...dolly(letter(0), zoom), phase: "opening", zoom };
    }
    const local = t - openingMs;
    if (loop || local < contentMs) {
      const p = (loop ? local % contentMs : local) / contentMs;
      return { ...letter(p), phase: "letter", zoom: 1 };
    }
    const remaining = Math.max(0, contentMs + FULL.closing - local);
    const zoom = openingZoom(remaining / FULL.closing);
    return { ...dolly(letter(1), zoom), phase: "closing", zoom };
  }

  /** Production fades its sash and shade in above 4× (zoom − 4) / 12. */
  function spot(cam: Camera, aspect: number, ms: number) {
    const { zoom } = poseAt(aspect, ms);
    const strength = Math.min(1, Math.max(0, (zoom - 4) / 12));
    const p = focus && strength > 0 ? cam.project(focus[0], focus[1], focus[2], 1, 1) : null;
    return p ? [p.x, 1 - p.y, strength] as const : [0, 0, 0] as const;
  }

  const track = ((cam: Camera, aspect: number, ms: number) => apply(cam, poseAt(aspect, ms), aspect)) as Track;
  return Object.assign(track, { poseAt, envelope, centre, focus, spot });
}

/** Read a Script from a loaded presentation engine. The opening pane is the
 *  one the engine lights first: it alone shines before the relay begins. */
export function scriptFrom(engine: {
  readonly openingMs: number; readonly durationMs: number; readonly looping: boolean; readonly reducedMotion: boolean;
  readonly city: { blueprint?: { composition: { camera: Limits } } } | null;
  frameAt(ms: number): { frame: { lit: Map<string, { brightness: number; isText: boolean }> } };
}, blueprint?: Pick<CityBlueprint, "compositions" | "poster">): Script {
  const { openingMs, durationMs, looping: loop } = engine;
  const contentMs = durationMs - openingMs - (loop ? 0 : FULL.closing);
  let pane: string | null = null, best = 0;
  for (const [key, light] of engine.frameAt(2500).frame.lit) {
    if (light.brightness > best) { best = light.brightness; pane = key; }
  }
  const text = new Set<string>();
  for (let ms = openingMs; ms < openingMs + contentMs; ms += 100) {
    for (const [key, light] of engine.frameAt(ms).frame.lit) if (light.isText) text.add(key);
  }
  const own = engine.city?.blueprint?.composition.camera ?? { maxZoom: 1, maxPanX: 0, maxPanY: 0 };
  const shots = blueprint?.compositions;
  const limits = {
    landscape: shots?.landscape.camera ?? own,
    square: shots?.square.camera ?? own,
    portrait: shots?.portrait.camera ?? own,
    poster: (blueprint?.poster ?? shots?.portrait)?.camera ?? own,
  };
  return { openingMs, contentMs, loop, reduced: engine.reducedMotion, pane, limits, text };
}

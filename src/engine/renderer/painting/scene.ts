import type { Rgb } from "./board";

/** A place for one stroke, waiting for light. */
export interface Mark { x: number; y: number; len: number; width: number; angle: number; tone: number; phase: number }

/** What stays alive once the paint is dry. */
export interface Scene {
  /** leaves that let go of their tree, one after another */
  leaves: { x: number; y: number; color: Rgb; size: number; phase: number }[];
  /** stars that breathe */
  glows: { x: number; y: number; r: number; phase: number }[];
  /** lines of the sky along which single strokes keep travelling */
  flow: { line: number[]; width: number; color: Rgb; phase: number; speed: number }[];
  /** a lit room: its pane, its lamp, its shade */
  room: readonly [Rgb, Rgb, Rgb];
  /** strokes a wall takes on when the writing on it is lit */
  wash: readonly [Rgb, Rgb, Rgb];
}

/** A stretch of the picture, in its own units: the stage is [0, 0, W, H]. */
export interface View { left: number; top: number; right: number; bottom: number }

/** A finished painting, as the worker hands it over. */
export interface Painted {
  data: Uint8ClampedArray<ArrayBuffer>;
  /** pixels */
  w: number; h: number;
  scene: Scene;
  /** per house and window: something in front hides it */
  hidden: boolean[][];
  /** where light falls on the water, and on the walls around the writing */
  bars: Mark[];
  patches: Mark[];
}

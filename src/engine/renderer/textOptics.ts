import { PITCH_X, PITCH_Y } from "../city/windowGrid";

/** U16b: the outer local halo begins to wash out the next unlit cell when
 * its diameter approaches twice the physical window pitch. Keep the U8
 * halo as the base and gently pull excess reach toward that pitch, only
 * for well-lit panes. The diffuse wall/sky/water bloom is separate. */
export const LOCAL_HALO_TARGET_PITCHES = 2.1;
export function localHaloLimits(scaleX: number, scaleY: number, windowScale = 1) {
  return { x: LOCAL_HALO_TARGET_PITCHES * PITCH_X * windowScale * scaleX,
    y: LOCAL_HALO_TARGET_PITCHES * PITCH_Y * windowScale * scaleY };
}

/** Dim/antialiased strokes retain the original halo; compression is smooth
 * and at most one quarter of the excess diameter, not a hard clipping cap.
 * No clock, glyph mutation, extra passes, or new sprites. */
export function localHaloCompression(brightness: number): number {
  if (brightness <= .7) return 0;
  const t = Math.min(1, (brightness - .7) / .3);
  return .25 * t * t * (3 - 2 * t);
}

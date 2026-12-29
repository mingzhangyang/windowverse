// The inscriptions on the GPU, for whichever city wears them.
import type { World } from "../world";
import { FINDS } from "./pick";
import { SHEET, sheetBytes } from "./sheet";

export { hang, type Rooms } from "./pick";

const NONE = new Float32Array(2 * FINDS).fill(-1);
/** Above the units the renderer's own passes use. */
const UNIT = 7;
// A rebuilt renderer asks with a new location, and gets a new texture.
const sheets = new WeakMap<WebGLUniformLocation, WebGLTexture>();

/** Part of a skin's `uniforms`. Programs without a sheet are left alone. */
export function light(gl: WebGL2RenderingContext, loc: (key: string) => WebGLUniformLocation | null, world: World): void {
  const at = loc("sheet");
  if (!at) return;
  let texture = sheets.get(at);
  gl.activeTexture(gl.TEXTURE0 + UNIT);
  if (texture) gl.bindTexture(gl.TEXTURE_2D, texture);
  else {
    sheets.set(at, texture = gl.createTexture()!);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, SHEET.width, SHEET.height, 0, gl.RED, gl.UNSIGNED_BYTE, sheetBytes());
    for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.LINEAR);
    for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE);
  }
  // The passes count on unit 0 being the active one.
  gl.activeTexture(gl.TEXTURE0);
  gl.uniform1i(at, UNIT);
  gl.uniform2fv(loc("finds"), world.keepsakes ?? NONE);
}

// The inscriptions on the GPU, for whichever city wears them.
import type { ShowConfig } from "../../../config/showConfig";
import { pixelGlyphs } from "../strokes/pixelGlyphs";
import type { World } from "../world";
import { FINDS, hang, type Keepsake, type Rooms } from "./pick";
import { SHEET, sheetBytes } from "./sheet";
import { prepareWords, WORDS, wordsOf, type Medium, type Words } from "./words";

export type { Rooms } from "./pick";

const NONE = new Float32Array(2 * FINDS).fill(-1);
/** Above the units the renderer's own passes use. */
const UNIT = 7;
// A rebuilt renderer asks with a new location, and gets a new texture.
const sheets = new WeakMap<WebGLUniformLocation, { texture: WebGLTexture; words?: Words | null }>();

/** Part of a skin's `uniforms`. Programs without a sheet are left alone.
 *  `ms`: the show clock, 0 when still. */
export function light(gl: WebGL2RenderingContext, loc: (key: string) => WebGLUniformLocation | null, world: World, ms: number): void {
  const at = loc("sheet");
  if (!at) return;
  let sheet = sheets.get(at);
  gl.activeTexture(gl.TEXTURE0 + UNIT);
  if (sheet) gl.bindTexture(gl.TEXTURE_2D, sheet.texture);
  else {
    sheets.set(at, sheet = { texture: gl.createTexture()! });
    gl.bindTexture(gl.TEXTURE_2D, sheet.texture);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, SHEET.width, SHEET.height + WORDS.height);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, SHEET.width, SHEET.height, gl.RGBA, gl.UNSIGNED_BYTE, sheetBytes());
    for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.LINEAR);
    for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE);
  }
  if (world.words && sheet.words !== world.words) {
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, SHEET.height, WORDS.width, WORDS.height, gl.RGBA, gl.UNSIGNED_BYTE, world.words.texels);
    sheet.words = world.words;
  }
  // The passes count on unit 0 being the active one.
  gl.activeTexture(gl.TEXTURE0);
  gl.uniform1i(at, UNIT);
  gl.uniform2fv(loc("finds"), world.keepsakes ?? NONE);
  gl.uniform2fv(loc("plaque"), world.words?.half ?? [0, 0]);
  // Where nothing moves, the cat has already looked up.
  gl.uniform1f(loc("play"), ms ? ms * .001 : 4.9);
}

/** What a city always shows, and how the writer's own words are written there. */
export function furnisher(first: Keepsake, medium: Medium) {
  return {
    /** The stage waits for the letter's glyphs: the words come with them. */
    async pixelGlyphs(cfg: ShowConfig, drawn?: Parameters<typeof pixelGlyphs>[1]): ReturnType<typeof pixelGlyphs> {
      const [glyphs] = await Promise.all([pixelGlyphs(cfg, drawn), prepareWords(cfg.keepsake, medium).catch(() => {})]);
      return glyphs;
    },
    furnish(world: World, pane: string | null, rooms: Rooms | undefined, seed: number): World {
      const words = wordsOf(rooms?.config?.keepsake, medium);
      return { ...world, words, keepsakes: hang(world, pane, rooms, seed, first, words && medium) };
    },
  };
}

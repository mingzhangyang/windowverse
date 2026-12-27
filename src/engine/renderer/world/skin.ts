// Another way to build and light a world city. Everything a skin
// needs lives in its own lazily loaded chunk, and its programs are compiled
// only when a letter wears it, so the six cities' shaders carry none of it.
import type { Theme } from "../../themes/themes";
import type { Look } from "./look";
import type { World } from "./world";

export interface Skin {
  shaders: { sky: string; solidVS: string; solidFS: string; shoreFS: string; finish: string };
  /** Left out, the city keeps its own colours. */
  look?(theme: Theme): Look;
  /** Its own composition, framed around all four towers. Left out, the city's.
   *  Foot of the message towers in the frame, as a fraction from the top. */
  base?(aspect: number): number;
  /** How much of the letter camera's sideways drift this composition takes. */
  drift?: number;
  /** Uniforms of its own, once per pass and frame. `ms`: the show clock, 0 when still. */
  uniforms?(gl: WebGL2RenderingContext, loc: (key: string) => WebGLUniformLocation | null, world: World, ms: number): void;
}

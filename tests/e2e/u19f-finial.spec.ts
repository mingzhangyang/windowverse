import { test, expect } from "@playwright/test";
import { BUILDING_FS } from "../../src/engine/renderer/gl/glShaders";

// Render the production fragment shader on a tiny synthetic tower. This
// isolates the roof/mast/beacon from camera, bloom, and neighbouring buildings.
test("display finial ends at its mast base, below the beacon", async ({ page }) => {
  const result = await page.evaluate((fragment) => {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 128;
    const gl = canvas.getContext("webgl2", { antialias: false });
    if (!gl) return null;
    const vertex = `#version 300 es
precision highp float;
uniform vec2 uTower;
out vec2 vPx, vScr;
flat out vec4 vRect, vA, vB, vC, vD, vE, vShoulders;
void main(){
  vec2 p = vec2(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0);
  gl_Position = vec4(p, 0.0, 1.0);
  vPx = vec2(p.x + 1.0, 1.0 - p.y) * 64.0;
  vScr = vPx;
  vShoulders = vec4(0.0);
  vRect = vec4(0.0, 0.0, 128.0, 128.0);
  vA = vec4(20.5, 80.5, 80.0, 40.0);
  vB = vec4(7.0, uTower.x, 0.0, uTower.y);
  vC = vec4(0.4, 0.4, 0.4, 4.0);
  vD = vec4(0.4, 0.4, 0.4, 0.0);
  vE = vec4(0.0, 0.0, 1.0, 32.8);
}`;
    const compile = (kind: number, source: string) => {
      const shader = gl.createShader(kind)!;
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader) ?? "shader compile failed");
      return shader;
    };
    const program = gl.createProgram()!;
    gl.attachShader(program, compile(gl.VERTEX_SHADER, vertex));
    gl.attachShader(program, compile(gl.FRAGMENT_SHADER, fragment));
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program) ?? "shader link failed");
    gl.useProgram(program);
    gl.viewport(0, 0, 128, 128);
    const loc = (name: string) => gl.getUniformLocation(program, name);
    gl.uniform2f(loc("uRes"), 128, 128);
    gl.uniform1f(loc("uHorizon"), 120);
    gl.uniform1f(loc("uAmbient"), 0.4);
    gl.uniform1f(loc("uTime"), 1.5); // seed=0, beacon on
    gl.uniform3f(loc("uBeacon"), 1, 0, 0);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 255]));
    const draw = (mast: number, display: number) => {
      gl.uniform2f(loc("uTower"), mast, display);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      const sample = (rise: number) => {
        const rgba = new Uint8Array(4);
        gl.readPixels(60, 47 + rise, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, rgba);
        return { red: rgba[0]!, alpha: rgba[3]! };
      };
      return { r32: sample(32), r33: sample(33), r34: sample(34), r38: sample(38), r40: sample(40), r44: sample(44), r46: sample(46) };
    };
    const roof = draw(0, 1), lit = draw(40, 1), city = draw(0, 0);
    if (gl.getError() !== gl.NO_ERROR) throw new Error("WebGL finial probe failed");
    return { roof, lit, city };
  }, BUILDING_FS);
  test.skip(result === null, "no WebGL2 in this browser");
  if (!result) return;
  // At 80px wide with a 40px mast, the roof tip is R=32.8px, not 48.8px.
  // Check the actual 50%-coverage boundary, allowing normal antialiasing.
  expect(result.roof.r32.alpha).toBeGreaterThan(127);
  expect(result.roof.r33.alpha).toBeLessThan(128);
  expect(result.roof.r38.alpha).toBe(0);
  expect(result.lit.r34.alpha).toBeGreaterThan(240); // mast above tip
  expect(result.lit.r40.red).toBeGreaterThan(240); // beacon at 40px
  expect(result.lit.r46.alpha).toBe(0); // no silhouette above the beacon
  expect(result.city.r44.alpha).toBeGreaterThan(127); // keep the city finial's extension
});

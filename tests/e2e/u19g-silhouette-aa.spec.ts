import { expect, test } from "@playwright/test";
import { FAR_VS, FAR_FS, RECT_VS, BUILDING_FS } from "../../src/engine/renderer/gl/glShaders";

// Exercise production shader pairs, not a reimplementation of their coverage.
// The target is transparent RGBA8 with MSAA/blending disabled so alpha is
// the analytic coverage of a single isolated silhouette.
test("U19g silhouette AA survives fractional camera translation at half zoom", async ({ page }) => {
  const results = await page.evaluate(({ farVS, farFS, rectVS, buildingFS }) => {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 64;
    const gl = canvas.getContext("webgl2", { antialias: false, premultipliedAlpha: false });
    if (!gl) return null;
    const compile = (type: number, source: string) => {
      const shader = gl.createShader(type)!;
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader) || "shader compile failed");
      return shader;
    };
    const program = (vs: string, fs: string) => {
      const p = gl.createProgram()!;
      gl.attachShader(p, compile(gl.VERTEX_SHADER, vs));
      gl.attachShader(p, compile(gl.FRAGMENT_SHADER, fs));
      gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) || "shader link failed");
      return p;
    };
    const quad = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, quad);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
    const black = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, black);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 255]));
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.disable(gl.BLEND);
    gl.disable(gl.DEPTH_TEST);
    gl.clearColor(0, 0, 0, 0);
    const far = program(farVS, farFS), building = program(rectVS, buildingFS);
    const draw = (p: WebGLProgram, tx: number, mode: number, size = 64) => {
      const isFar = p === far;
      gl.viewport(0, 0, size, size);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.useProgram(p);
      const vao = gl.createVertexArray()!;
      gl.bindVertexArray(vao);
      const corner = gl.getAttribLocation(p, "aCorner");
      gl.bindBuffer(gl.ARRAY_BUFFER, quad);
      gl.enableVertexAttribArray(corner);
      gl.vertexAttribPointer(corner, 2, gl.FLOAT, false, 0, 0);
      const attrs: Record<string, number[]> = {
        aRect: isFar ? [16, 16, 32, 32] : [6, 0, 60, 64],
        aA: isFar ? [0, 0, 0, 0] : [16, 16, 32, 32],
        aB: isFar ? [1, 1, 1, 1] : [18, 0, 1, 0], // lighthouse: roof inset from facade's left edge
        aC: [1, 1, 1, 4], aD: [1, 1, 1, 0], aE: [8, 0, 1, 10],
      };
      for (const [name, value] of Object.entries(attrs)) {
        const loc = gl.getAttribLocation(p, name);
        if (loc >= 0) gl.vertexAttrib4fv(loc, value);
      }
      const u = (name: string) => gl.getUniformLocation(p, name);
      gl.uniform2f(u("uRes"), 64, 64);
      gl.uniform2f(u("uAnchor"), 0, 0);
      gl.uniform3f(u("uLayer"), 0.5, tx, tx);
      gl.uniform1f(u("uHorizon"), 56);
      gl.uniform1f(u("uAmbient"), 1);
      gl.uniform1i(u("uMode"), mode);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      const pixels = new Uint8Array(size * size * 4);
      gl.readPixels(0, 0, size, size, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
      const error = gl.getError();
      if (error !== gl.NO_ERROR) throw new Error(`WebGL error ${error}`);
      gl.deleteVertexArray(vao);
      return (x: number, y: number) => pixels[((size - 1 - y) * size + x) * 4 + 3]! / 255;
    };
    const f1 = draw(far, 8.75, 0), f2 = draw(far, 8.25, 0);
    const b1 = draw(building, 8.75, 0), b2 = draw(building, 8.25, 0);
    const depth = draw(building, 8.75, 1, 16); // quarter-resolution prepass
    return {
      // The logical left/top edge moves from 16.75 to 16.25. Pixel 16's
      // center (16.5) must continuously change from 25% to 75% covered.
      farLeft: [f1(15, 24), f1(16, 24), f2(16, 24), f1(17, 24)],
      farTop: [f1(24, 15), f1(24, 16), f2(24, 16), f1(24, 17)],
      farRight: [f2(33, 24), f2(32, 24), f1(32, 24), f1(31, 24)],
      farBottom: [f2(24, 33), f2(24, 32), f1(24, 32), f1(24, 31)],
      frontLeft: [b1(15, 24), b1(16, 24), b2(16, 24), b1(17, 24)],
      frontTop: [b1(19, 15), b1(19, 16), b2(19, 16), b1(19, 17)],
      sideRight: [b2(37, 24), b2(36, 24), b1(36, 24), b1(35, 24)],
      seam: [b1(32, 24), b2(32, 24)],
      // Pixel centers in the quarter-res target are at 14 and 18 full-res px.
      depth: [depth(3, 6), depth(4, 6)],
    };
  }, { farVS: FAR_VS, farFS: FAR_FS, rectVS: RECT_VS, buildingFS: BUILDING_FS });
  test.skip(results === null, "no WebGL2 in this browser");
  const { seam, depth, ...edges } = results!;
  for (const [name, coverage] of Object.entries(edges)) {
    [0, 0.25, 0.75, 1].forEach((value, i) => expect(coverage[i]!, `${name} sample ${i}`).toBeCloseTo(value, 2));
  }
  expect(seam).toEqual([1, 1]);
  expect(depth).toEqual([0, 1]);
});

import { test } from "@playwright/test";
import { readFileSync } from "node:fs";

// Compile the production GLSL, not a CPU approximation of the fade.
const source = readFileSync(new URL("../../src/engine/renderer/gl/glShaders.ts", import.meta.url), "utf8");
const common = source.match(/export const COMMON = \/\* glsl \*\/ `([^`]+)`;/)[1];
const windowFS = common + source.match(/export const WINDOW_FS = COMMON \+ \/\* glsl \*\/ `([^`]+)`;/)[1];

test.use({ launchOptions: { args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] } });

function checkWindowFades({ common, windowFS }) {
  const gl = document.createElement("canvas").getContext("webgl2");
  const check = (ok, message) => { if (!ok) throw new Error(message); };
  check(gl && gl.getExtension("EXT_color_buffer_float"), "WebGL2 float render target required");
  const vertex = `#version 300 es
    precision highp float;
    uniform float uSeed, uDisplay, uEnergy;
    out vec2 vPx, vScr;
    flat out vec4 vRect, vA, vB, vC, vD, vE;
    void main(){
      vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
      gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
      vPx = vScr = p * 16.0;
      vRect = vec4(0, 0, 16, 16); vA = vec4(0.8, 0.6, 0.4, uEnergy);
      vB = vec4(0, uSeed, uDisplay, 1); vC = vec4(2, 0, 0, 0);
      vD = vE = vec4(0);
    }`;
  function program(fragment) {
    const p = gl.createProgram();
    for (const [type, text] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
      const s = gl.createShader(type);
      gl.shaderSource(s, text); gl.compileShader(s);
      check(gl.getShaderParameter(s, gl.COMPILE_STATUS), gl.getShaderInfoLog(s));
      gl.attachShader(p, s);
    }
    gl.linkProgram(p);
    check(gl.getProgramParameter(p, gl.LINK_STATUS), gl.getProgramInfoLog(p));
    return p;
  }
  const fbo = gl.createFramebuffer(), target = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, target);
  gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA32F, 256, 256);
  gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, target, 0);
  check(gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE, "incomplete framebuffer");
  const irr = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, irr);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([64, 80, 96, 255]));
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);

  // Select actual hash candidates on the GPU (GLSL highp rounding can
  // differ from JS). Cycle 1 has a positive start and a known end.
  const probe = program(common + `
    out vec4 oColor;
    void main(){
      float seed = (floor(gl_FragCoord.x) + 256.0 * floor(gl_FragCoord.y)) * 0.125;
      float T = 30.0 + 60.0 * hash11(seed + 43.0);
      float start = T * (1.0 - hash11(seed + 47.0));
      float end = start + T * (0.3 + 0.4 * hash11(seed + 1.7 + 53.0)) + 0.15;
      bool late = hash11(seed + 41.0) >= 0.994;
      bool tv = hash11(seed + 59.0) > 0.975;
      oColor = vec4(late ? start : -1.0, end, tv ? 1.0 : 0.0,
                    abs(hash11(seed + 72.0) - hash11(seed + 71.0)));
    }`);
  gl.useProgram(probe); gl.viewport(0, 0, 256, 256); gl.drawArrays(gl.TRIANGLES, 0, 3);
  const candidates = new Float32Array(256 * 256 * 4);
  gl.readPixels(0, 0, 256, 256, gl.RGBA, gl.FLOAT, candidates);
  const rooms = [null, null];
  let tvSeed = null;
  for (let i = 0; i < candidates.length; i += 4) {
    const [start, end, tv, tintJump] = candidates.subarray(i, i + 4);
    const seed = i / 4 * 0.125;
    if (start > 1 && !rooms[tv]) rooms[tv] = { seed, start, end };
    if (start < 0 && tv && tintJump > 0.5 && tvSeed === null) tvSeed = seed;
  }
  check(rooms.every(Boolean) && tvSeed !== null, "missing fixed late-room/TV candidates");

  const p = program(windowFS);
  gl.useProgram(p); gl.viewport(0, 0, 16, 16);
  const loc = name => gl.getUniformLocation(p, name);
  const f = (name, value) => gl.uniform1f(loc(name), value);
  gl.uniform2f(loc("uRes"), 16, 16);
  for (const name of ["uSkyTop", "uSkyUpper", "uSkyHorizon"]) gl.uniform3f(loc(name), 0.25, 0.3, 0.4);
  gl.uniform3f(loc("uLateRoom"), 0.8, 0.6, 0.4);
  f("uHorizon", 12); f("uSpill", 1); f("uDetail", 1);
  function sample(seed, time, mode = 0, display = 0, energy = 0, x = 8) {
    f("uSeed", seed); f("uTime", time); f("uDisplay", display); f("uEnergy", energy);
    gl.uniform1i(loc("uMode"), mode);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    const rgba = new Float32Array(4);
    gl.readPixels(x, 8, 1, 1, gl.RGBA, gl.FLOAT, rgba);
    check(gl.getError() === gl.NO_ERROR && rgba.every(Number.isFinite), "invalid shader pixel");
    return Array.from(rgba.slice(0, 3));
  }
  const delta = (a, b) => Math.max(...a.map((x, i) => Math.abs(x - b[i])));
  for (const { seed, start, end } of rooms) {
    for (const boundary of [start, end]) {
      for (const mode of [0, 1]) {
        for (const x of [8, 0]) {
          const d = delta(sample(seed, boundary - 0.001, mode, 0, 0, x),
                          sample(seed, boundary + 0.001, mode, 0, 0, x));
          check(d < 0.003, `late-room boundary jump: seed ${seed}, t=${boundary}, mode=${mode}, x=${x}, delta=${d}`);
        }
      }
    }
    const full = sample(seed, start + 0.2, 1);
    const half = sample(seed, start + 0.075, 1);
    check(full[0] > 0.05 && delta(half, full.map(x => x * 0.5)) < 0.002, "emission must fade once");
    check(delta(full, sample(seed, start + 0.2, 1, 0, 1)) < 0.001, "full late room must match a normal lit room");
    check(delta(sample(seed, start + 0.2, 1, 1), [0, 0, 0]) < 0.001, "dark display pane must not light up");
  }
  const tintDelta = delta(sample(tvSeed, 4.999), sample(tvSeed, 5.001));
  check(tintDelta < 0.002, `TV tint jumps at the five-second boundary: ${tintDelta}`);
}

test("U19i late-room and television fades are continuous in WebGL2", async ({ page }) => {
  await page.evaluate(checkWindowFades, { common, windowFS });
});

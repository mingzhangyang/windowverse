// U19c · Light-first renderer — GLSL ES 3.00 sources.
//
// Units: every pass works in scene-linear radiance. A lit room is ≈ 0.3–1,
// a letter pane ≈ 3.4, a street lamp ≈ 5, the moon ≈ 1.6. Nothing is
// clamped until the final pass, which tone-maps once, so bright things keep
// their energy through reflection and bloom and dark things stay dark.
//
// Coordinates: `vPx` is a scene pixel (full-resolution frame pixels, y down,
// before the camera); `vScr` is where it lands on screen after the layer's
// camera transform (zoom about `uAnchor`, then pan). Geometry is evaluated
// in scene pixels, screen-space buffers (the light field) are read at
// `vScr`, so the low-resolution light pass and the full-resolution scene
// evaluate the same functions whatever the size of the target.

export const COMMON = /* glsl */ `#version 300 es
precision highp float;
precision highp int;
uniform vec2 uRes;        // full frame size, px
uniform float uHorizon;   // px
uniform float uTime;      // seconds
uniform vec3 uSkyTop, uSkyUpper, uSkyHorizon;
uniform vec3 uHaze;       // light-pollution radiance at the horizon
uniform vec3 uStreet;     // average street-light colour × level

float hash11(float p){ p = fract(p * 0.1031); p *= p + 33.33; p *= p + p; return fract(p); }
float hash21(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
vec2 hash22(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973)); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.xx + p3.yz) * p3.zy); }
float vnoise(vec2 p){
  vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash21(i), hash21(i + vec2(1, 0)), u.x), mix(hash21(i + vec2(0, 1)), hash21(i + vec2(1, 1)), u.x), u.y);
}
float fbm(vec2 p){ float a = 0.5, s = 0.0; for (int i = 0; i < 5; i++){ s += a * vnoise(p); p = p * 2.03 + 17.1; a *= 0.5; } return s; }
float luma(vec3 c){ return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
/** Texture coordinate of frame pixel p (render targets store row 0 at the
 *  bottom, frame pixels count from the top). */
vec2 uvOf(vec2 p){ return vec2(p.x / uRes.x, 1.0 - p.y / uRes.y); }

/** Scene px per screen px: 1 / the layer's zoom (U19g). Programs that draw
 *  through the camera set it from fwidth(vPx) at the top of main, so every
 *  analytic edge below is anti-aliased over one *screen* pixel whether the
 *  camera has pushed in or pulled back. 1 elsewhere. */
float gPx = 1.0;
/** Coverage of a pixel by a region whose signed distance (scene px,
 *  positive inside) is d. */
float edge(float d){ return clamp(d / gPx + 0.5, 0.0, 1.0); }
/** Box coverage of the pixel centred at p by the interval [a, b] (1D). */
float cover(float p, float a, float b){ return edge(min(p - a, b - p)); }

/** The sky's radiance at frame height y (px), without stars or moon. */
vec3 skyAt(float y){
  float t = clamp(y / uHorizon, 0.0, 1.0);
  vec3 c = mix(uSkyTop, uSkyUpper, smoothstep(0.0, 0.55, t));
  c = mix(c, uSkyHorizon, smoothstep(0.45, 1.0, t) * smoothstep(0.45, 1.0, t));
  // The city lights its own sky: a low dome of scattered street light.
  float h = max(0.0, (uHorizon - y) / uRes.y);
  c += uHaze * (exp(-h / 0.05) + 0.4 * exp(-h / 0.22));
  return c;
}
`;

export const FULLSCREEN_VS = /* glsl */ `#version 300 es
in vec2 aCorner;
out vec2 vUv;
void main(){ vUv = aCorner; gl_Position = vec4(aCorner * 2.0 - 1.0, 0.0, 1.0); }
`;

/** Instanced axis-aligned quads in scene pixels, placed on screen by the
 *  layer's camera transform: screen = anchor + (scene − anchor)·s + t. */
const rectVertex = (padded: boolean) => /* glsl */ `#version 300 es
precision highp float;
in vec2 aCorner;
in vec4 aRect;    // x, y, w, h (px) of the quad to cover
in vec4 aA;       // instance data, passed through
in vec4 aB;
in vec4 aC;
in vec4 aD;
in vec4 aE;
in vec4 aShoulders;
flat out vec4 vShoulders;
uniform vec2 uRes;
uniform vec3 uLayer;   // s, tx, ty
uniform vec2 uAnchor;
out vec2 vPx;
out vec2 vScr;
flat out vec4 vRect, vA, vB, vC, vD, vE;
void main(){
  // Far silhouettes need fragments on both sides of their logical bounds.
  // Keep vRect unchanged for coverage and room layout; pad in screen pixels.
  vec2 pad = ${padded ? "vec2(1.0 / max(uLayer.x, 1e-3))" : "vec2(0.0)"};
  vec2 p = aRect.xy - pad + aCorner * (aRect.zw + 2.0 * pad);
  vec2 q = uAnchor + (p - uAnchor) * uLayer.x + uLayer.yz;
  vPx = p; vScr = q; vRect = aRect; vA = aA; vB = aB; vC = aC; vD = aD; vE = aE; vShoulders = aShoulders;
  gl_Position = vec4(q.x / uRes.x * 2.0 - 1.0, 1.0 - q.y / uRes.y * 2.0, aD.w, 1.0);
}
`;
export const RECT_VS = rectVertex(false);
export const FAR_VS = rectVertex(true);

// ---------------------------------------------------------------- sky
export const SKY_FS = COMMON + /* glsl */ `
in vec2 vUv;
out vec4 oColor;
uniform vec4 uMoon;        // x, y, r (px), visible
uniform vec3 uMoonColor;   // linear × energy
uniform float uMoonPhase;
uniform float uMoonHalo;
uniform vec2 uStars;       // count, max alpha
uniform vec4 uCloud;       // alpha, drift, 0, 0
uniform vec3 uCloudTint;
uniform vec4 uWest, uEast;   // lit area by district
uniform float uFarK;
float district(int i) { return i < 4 ? uWest[i] : uEast[i - 4]; }
uniform float uSeed;
void main(){
  vec2 p = vec2(vUv.x, 1.0 - vUv.y) * uRes;
  vec3 c = skyAt(p.y);
  if (p.y > uHorizon + 1.0) { oColor = vec4(c, 1.0); return; }
  float v = p.y / uHorizon;
  // Upward spill from the distant skyline. Overlap the domes of nearby
  // districts and let a denser cluster light a higher column of air.
  float strip = clamp(vUv.x * 8.0 - 0.5, 0.0, 6.999);
  int j = int(strip);
  float density = mix(district(j), district(j + 1), smoothstep(0.0, 1.0, fract(strip)));
  float energy = smoothstep(0.0, 0.105, density * uFarK);
  float alt = max(0.0, (uHorizon - p.y) / uRes.y);
  vec3 dome = uHaze * 1.55 * energy * exp(-alt / (0.13 + 0.13 * energy));
  c += dome;
  // Cloud density first (U19d): the clouds are drawn over the stars and
  // the moon, so they must be known before either.
  float cd = 0.0, veil = 0.0;
  if (uCloud.x > 0.0) {
    vec2 q = vec2(p.x / uRes.y * 1.4 + uTime * 0.007 * uCloud.y, p.y / uRes.y * 5.5 + uTime * 0.002);
    float n = fbm(q + uSeed);
    // Wind-sheared wisps in front of the moon. Uneven strands move across
    // the whole upper sky, independent of the moon phase or disc radius.
    if (uMoon.w > 0.5 && v < 0.49) {
      vec2 wind = vec2(p.x / uRes.y * 4.2 + uTime * 0.068, p.y / uRes.y * 28.0);
      wind.y += n * 1.8 + wind.x * 0.21 + 0.33 * vnoise(wind * vec2(5.2, 1.6));
      float wisp = fbm(wind + uSeed * 0.73);
      veil = smoothstep(0.47, 0.78, wisp) * (1.0 - smoothstep(0.22, 0.49, v));
    }
    cd = smoothstep(0.52, 0.86, n) * smoothstep(0.05, 0.35, v) * (1.0 - smoothstep(0.7, 1.0, v) * 0.6);
  }
  // Stars: one candidate per cell, sub-pixel sharp, fading into the glow.
  // Their size follows the frame (U19d), so a 3× screen or a 4K export
  // keeps the same sky instead of shrinking the stars to needle points.
  float px = max(1.0, uRes.y / 1080.0);
  float cell = sqrt(uRes.x * uHorizon / max(1.0, uStars.x * 1.25));
  vec2 ci = floor(p / cell);
  vec2 jr = hash22(ci + uSeed * 0.37);
  vec2 sp = (ci + 0.15 + 0.7 * jr) * cell;
  float pw = hash21(ci + 7.13 + uSeed);
  float sr = (0.55 + 0.9 * pw * pw * pw) * px;
  float star = exp(-dot(p - sp, p - sp) / (sr * sr * 0.5));
  float tw = 0.75 + 0.25 * sin(uTime * (1.3 + 2.0 * jr.x) + jr.y * 40.0);
  float fade = (1.0 - smoothstep(0.35, 0.92, v)) * (1.0 - cd * 0.9);
  vec3 sc = mix(vec3(0.75, 0.85, 1.0), vec3(1.0, 0.86, 0.7), hash21(ci + 3.1));
  c += sc * star * uStars.y * (0.06 + 0.5 * pw * pw * pw) * tw * fade;
  // Moon: a lit sphere with maria and a soft terminator; halo from bloom
  // plus a faint aureole from the air.
  float moonNear = 0.0;
  if (uMoon.w > 0.5) {
    moonNear = exp(-length(p - uMoon.xy) / (uRes.y * 0.3));
    vec2 d = (p - uMoon.xy) / uMoon.z;
    float r2 = dot(d, d);
    float ang = 3.14159 * clamp(uMoonPhase, 0.0, 1.0);
    vec3 L = vec3(-sin(ang), 0.0, cos(ang));
    if (r2 < 1.0) {
      float z = sqrt(1.0 - r2);
      float lit = max(0.0, dot(vec3(d.x, d.y, z), L));
      float maria = smoothstep(0.3, 0.75, vnoise(d * 3.0 + 8.0));
      float alb = 0.82 - 0.2 * maria + 0.05 * vnoise(d * 18.0 + 24.0);
      float I = (0.03 + 0.97 * pow(lit, 0.45)) * alb;
      float edge = clamp((1.0 - sqrt(r2)) * uMoon.z, 0.0, 1.0);
      c = mix(c, uMoonColor * I, edge);
    }
    float rr = sqrt(r2);
    c += uMoonColor * uMoonHalo * 0.05 * exp(-max(0.0, rr - 1.0) / 1.6);
  }
  // Clouds: thin layers lit by the moon from above (brightest around it,
  // with a silver rim where they thin out) and by the city from below.
  // U19d: they used to be lit at the sky's own level and vanished.
  if (cd + veil > 0.0) {
    float moonLit = uMoon.w > 0.5 ? 1.0 : 0.6;
    vec3 lit = uCloudTint * (0.045 + 0.16 * moonNear) * moonLit + uHaze * (0.8 + 2.2 * v) + dome * 1.6;
    lit += uMoonColor * 0.05 * moonNear * cd * (1.0 - cd) * 4.0;
    c = mix(c, lit, clamp(cd * uCloud.x * 9.0, 0.0, 0.85));
    // Backscatter peaks at the thin edge. A thick core absorbs the disc.
    float tau = veil * min(1.0, uCloud.x * 16.0);
    vec3 silver = uMoonColor * pow(moonNear, 3.0) * (1.0 - veil) * 0.13;
    c = mix(c, lit * 0.34 + silver, 1.0 - exp(-3.0 * tau));
  }
  oColor = vec4(c, 1.0);
}
`;

// ---------------------------------------------------------------- far skyline
export const FAR_FS = COMMON + /* glsl */ `
in vec2 vPx;
flat in vec4 vRect, vA, vB, vC, vD, vE;
out vec4 oColor;
uniform float uFarK;   // how many far rooms are lit (the bustling prologue lights more)
// vA: tier, seed, fog, occupancy ; vB: silhouette rgb (linear), alpha ; vC: warm rgb, 0 ; vD: cool rgb, z ; vE.xy: mast, peak
void main(){
  vec2 p = vPx;
  gPx = max(fwidth(vPx.x), 1e-3);
  float top = vRect.y, x0 = vRect.x, x1 = vRect.x + vRect.z;
  float cov = cover(p.x, x0, x1) * cover(p.y, top, top + vRect.w);
  if (cov <= 0.0) discard;
  // Low setbacks on distant peaks. Keep their roof plant unlit.
  float cap = vE.y * min(vRect.z * 0.36, vRect.w * 0.15);
  if (cap > 0.0 && p.y < top + cap + gPx) {
    float dx = abs(p.x - (x0 + x1) * 0.5);
    float base = edge(p.y - top - cap);
    float mid = min(edge(vRect.z * 0.36 - dx), edge(p.y - top - cap * 0.48));
    float tip = edge(mix(vRect.z * 0.2, 0.6, vE.x) - dx);
    cov = min(cov, max(base, max(mid, tip)));
  }
  top += cap;
  vec3 sil = mix(skyAt(p.y), vB.rgb, vB.a * (1.0 - 0.32 * vE.y));
  // Rooms of the far city: a regular grid of tiny lights.
  float pitchX = max(1.6, uRes.y * 0.0052), pitchY = max(1.8, uRes.y * 0.0062);
  vec2 g = vec2((p.x - x0) / pitchX, (p.y - top) / pitchY);
  vec2 gi = floor(g), gf = fract(g);
  float floorBusy = hash21(vec2(gi.y, vA.y));
  float on = step(hash21(gi + vA.y * 13.1), vA.w * uFarK * (0.4 + 1.2 * floorBusy));
  float dotS = max(0.6, uRes.y * 0.0016);
  float inX = cover(gf.x * pitchX, 0.5 * pitchX - dotS * 0.5, 0.5 * pitchX + dotS * 0.5);
  float inY = cover(gf.y * pitchY, 0.4 * pitchY - dotS * 0.55, 0.4 * pitchY + dotS * 0.55);
  float edge = step(top + pitchY * 0.8, p.y) * step(p.y, uHorizon - pitchY * 0.4) * step(x0 + 1.0, p.x) * step(p.x, x1 - 1.0);
  vec3 lc = hash21(gi + 5.7) < 0.3 ? vD.rgb : vC.rgb;
  float e = on * inX * inY * edge * (0.25 + 0.45 * hash21(gi + 9.1)) * (vA.x < 0.5 ? 0.14 : 1.0);
  vec3 col = sil + lc * e * (1.0 - vA.z * 0.6);
  oColor = vec4(col * cov, cov);
}
`;

// ---------------------------------------------------------------- buildings
// vRect: the quad. vA: front face x, top, w, h. vE: sideW, haze, material.
// vB: roof, antennaPx, seed, facade (see glFacades.ts). vC: wall top rgb, floors.
// vD: wall bottom rgb, z (used by the vertex shader). The crown rise is
// derived from the face size, as production does.
export const BUILDING_FS = COMMON + /* glsl */ `
in vec2 vPx;
in vec2 vScr;
flat in vec4 vRect, vA, vB, vC, vD, vE;
out vec4 oColor;
flat in vec4 vShoulders; // left/right inset per tier and two shoulder heights
uniform sampler2D uIrr;      // blurred emission: light falling on walls
uniform int uMode;           // 0 shade, 1 depth/black only
uniform float uAmbient, uSpill, uFog, uCrownEnergy;
uniform vec3 uCrown;
uniform float uLightRight;   // 1 when the key light comes from the right
uniform vec3 uBeacon;
uniform float uLifts;

vec3 irradiance(vec2 p){ return texture(uIrr, uvOf(p)).rgb; }

uniform vec3 uAccent;        // neon edge light
uniform float uSnow;         // snow on pitched roofs (winter)
uniform sampler2D uLampRow;  // row 1: the promenade's light, blurred along the shore
uniform float uPoolK;        // scales it to street light (mean = uStreet's level)

/** U19h: the street light reaching a tower's foot at screen x: a third
 *  even (uStreet), two thirds from the lamps actually below it, so walls
 *  brighten over a plaza and go dark over a park. */
vec3 streetLight(float sx){
  vec3 pool = texture(uLampRow, vec2(sx / uRes.x, 0.75)).rgb * uPoolK;
  return uStreet * 0.35 + pool * 0.65;
}

float boxC(float u, float r, float a, float b, float r0, float r1){ return cover(u, a, b) * cover(r, r0, r1); }
/** Isosceles triangle standing on r0: exact distance to its slanted edges. */
float triC(float u, float r, float cx, float hw, float r0, float ph){
  float k = length(vec2(1.0 / hw, 1.0 / ph));
  float sd = (abs(u - cx) / hw + (r - r0) / ph - 1.0) / k;
  return edge(-sd) * edge(r - r0);
}
/** Below a sloped line r = a + b·u (b in px/px): exact distance to it. */
float underC(float u, float r, float a, float b){
  return edge(-(r - a - b * u) / length(vec2(1.0, b)));
}

// A roof, evaluated analytically per pixel (sharp at any resolution).
// cov: coverage. f: height within a floodlit tier (0 foot … 1 top; 2 = not
// floodlit). e: emissive mask (lit slits, a lantern). acc: edge light.
struct Roof { float cov; float f; float e; float acc; };

Roof roofOf(float u, float r, float w, float h, float kind, float R, float face, float seed, float display){
  Roof o = Roof(0.0, 2.0, 0.0, 0.0);
  if (r < -0.5) return o;
  if (kind < 4.5) {
    float rise = min(h * 0.17, w * 0.2);
    if (kind > 2.5) {                           // stepped (3) / crown (4)
      float th = rise / 3.0, k = floor(r / th);
      if (k < 3.0) {
        float ins = w * (0.07 + 0.11 * k);
        o.cov = boxC(u, r, ins, w - ins, k * th, (k + 1.0) * th + 0.5); o.f = fract(r / th);
        return o;
      }
      if (kind > 3.5) { o.cov = triC(u, r, w * 0.5, w * 0.21, 3.0 * th, th * 1.8); }
      return o;
    }
    if (kind > 0.5 && kind < 1.5) {             // spire: two tiers and a dark needle
      float th = rise * 0.3;
      if (r < 2.0 * th) {
        float k = floor(r / th), ins = w * (0.12 + 0.14 * k);
        o.cov = boxC(u, r, ins, w - ins, k * th, (k + 1.0) * th + 0.5); o.f = fract(r / th);
        return o;
      }
      o.cov = triC(u, r, w * 0.5, max(0.8, w * 0.05), 2.0 * th, min(w * 0.9, h * 0.22));
      return o;
    }
    float par = max(1.0, w * 0.02);             // flat / antenna: parapet and plant
    float c = boxC(u, r, 0.0, w, 0.0, par);
    float a = w * (0.12 + 0.2 * hash11(seed));
    c = max(c, boxC(u, r, a, a + w * 0.22, 0.0, w * 0.07));
    float b = w * (0.58 + 0.18 * hash11(seed + 3.0));
    c = max(c, step(0.4, hash11(seed + 7.0)) * boxC(u, r, b, b + w * 0.12, 0.0, w * 0.11));
    o.cov = c;
    return o;
  }
  if (kind < 7.5) {                             // Art Deco: setback / lantern / finial
    // On secondary Art Deco blocks, vary the skyline inside the
    // original roof envelope. Keep finials and message crowns intact.
    if (kind < 5.5 && vB.w == 3.0) {
      // Glazed sky lounge with a pitched blade of light.
      float x = hash11(seed) > 0.5 ? u : w - u;
      float slope = -(0.18 + 0.26 * hash11(seed + 19.0)) * R / w;
      float line = R * 0.84 + slope * x;
      o.cov = cover(x, 0.0, w) * underC(x, r, R * 0.84, slope);
      float pitch = w / 8.0;
      float bars = cover(mod(x, pitch), pitch * 0.2, pitch * 0.8);
      o.e = 0.32 * bars * cover(r, R * 0.15, line - R * 0.18);
      o.acc = cover(r, line - R * 0.085, line) * 0.32;
      return o;
    }
    if (kind < 6.5 && vB.w == 4.0) {
      // Offset roof terrace and a small lit stair enclosure.
      float x = hash11(seed) > 0.5 ? u : w - u;
      float rise = R * (0.47 + 0.24 * hash11(seed + 3.0));
      o.cov = max(boxC(x, r, w * 0.04, w * 0.96, 0.0, rise * 0.48),
                  boxC(x, r, w * 0.5, w * 0.85, 0.0, rise));
      o.e = boxC(x, r, w * 0.56, w * 0.73, rise * 0.56, rise * 0.83) * 0.54;
      o.f = r / (rise * 0.48);
      return o;
    }
    float nt = kind < 5.5 ? 4.0 : 3.0;
    float body = kind < 5.5 ? R : R * 0.6;
    float th = body / nt, k = floor(r / th);
    if (k < nt) {
      float ins = w * (0.05 + 0.115 * k);
      o.cov = boxC(u, r, ins, w - ins, k * th, (k + 1.0) * th + 0.5); o.f = fract(r / th);
      if (k >= 1.0) {                           // lancet slits, lit from inside
        float pitch = max(3.0, w * 0.075);
        float sl = fract((u - w * 0.5) / pitch + 0.5) * pitch;
        float half_ = max(0.55, pitch * 0.15);
        o.e = cover(sl, pitch * 0.5 - half_, pitch * 0.5 + half_) * step(0.2, o.f) * step(o.f, 0.8)
            * cover(u, ins + pitch * 0.5, w - ins - pitch * 0.5);
      }
      return o;
    }
    if (kind < 6.5) {                           // lantern with lit windows, pyramid cap
      float lt = R * 0.86;
      if (r < lt) {
        o.cov = boxC(u, r, w * 0.36, w * 0.64, body, lt + 0.5);
        float pitch = max(2.5, w * 0.06);
        float sl = fract((u - w * 0.5) / pitch + 0.5) * pitch;
        o.e = cover(sl, pitch * 0.3, pitch * 0.7) * cover(r, body + (lt - body) * 0.2, lt - (lt - body) * 0.2);
        return o;
      }
      o.cov = triC(u, r, w * 0.5, w * 0.16, lt, R - lt + w * 0.05);
      return o;
    }
    // Display finials end at R, where their mast begins. Preserve the
    // taller ornamental needle on ordinary city towers.
    float tip = R + (display > 0.5 ? 0.0 : w * 0.2);
    o.cov = triC(u, r, w * 0.5, max(0.8, w * 0.045), body, tip - body);   // finial
    return o;
  }
  if (kind < 10.5) {                            // Moonlit: needle / chamfer / terrace
    if (kind < 8.5) {
      float sh = R * 0.22;
      float c1 = cover(u, 0.0, w) * edge(min(sh, min(u, w - u) * 0.9) - r);
      float c2 = triC(u, r, w * 0.5, max(0.8, w * 0.055), sh * 0.6, R - sh * 0.6);
      o.cov = max(c1, c2); o.f = c1 >= c2 ? r / sh : 2.0;
      return o;
    }
    if (kind < 9.5) {
      o.cov = cover(u, 0.0, w) * edge(min(R, min(u, w - u) * R / (w * 0.32)) - r);
      o.f = r / R;
      return o;
    }
    float th = R * 0.5, k = floor(r / th);
    if (k < 2.0) { o.cov = boxC(u, r, k > 0.5 ? w * 0.22 : 0.0, k > 0.5 ? w * 0.78 : w, k * th, (k + 1.0) * th + 0.5); o.f = fract(r / th); }
    return o;
  }
  if (kind < 13.5) {                            // Neon: cantilever / blade / split
    if (kind < 11.5) {
      float neck = boxC(u, r, w * 0.38, w * 0.62, 0.0, R * 0.4 + 0.5);
      float a = face > 0.0 ? w * 0.25 : -w * 0.18, b = face > 0.0 ? w * 1.18 : w * 0.75;
      float bx = boxC(u, r, a, b, R * 0.4, R);
      o.cov = max(neck, bx);
      o.acc = bx * max(1.0 - smoothstep(0.0, 1.6, r - R * 0.4), 1.0 - smoothstep(0.0, 1.6, R - r));
      return o;
    }
    if (kind < 12.5) {
      float slope = R * 0.85 / w * face;
      float a = face > 0.0 ? R * 0.15 : R;
      o.cov = cover(u, 0.0, w) * underC(u, r, a, slope);
      float sd = (r - a - slope * u) / length(vec2(1.0, slope));
      o.acc = o.cov * (1.0 - smoothstep(0.0, 1.6, -sd));
      return o;
    }
    float hi = face > 0.0 ? step(w * 0.5, u) : step(u, w * 0.5);
    float tp = mix(R * 0.55, R, hi);
    o.cov = cover(u, 0.0, w) * edge(tp - r);
    o.acc = o.cov * (1.0 - smoothstep(0.0, 1.6, tp - r));
    return o;
  }
  if (kind < 15.5) {                            // Winter: gable / hip
    if (kind < 14.5) o.cov = triC(u, r, w * 0.5, w * 0.5 + 1.5, 0.0, R);
    else o.cov = cover(u, -1.0, w + 1.0) * edge(min(R, min(u + 1.0, w + 1.0 - u) * R / (w * 0.25)) - r);
    return o;
  }
  if (kind < 17.5) {                            // Harbour warehouse: sawtooth with north lights
    float bays = kind < 16.5 ? 2.0 : 3.0, bw = w / bays, lx = fract(u / bw);
    o.cov = cover(u, 0.0, w) * underC(lx * bw, r, 0.0, R / bw);
    o.e = o.cov * (1.0 - smoothstep(0.0, 2.0, (1.0 - lx) * bw)) * 0.35;
    return o;
  }
  // Harbour lighthouse: a tapering tower, a glazed lantern, a cap.
  float t = clamp(r / (R * 0.8), 0.0, 1.0);
  float hw = mix(w * 0.17, w * 0.11, t);
  float bodyC = cover(u, w * 0.5 - hw, w * 0.5 + hw) * cover(r, 0.0, R * 0.8);
  float lantern = boxC(u, r, w * 0.5 - w * 0.115, w * 0.5 + w * 0.115, R * 0.8, R * 0.93);
  // The tall striped beacon fits inside the blueprint firework envelope.
  float cap = triC(u, r, w * 0.5, w * 0.14, R * 0.93, R * (kind > 18.5 ? 0.07 : 0.14));
  o.cov = max(bodyC, max(lantern, cap));
  o.e = lantern * 3.0;
  o.acc = bodyC * step(0.5, fract(t * 3.0)) * -1.0;   // painted bands (negative: darker)
  return o;
}

void main(){
  vec2 p = vPx;
  gPx = max(fwidth(vPx.x), 1e-3);
  float x0 = vA.x, top = vA.y, w = vA.z, h = vA.w, x1 = x0 + w;
  // Use the same outline for depth, side walls, crown and colour.
  // A first break exactly at the roof denotes a continuous chamfer.
  bool chamfer = vShoulders.z == top && vShoulders.w > top;
  float tiers = chamfer ? clamp((vShoulders.w - p.y) / (vShoulders.w - top), 0.0, 1.0)
      : step(max(top, p.y), vShoulders.z) + step(max(top, p.y), vShoulders.w);
  x0 += tiers * vShoulders.x;
  x1 -= tiers * vShoulders.y;
  w = x1 - x0;
  float sideW = vE.x, haze = vE.y, mat = vE.z, kind = vB.x, seed = vB.z, facade = vB.w;
  float display = facade == 1.0 ? 1.0 : 0.0;
  vec3 wallTop = vC.rgb, wallBot = vD.rgb;
  float floors = max(1.0, vC.a);
  if (uMode == 1) {
    // depth pre-pass for the light buffer: the silhouette only
    float inF = step(x0, p.x) * step(p.x, x1 + sideW) * step(top, p.y);
    if (inF < 0.5) discard;
    oColor = vec4(0.0, 0.0, 0.0, 1.0); return;
  }
  vec3 col = vec3(0.0); float cov = 0.0;
  float fy = clamp((p.y - top) / max(1.0, h), 0.0, 1.0);
  vec3 irr = irradiance(vScr);
  // street light rising from the promenade at the tower's foot
  float street = exp(-(uHorizon - p.y) / (uRes.y * 0.03));
  vec3 streetC = streetLight(vScr.x);
  float frontCov = cover(p.x, x0, x1) * edge(p.y - top);
  if (frontCov > 0.0) {
    // ---------------- front face
    vec3 alb = mix(wallTop, wallBot, fy);
    float n = vnoise(p * 0.45 + seed) - 0.5;
    if (mat < 0.5) {
      // Night glass: a dark mirror of the sky; each floor tilts a little.
      float fl = floor((p.y - top) / (h / floors));
      float tilt = (hash11(fl + seed) - 0.5) * uRes.y * 0.08;
      vec3 refl = skyAt(uHorizon - (p.y - top) * 0.35 - uRes.y * 0.05 + tilt);
      alb *= display > 0.5 ? 0.55 : 0.8;
      col = alb * uAmbient + refl * (display > 0.5 ? 0.05 : 0.09);
    } else {
      alb *= 1.0 + 0.08 * n;
      col = alb * uAmbient;
      // floor slabs read as faint shadow lines on stone and metal
      float fh = h / floors;
      float fl = fract((p.y - top) / fh);
      col *= 1.0 - 0.18 * (1.0 - smoothstep(0.0, 1.5 / fh, fl));
    }
    col += alb * irr * uSpill * (display > 0.5 ? 1.25 : 2.2);
    // A narrow cornice and its cast shadow tie the crown to the wall.
    float lip = min(w * 0.035, h / floors * 0.32);
    float below = p.y - top;
    col *= 1.0 - 0.48 * cover(below, lip, 2.0 * lip);
    col += (uSkyHorizon + uCrown * uCrownEnergy * 0.08) * cover(below, 0.0, lip);
    col += alb * streetC * street * 1.6;
    // moonlit rim on the edge that faces the key light
    float rimX = uLightRight > 0.5 ? (x1 - p.x) : (p.x - x0);
    col += uSkyHorizon * 0.35 * (1.0 - smoothstep(0.0, max(1.2, w * 0.012), rimX)) * (1.0 - fy * 0.6);
    // A pair of fluted corner piers catch the crown's downlight.
    if (facade == 5.0) {
      // Authored horizontal metal spandrels, distinct from stone piers.
      float pitch = max(1.0, h / floors * 4.0);
      float band = 1.0 - smoothstep(0.0, min(0.2, 1.5 / pitch), fract((p.y - top) / pitch));
      col += band * (uSkyHorizon * 0.28 + uCrown * uCrownEnergy * 0.10);
    }
    if (facade == 2.0) {
      float dx = min(p.x - x0, x1 - p.x);
      float width = min(0.035 * w, 0.22 * h / floors);
      float rib = cover(dx, 0.0, width);
      col += rib * uCrown * uCrownEnergy * (0.06 + 0.46 * exp(-fy * 6.0) + street);
    }
    // A recessed band of light under the exposed terrace parapets.
    if (chamfer && tiers > 0.0) {
      float edgeX = min(p.x - x0, x1 - p.x);
      col += uCrown * uCrownEnergy * 0.28 * cover(edgeX, 0.0, max(0.8, lip));
    } else if (!chamfer && vShoulders.w > top) {
      float ledge = p.y - vShoulders.w;
      if (p.y < vShoulders.w && vShoulders.z > top) ledge = p.y - vShoulders.z;
      float wing = max(cover(p.x, x0, x0 + vShoulders.x), cover(p.x, x1 - vShoulders.y, x1));
      col += wing * uCrown * uCrownEnergy * 0.55 * cover(ledge, 0.0, max(0.8, lip));
    }
    // the foot of the tower sits in its own shadow (ambient occlusion)
    col *= 0.75 + 0.25 * smoothstep(0.0, uRes.y * 0.02, uHorizon - p.y);
    cov = frontCov;
  }
  if (sideW > 0.0) {
    // ---------------- side face (pseudo-depth), its top edge receding
    float sx = (p.x - x1) / max(1.0, sideW);
    float st = top + sideW * 0.5 * (1.0 - sx);
    float slope = sideW * 0.5 / max(1.0, sideW);
    float c = edge((p.y - st) / length(vec2(1.0, slope))) * cover(p.x, x1, x1 + sideW);
    if (c > 0.0) {
      vec3 alb = mix(wallTop, wallBot, fy) * (mat < 0.5 ? 0.6 : 0.5);
      vec3 sc = alb * uAmbient * 0.6 + alb * irr * uSpill * 0.8 + alb * streetC * street;
      // Recessed stairwell on the return wall. Follow the receding
      // roofline and fade the bay out before its rails become subpixel.
      float pitch = h / floors;
      float detail = smoothstep(2.5, 6.0, min(sideW, pitch) / gPx);
      if (detail > 0.0) {
        float x = p.x - x1, y = p.y - st;
        float bay = cover(x, sideW * 0.24, sideW * 0.8);
        float floorId = floor(y / pitch);
        float pane = bay * cover(y - floorId * pitch, pitch * 0.14, pitch * 0.78);
        float room = hash11(seed + floorId * 3.1);
        float glow = 0.008 + 0.09 * smoothstep(0.7, 1.0, room);
        // A glass lift coasts to a stop at either end. Its clock is the
        // same seekable, reduced-motion-aware clock as the street lights.
        if (uLifts > 0.5 && floors >= 12.0 && hash11(seed + 17.0) < 0.32) {
          float phase = uTime * (0.028 + 0.016 * hash11(seed)) + hash11(seed + 33.0);
          float travel = smoothstep(0.08, 0.92, abs(fract(phase) * 2.0 - 1.0));
          float dy = y - mix(1.5 * pitch, h - 1.5 * pitch, travel);
          pane = bay * (0.48 + 0.52 * pane);
          glow = 0.005 + 0.58 * cover(dy, -0.44 * pitch, 0.44 * pitch);
        }
        vec3 lamp = mix(vec3(1.0, 0.58, 0.26), vec3(0.52, 0.75, 1.0), step(0.5, hash11(seed + 8.0)));
        sc *= 1.0 - detail * bay * 0.48;
        sc += detail * (uSkyHorizon * cover(x, 0.0, sideW * 0.14)
            + lamp * pane * glow * (display > 0.5 ? 0.38 : 1.0));
      }
      // Adjacent faces partition the seam; neither is a transparent overlay.
      col = (col * cov + sc * c) / (cov + c);
      cov = min(1.0, cov + c);
    }
  }
  if (p.y < top + max(1.0, 0.5 * gPx) && p.x >= x0 - w * 0.25 - 0.5 * gPx && p.x < x1 + w * 0.25 + 0.5 * gPx) {
    // ---------------- crown / roof
    float u = p.x - x0, r = top - p.y;
    float face = kind >= 100.0 ? -1.0 : 1.0;
    float rk = mod(kind, 100.0);
    if (display > 0.5 && rk > 3.5 && rk < 4.5) rk = 3.0;   // message towers: a calm setback
    // Evaluate the base of the crown just below its logical boundary as
    // well; partition coverage at the facade/roof junction without a gap.
    Roof rf = roofOf(u, max(r, 0.0), w, h, rk, vE.w, face, seed, display);
    float rcov = min(rf.cov, edge(r));
    if (rcov > 0.0 && cov < 1.0) {
      vec3 alb = wallTop * (rk > 17.5 ? 1.8 : 1.05);
      vec3 rc = alb * (uAmbient * 1.1 + irr * uSpill * 1.5) + uSkyUpper * 0.25;
      if (rk > 18.5 && r < vE.w * 0.8) {
        float pitch = vE.w * 0.8 / 3.0;
        float band = mod(r, pitch);
        rc += mix(vec3(0.09, 0.11, 0.11), vec3(0.13, 0.022, 0.01), step(pitch * 0.5, band));
        rc += vec3(0.8, 0.48, 0.19) * cover(u, w * 0.48, w * 0.52) * cover(band, pitch * 0.18, pitch * 0.32);
      }
      if (uSnow > 0.5 && rk > 13.5 && rk < 15.5) rc = mix(rc, vec3(0.06, 0.07, 0.1) + irr * 0.3, 0.85);
      // floodlit from below: each tier's foot burns, its top fades
      if (rf.f <= 1.0) rc += uCrown * uCrownEnergy * pow(1.0 - clamp(rf.f, 0.0, 1.0), 2.2) * (display > 0.5 ? 0.8 : 1.0);
      rc += uCrown * uCrownEnergy * 1.6 * rf.e + vec3(1.0, 0.85, 0.6) * 4.0 * max(0.0, rf.e - 1.0);
      if (rf.acc > 0.0) rc += uAccent * 2.2 * rf.acc;
      else rc *= 1.0 + 0.35 * rf.acc;
      float c = min(rcov, 1.0 - cov);
      col = (col * cov + rc * c) / (cov + c);
      cov += c;
    }
    // antenna mast and its blinking beacon
    if (vB.y > 0.0) {
      float mw = max(1.0, w * 0.018);
      // U19f: on a finial or a blade the mast starts at the crown's roofline
      // (the finial's tip; the blade's height at its middle), as in 2D.
      float mastBase = rk > 6.5 && rk < 7.5 ? vE.w : rk > 11.5 && rk < 12.5 ? vE.w * 0.575 : 0.0;
      float mc = cover(p.x, x0 + w * 0.5 - mw * 0.5, x0 + w * 0.5 + mw * 0.5) * cover(r, mastBase, vB.y);
      if (mc > 0.0) { col = mix(col, wallTop * 0.8 + uSkyUpper * 0.2, mc); cov = max(cov, mc); }
      vec2 bp = vec2(x0 + w * 0.5, top - vB.y);
      float blink = step(0.55, fract(uTime * 0.5 + hash11(seed) ));
      float bd = length(p - bp);
      float be = exp(-bd * bd / max(0.6, mw * mw * 0.6)) * blink;
      col += uBeacon * be * 6.0; cov = max(cov, min(1.0, be * 2.0));
    }
  }
  if (cov <= 0.0) discard;
  // air between us and the tower
  col = mix(col, skyAt(p.y), haze * uFog);
  oColor = vec4(col * cov, cov);
}
`;

// ---------------------------------------------------------------- windows
// One instance per window cell. vRect: pane x, y, w, h (px).
// vA: rgb (linear light colour), energy: 0 off, > 0 a lit room, < 0 a
// letter pane (the only per-frame data). vB: facade, seed, isDisplay, material.
// vC: frame px, haze, pier, balcony. vD: normalised column, row, floor from ground, z. vE: tower variation, adjacent face x, width and top.
export const WINDOW_FS = COMMON + /* glsl */ `
in vec2 vPx;
in vec2 vScr;
flat in vec4 vRect, vA, vB, vC, vD, vE;
out vec4 oColor;
uniform sampler2D uIrr, uNeighbour;
uniform vec3 uLayer;
uniform int uMode;       // 0 shade, 1 emission only
uniform float uSpill, uFog, uDetail;
uniform vec3 uLateRoom;  // U19i: a room switched on late (warm × the lit rooms' mean)

/** U19i: one city window in ~170 switches a room on and off on its own
 *  slow cycle (30–90 s, on for 30–70% of it, a 0.15 s fade), so the city
 *  keeps changing while the letter holds. Closed-form in uTime. */
float lateRoom(float seed){
  if (hash11(seed + 41.0) < 0.994) return 0.0;
  float T = 30.0 + 60.0 * hash11(seed + 43.0);
  float c = (uTime + hash11(seed + 47.0) * T) / T;
  float duty = 0.3 + 0.4 * hash11(seed + floor(c) * 1.7 + 53.0);
  float f = fract(c) * T, on = duty * T;
  return smoothstep(0.0, 0.15, f) * (1.0 - smoothstep(on, on + 0.15, f));
}

/** U19i: a television in a dark flat: cool light that changes level at
 *  each cut (every 0.6–2 s, eased over 0.15 s). No fast flicker. */
float tvLevel(float seed){
  float rate = 0.5 + 1.2 * hash11(seed + 61.0);
  float c = uTime * rate + hash11(seed + 67.0) * 10.0;
  float k = floor(c);
  float a = 0.35 + 0.65 * hash11(seed + k * 3.1), b = 0.35 + 0.65 * hash11(seed + (k - 1.0) * 3.1);
  return mix(b, a, smoothstep(0.0, 0.15 * rate, fract(c)));
}

// Tint has its own slower cut clock, but uses the same 150 ms envelope.
float tvTint(float seed){
  float c = uTime * 0.2, k = floor(c);
  float a = hash11(seed + k + 71.0), b = hash11(seed + (k - 1.0) + 71.0);
  return mix(b, a, smoothstep(0.0, 0.15 * 0.2, fract(c)));
}

// Interior mapping: a virtual room box behind the pane, seen along the
// view ray from a camera in front of the frame. Returns radiance factor.
vec3 room(vec2 uv, vec2 p, float seed, vec3 light, float paneH){
  vec3 eye = vec3(uRes.x * 0.5, uHorizon * 0.8, -uRes.y * 1.6);
  vec3 dir = normalize(vec3(p.x - eye.x, p.y - eye.y, -eye.z));
  float aspect = vRect.z / max(1.0, vRect.w);
  // room box in pane units (x across, y down, z into the room)
  vec3 lo = vec3(-0.45, -0.18, 0.0), hi = vec3(1.45, 1.55, 1.3 + 0.6 * hash11(seed + 1.0));
  vec3 o = vec3(uv, 0.0);
  vec3 d = vec3(dir.x / aspect, dir.y, dir.z * 1.0);
  vec3 tA = (lo - o) / d, tB = (hi - o) / d;
  vec3 tf = max(tA, tB);
  float t = min(min(tf.x, tf.y), tf.z);
  vec3 hp = o + d * t;
  vec3 wallC = mix(vec3(0.95, 0.86, 0.72), vec3(0.75, 0.8, 0.85), hash11(seed + 2.0));
  wallC = mix(wallC, vec3(0.9, 0.75, 0.6), step(0.75, hash11(seed + 5.0)));
  vec3 lamp = vec3(0.5, -0.1, hi.z * 0.45);
  float shade;
  vec3 alb;
  if (t == tf.z) {           // back wall
    alb = wallC;
    shade = 0.7 + 0.4 * (1.0 - clamp((hp.y + 0.18) / 1.73, 0.0, 1.0));
    // furniture against the back wall: a dark band (sofa / desk / shelf)
    float fx = hash11(seed + 3.0) * 1.2 - 0.2;
    float furn = step(fx, hp.x) * step(hp.x, fx + 0.5 + 0.4 * hash11(seed + 4.0)) * step(1.0 + 0.2 * hash11(seed + 6.0), hp.y);
    alb = mix(alb, vec3(0.18, 0.14, 0.12), furn * uDetail);
    // a picture or a second lamp
    float art = step(0.55, hash11(seed + 8.0)) * step(abs(hp.x - 0.7), 0.15) * step(abs(hp.y - 0.45), 0.12);
    alb = mix(alb, vec3(0.5, 0.35, 0.3), art * uDetail * 0.8);
  } else if (t == tf.y) {
    if (d.y < 0.0) {         // ceiling: the light itself
      alb = vec3(1.0);
      float ld = length((hp - lamp).xz);
      shade = 0.6 + 1.6 * exp(-ld * ld * 2.5);
    } else {                 // floor
      alb = mix(vec3(0.45, 0.3, 0.2), vec3(0.4, 0.4, 0.42), hash11(seed + 9.0));
      shade = 0.35;
    }
  } else {                   // side walls
    alb = wallC * 0.9;
    shade = 0.45 + 0.25 * (1.0 - clamp(hp.z / hi.z, 0.0, 1.0));
  }
  vec3 c = light * alb * shade;
  // curtains and blinds (drawn on the glass plane, lit from behind)
  float r = hash11(seed + 11.0);
  if (r < 0.22) {
    float cw = 0.25 + 0.35 * hash11(seed + 12.0);
    float side = r < 0.11 ? uv.x : 1.0 - uv.x;
    float folds = 0.85 + 0.15 * sin(uv.x * 14.0 + seed) * uDetail;
    vec3 fabric = mix(vec3(0.95, 0.75, 0.55), vec3(0.85, 0.85, 0.9), hash11(seed + 13.0));
    c = mix(c, light * fabric * 0.5 * folds, cover(side * vRect.z, -1.0, cw * vRect.z));
  } else if (r > 0.86) {
    float bh = 0.3 + 0.5 * hash11(seed + 14.0);
    float slat = mix(0.55, 0.5 + 0.12 * step(0.5, fract(uv.y * paneH / 2.2)), uDetail);
    c = mix(c, light * slat * 0.55, cover(uv.y * vRect.w, -1.0, bh * vRect.w));
  }
  return c;
}

void main(){
  vec2 p = vPx;
  // the ¼-resolution light pass keeps its 1 px edges (its energy is tuned)
  float fw = max(fwidth(vPx.x), 1e-3);
  gPx = uMode == 1 ? 1.0 : fw;
  float fr = vC.x;                         // frame width around the pane
  vec4 pane = vec4(vRect.xy + fr, vRect.zw - 2.0 * fr);
  float inPane = cover(p.x, pane.x, pane.x + pane.z) * cover(p.y, pane.y, pane.y + pane.w);
  vec2 uv = (p - pane.xy) / pane.zw;
  float kind = vA.a < 0.0 ? 2.0 : vA.a > 0.0 ? 1.0 : 0.0;
  float seed = vB.y, display = vB.z, mat = vB.w;
  // Keep a late room's original dark kind and blend its full lit radiance
  // into the glass. In particular, a TV must not disappear at fade start.
  float late = kind < 0.5 && display < 0.5 ? lateRoom(seed) : 0.0;
  float lit = kind > 0.5 ? 1.0 : late;
  vec3 light = late > 0.0 ? uLateRoom : vA.rgb * abs(vA.a);
  // Cool offices and warm flats share the existing occupancy and fade
  // clocks. Tint their light before both the spill and the colour pass.
  float facade = vB.x;
  if (kind < 1.5 && facade == 3.0) light = mix(light, luma(light) * vec3(0.68, 1.04, 1.45), 0.58);
  if (kind < 1.5 && facade == 4.0) light *= vec3(1.18, 0.91, 0.68);
  vec3 emit = vec3(0.0);
  if (kind > 1.5) {
    // A letter pane: a white-hot core burning out of the letter's own
    // colour (U19d). Only the core is bright enough to roll off to white;
    // the rim keeps the theme's hue, so a gold letter reads gold.
    vec2 q = abs(uv - 0.5) * 2.0;
    float m = max(q.x, q.y);
    float core = 1.0 - smoothstep(0.15, 1.0, m);
    emit = light * (0.78 + 0.35 * core) + vec3(luma(light)) * 0.3 * core * core;
  } else if (lit > 0.0) {
    float detail = uDetail * smoothstep(3.0, 10.0, pane.w / gPx);
    emit = room(clamp(uv, 0.0, 1.0), p, seed, light, pane.w) ;
    // small panes cannot show a room: keep its ceiling light and depth cue
    vec3 flat_ = light * (0.62 + 0.38 * (1.0 - uv.y));
    emit = mix(flat_, emit, detail);
    // Give even a narrow room a bright ceiling and a dark lower reveal.
    // A few brighter apartments break up the repeated office rows.
    if (display < 0.5) {
      float depth = uDetail * smoothstep(2.0, 6.0, pane.w / gPx);
      float lamp = hash11(seed + 81.0);
      float ceiling = 1.0 - smoothstep(0.0, 0.38, uv.y);
      emit *= mix(1.0, (0.95 + 1.85 * lamp * lamp) * (0.72 + 0.98 * ceiling), depth);
    }
  }
  if (uMode == 1) {
    oColor = vec4(emit * lit * inPane, 1.0);
    return;
  }
  vec3 irr = texture(uIrr, uvOf(vScr)).rgb;
  vec3 col;
  if (lit >= 1.0) {
    col = emit;
  } else {
    // Dark glass: a faint, floor-varying reflection of the sky; a few rooms
    // glow dimly from deep inside (a hallway, a screen).
    float v = hash11(seed + 21.0);
    vec3 refl = skyAt(uHorizon - (p.y - vRect.y) * 0.2 - uRes.y * (0.04 + 0.08 * v));
    col = refl * (display > 0.5 ? 0.04 : 0.08) + irr * (display > 0.5 ? 0.012 : 0.04);
    if (display < 0.5 && v > 0.93) col += vec3(0.25, 0.35, 0.6) * 0.035 * (0.7 + 0.3 * sin(uTime * 3.0 + seed));
    // U19i: a television: cool light thrown on the ceiling of a dark flat
    if (display < 0.5 && hash11(seed + 59.0) > 0.975) {
      vec3 tv = mix(vec3(0.45, 0.6, 1.0), vec3(0.8, 0.85, 1.0), tvTint(seed));
      col += tv * 0.11 * tvLevel(seed) * (0.6 + 0.4 * (1.0 - uv.y));
    }
    col = mix(col, emit, late);
  }
  // The frame: mullions on glass, a recessed reveal in stone. It catches
  // the light of its own pane and of the letters around it.
  vec3 frameAlb = mat < 0.5 ? vec3(0.06, 0.065, 0.075) : vec3(0.035, 0.03, 0.03);
  // On the message towers the mullions stay dark: each letter is a field
  // of separate panes, and the gaps are what keeps it legible.
  float spillK = display > 0.5 ? 0.45 : 3.0;
  vec3 frameC = frameAlb * (irr * uSpill * spillK + uSkyHorizon * 0.3) + light * lit * (kind > 1.5 ? 0.005 : 0.05);
  // lintel shadow above a stone window, a lit sill below
  if (mat > 0.5) {
    float above = cover(p.y, vRect.y, pane.y);
    float sill = cover(p.y, pane.y + pane.w, vRect.y + vRect.w);
    frameC *= 1.0 - 0.6 * above;
    frameC += light * lit * 0.12 * sill;
  }
  // A fractional pixel of an HDR letter can still saturate after tone
  // mapping, hiding the mullion when it falls between pixel centres.
  // Attenuate partial coverage as the peak rises above display white.
  // Keep both endpoints exact and fade out the correction for tiny panes
  // so dense text survives a camera pullback.
  if (kind > 1.5) {
    float peak = max(emit.r, max(emit.g, emit.b));
    float resolved = smoothstep(1.0, 3.0, min(pane.z, pane.w) / gPx);
    inPane /= 1.0 + (1.0 - inPane) * resolved * max(0.0, peak - 1.0);
  }
  col = mix(frameC, col, inPane);
  // Secondary facades, registered to the pane grid. Fade the small
  // profiles out as the camera pulls back instead of snapping to pixels.
  if (facade > 1.5 && facade < 4.5 && kind < 1.5) {
    float detail = smoothstep(1.5, 4.0, pane.z / gPx) * uDetail;
    vec2 cell = p - vRect.xy;
    float h = vRect.w, w = vRect.z;
    float variation = vE.x;
    float floorY = vD.y;
    float level = vD.z;
    vec3 trim = uSkyHorizon + vec3(0.012, 0.017, 0.026);
    if (facade == 2.0 && vC.z > 0.5 && level > 0.0) {
      // Recessed bays between stone piers, grazed by uplights at street level.
      float ridge = cover(cell.x, 0.0, w * 0.34);
      float lightK = 0.04 + 0.35 * exp(-floorY * 7.0) + 0.2 * exp(-level * 0.4);
      vec3 stone = mix(trim * 0.18, (uStreet * 7.0 + trim) * lightK, ridge);
      col = mix(col, stone, detail * 0.88);
    } else if (facade == 3.0) {
      // Coated glass reflects a broad sliver of sky across many floors.
      float x = variation > 0.5 ? vD.x : 1.0 - vD.x;
      float streak = 1.0 - smoothstep(0.0, 0.24, abs(x + 0.54 * floorY - 0.5 - 0.55 * variation));
      float tilt = 0.8 + hash11(level + 31.0) * 0.4;
      vec3 sky = (trim + vec3(0.007, 0.018, 0.028)) * tilt;
      col += sky * (0.14 + 1.05 * streak) * (1.0 - floorY) * (1.0 - lit) * inPane;
      float band = cover(cell.y, h * 0.04, h * 0.19);
      col += sky * band * detail * (mod(level + floor(variation * 7.0), 7.0) == 0.0 ? 1.1 : 0.12);
    } else if (facade == 4.0 && vC.w > 0.5) {
      // Projecting balcony, dark glass balustrade and thin metal handrail.
      float rail = cover(cell.y, h * 0.56, h * 0.66);
      float slab = cover(cell.y, h * 0.83, h);
      float post = cover(cell.x, 0.0, w * 0.17);
      col *= 1.0 - detail * cover(cell.y, h * 0.6, h) * (0.6 + 0.34 * post);
      col += detail * ((trim + uStreet * 0.36) * (rail + 0.52 * slab) + 0.14 * slab * emit * lit);
    }
    // Fold the adjacent tower's unblurred light buffer across the glass.
    // Project the source point through the same camera as the receiving
    // pane. Slightly different panel angles break up repeated bright rows.
    if (vE.z > 0.0 && level > 1.0 && lit < 1.0) {
      float x = vE.y + (1.0 - vD.x) * vE.z - (cell.x - 0.5 * w);
      float y = p.y + (vD.x - 0.5) * 0.09 * vE.z + (variation - 0.5) * h;
      vec2 q = vScr + (vec2(x, y) - p) * uLayer.x;
      if (y > vE.w && x > vE.y && x < vE.y + vE.z && q.x > 0.0 && q.x < uRes.x && q.y > 0.0 && q.y < uRes.y) {
        vec3 neighbour = texture(uNeighbour, uvOf(q)).rgb;
        float gloss = facade == 3.0 ? 0.44 : 0.12;
        col += min(neighbour, vec3(0.62)) * vec3(0.77, 0.9, 1.0)
             * gloss * detail * inPane * (1.0 - lit);
      }
    }
    // A two-storey shopfront. Share one awning across the bays, with
    // a shadowed entrance between the warm display cases.
    if (level < 2.0 && facade != 3.0 && variation > 0.3 && abs(vD.x - 0.5) < 0.24 + 0.15 * variation) {
      vec3 enamel = variation < 0.58 ? vec3(0.36, 0.046, 0.019) : vec3(0.015, 0.19, 0.19);
      vec3 warm = vec3(0.86, 0.43, 0.16);
      vec3 shop;
      if (level == 1.0) {
        float stripe = cover(cell.x, w * 0.15, w * 0.48);
        float valance = cover(cell.y, h * 0.41, h);
        shop = mix(col * 0.26, enamel + warm * stripe * 0.34, valance);
        shop += warm * cover(cell.y, h * 0.26, h * 0.39);
      } else {
        float door = abs(vD.x - 0.43) < 0.085 ? 0.21 : 1.0;
        float shelf = cover(cell.y, h * 0.56, h * 0.7);
        float bulb = 1.0 - smoothstep(0.0, 0.29, length(uv - vec2(0.5, 0.14)));
        shop = warm * inPane * (bulb + door * (0.87 - 0.6 * uv.y - 0.38 * shelf));
      }
      col = mix(col, shop, detail);
    } else if (level == 0.0 && abs(vD.x - (0.28 + variation * 0.44)) < 0.16 + 0.14 * variation) {
      float downlight = 1.0 - smoothstep(0.0, 0.55, uv.y);
      vec3 lobby = facade == 3.0 ? vec3(0.48, 0.7, 0.9) : 7.0 * uStreet;
      col += lobby * inPane * (0.12 + 0.92 * downlight) * detail;
    }
  }
  col = mix(col, skyAt(p.y), vC.y * uFog);
  oColor = vec4(col, 1.0);
}
`;

// Instanced street details, premultiplied. FAR_VS pads the logical bounds
// by one screen pixel to preserve both halves of the antialiased edge.
export const STREET_FS = COMMON + /* glsl */ `
in vec2 vPx;
flat in vec4 vA, vB;
out vec4 oColor;
void main(){
  gPx = max(fwidth(vPx.x), 1e-3);
  float alpha;
  if (vB.w == 0.0) {
    alpha = cover(vPx.x, vA.x, vA.z) * cover(vPx.y, vA.y, vA.w);
  } else {
    vec2 offset = vPx - vA.xy, segment = vA.zw - vA.xy;
    float t = clamp(dot(offset, segment) / max(dot(segment, segment), 1e-6), 0.0, 1.0);
    alpha = edge(vB.w - length(offset - t * segment));
  }
  oColor = vec4(vB.rgb, 1.0) * alpha;
}
`;

// ---------------------------------------------------------------- point lights
// vRect: quad; vA: centre x, y, radius x, radius y; vB: rgb × energy, shape
// (0 a soft point, 1 a beam, 2 a firework spark). vC: street flag (CPU
// only), spark halo share, spark white-hot core, 0.
export const LIGHT_FS = COMMON + /* glsl */ `
in vec2 vPx;
flat in vec4 vRect, vA, vB, vC, vD, vE;
out vec4 oColor;
void main(){
  if (vB.w > 1.5) {
    // a firework spark: a crisp square dot (the letters are written in
    // them) with a little air glow; its wide halo is the bloom.
    vec2 d = abs(vPx - vA.xy);
    float core = cover(d.x, -vA.z, vA.z) * cover(d.y, -vA.z, vA.z);
    float hot = cover(d.x, -vA.z * 0.5, vA.z * 0.5) * cover(d.y, -vA.z * 0.5, vA.z * 0.5) * vC.z;
    vec2 g = (vPx - vA.xy) / max(vA.w, 0.5);
    float halo = exp(-dot(g, g) * 2.0) * vC.y;
    oColor = vec4(vB.rgb * (core + halo) + vec3(luma(vB.rgb)) * hot, 0.0);
    return;
  }
  if (vB.w > 0.5) {
    // a beam in the air: from vA.xy, signed length vA.z, end half-width vA.w
    vec2 d = vPx - vA.xy;
    float L = abs(vA.z), along = d.x * sign(vA.z);
    float hw = 1.0 + vA.w * clamp(along / L, 0.0, 1.0);
    float across = d.y + along * 0.012;
    float e = step(0.0, along) * exp(-across * across / (hw * hw)) * exp(-along / (L * 0.7)) * (1.0 - smoothstep(0.75 * L, L, along));
    oColor = vec4(vB.rgb * e, 0.0);
    return;
  }
  vec2 d = (vPx - vA.xy) / vA.zw;
  float e = exp(-dot(d, d) * 2.0);
  oColor = vec4(vB.rgb * e, 0.0);
}
`;

// ---------------------------------------------------------------- water
export const WATER_FS = COMMON + /* glsl */ `
in vec2 vUv;
out vec4 oColor;
uniform sampler2D uScene;
uniform vec3 uWaterTop, uWaterBottom;
uniform vec2 uMoonPath; // screen x and disc radius, zero radius disables the path
uniform float uSquash, uReflect, uRough;
uniform vec4 uBoat; // screen x, waterline y, signed scale, crossing fade
uniform int uTaps;    // facet samples per pixel (quality)
uniform sampler2D uLampRow;  // street lamps and traffic, emission along x
uniform float uLampDot;

vec3 scene(vec2 p){ return texture(uScene, uvOf(p)).rgb; }

// U19d: water as a continuous ripple field, not a stack of hashed bands.
// Ripple crests are nearly horizontal and get thinner toward the horizon
// (perspective): phi counts the crests between the horizon and a row.
// Three wave trains, warped by slow noise so they break and wander, give
// each pixel a smooth slope. Across the crests (sy) the slope tilts the
// mirror up or down; along them (sx) it sways it sideways. Every quantity
// is continuous, so a reflection is stretched into vertical streaks and
// swayed, never cut into blocks. Trains whose crests would be thinner
// than ~2.5 px fade out (no moiré), so the far water stays a calm mirror.
const float BAND_A = 0.0018, BAND_B = 0.011;

void main(){
  vec2 p = vec2(vUv.x, 1.0 - vUv.y) * uRes;
  if (p.y < uHorizon) { oColor = vec4(scene(p), 1.0); return; }
  float d = p.y - uHorizon;
  float wH = max(1.0, uRes.y - uHorizon);
  float z = clamp(d / wH, 0.0, 1.0);
  vec3 base = mix(uWaterTop, uWaterBottom, smoothstep(0.0, 1.0, z));
  // crest spacing (px) here, and how many crests lie above this row
  float bh = uRes.y * (BAND_A + BAND_B * z);
  float phi = wH / (uRes.y * BAND_B) * log(1.0 + BAND_B * z / BAND_A);
  float X = p.x / (bh * 7.0);                   // crests are ~7× longer than apart
  float t = uTime;
  float w1 = vnoise(vec2(X * 0.45, phi * 0.07 + t * 0.04));
  float w2 = vnoise(vec2(X * 1.2 + 7.0, phi * 0.19 - t * 0.06));
  float ph1 = 6.28318 * (phi + 1.3 * w1 - t * 0.3);
  float ph2 = 6.28318 * (phi * 1.73 + 0.9 * w2 + X * 0.12 - t * 0.47);
  float ph3 = 6.28318 * (phi * 0.47 - X * 0.2 + 0.8 * w1 - t * 0.2);
  float a1 = smoothstep(2.0, 4.0, bh), a2 = smoothstep(2.0, 4.0, bh / 1.73), a3 = smoothstep(2.0, 4.0, bh / 0.47);
  float sy = 0.55 * a1 * cos(ph1) + 0.3 * a2 * cos(ph2) + 0.25 * a3 * cos(ph3);
  float sx = (vnoise(vec2(X * 0.8 + 3.0, phi * 0.45 + t * 0.25)) - 0.5) * 1.2 + 0.2 * a2 * sin(ph2);
  // A foreshortened Kelvin wake. Warp the sampled city reflection with
  // the slopes of both arms, then catch the light along breaking crests.
  float foam = 0.0, hull = 0.0;
  if (uBoat.w > 0.0) {
    vec2 trail = (p - uBoat.xy) / abs(uBoat.z);
    float bow = sign(uBoat.z) * trail.x;
    // A dark waterline under the cabin lights, with a raised bow and mast.
    if (abs(bow) < 13.0 && abs(trail.y) < 14.0) {
      gPx = 1.0 / abs(uBoat.z);
      float keel = cover(trail.y, -2.8, 0.3) * cover(bow, -10.0, 4.0 - trail.y * 1.1);
      float cabin = cover(trail.y, -6.2, -2.1) * cover(bow, -8.0, 0.9);
      float mast = cover(trail.y, -11.5, -3.0) * cover(bow, -0.36, 0.36);
      hull = max(keel, max(cabin, mast)) * uBoat.w;
    }
    float aft = -bow - 8.0;
    if (aft > 0.0 && aft < 138.0 && abs(trail.y) < 22.0) {
      float reach = smoothstep(0.0, 6.0, aft) * (1.0 - smoothstep(28.0, 138.0, aft)) * uBoat.w;
      float side = abs(trail.y) - 0.105 * aft - 0.6;
      float crest = side + (w2 - 0.5) * (0.7 + 0.018 * aft);
      float width = max(0.75 + aft * 0.012, 0.7 / abs(uBoat.z));
      float ridge = exp(-crest * crest / (width * width)) * reach;
      float train = smoothstep(0.0, 3.0, -side) * reach;
      float chop = vnoise(vec2(aft * 0.28 + t, trail.y * 1.4));
      float curl = sin(aft * 0.48 - t * 3.4 + 0.036 * trail.y * trail.y + 2.5 * chop);
      sy += sign(trail.y) * ridge * 0.75 + train * curl * 0.36;
      sx += sign(uBoat.z) * (ridge * 0.8 + train * curl * 0.4);
      foam = (ridge + train * max(0.0, curl) * 0.25) * (0.17 + 0.83 * chop * chop);
    }
  }
  // sideways sway, vertical tilt, and the vertical smear of a rough surface
  float tear = sx * uRes.y * (0.0012 + 0.012 * z) * uRough;
  float spread = uRes.y * (0.003 + 0.07 * z) * uRough;
  float streak = uRes.y * (0.003 + 0.05 * z) * uRough;
  // U19g: and a little sideways, growing away from the horizon, so the
  // grid of a lit facade's panes melts into strokes in its reflection
  float smear = uRes.y * 0.006 * z * uRough;
  float ry0 = uHorizon - d / uSquash + sy * spread;
  // stratified taps along the streak; a fixed per-pixel offset turns the
  // remaining steps into fine grain instead of repeated copies
  float jit = hash21(floor(p) + 0.5);
  float n = float(uTaps);
  vec3 acc = vec3(0.0);
  for (int i = 0; i < 8; i++) {
    if (i >= uTaps) break;
    float ry = ry0 + ((float(i) + jit) / n - 0.5) * streak;
    float rx = (fract(float(i) * 0.618034 + jit * 7.0) - 0.5) * smear;
    acc += scene(vec2(p.x + tear + rx, min(ry, uHorizon - 1.0)));
  }
  vec3 refl = acc / n;
  // crests that face the sky catch more of it: fine horizontal ripple lines
  float facing = 0.8 + 0.4 * smoothstep(-0.6, 0.9, sy);
  float fres = mix(0.6, 0.14, pow(z, 0.55)) * uReflect;
  vec3 col = base * 0.55 + refl * fres * facing;
  // Glitter: a street lamp is thousands of times brighter than a wall, so
  // the few facets tilted toward it are enough to draw a long column under
  // it. Crests catch it or not (dashes); columns sway, widen and fade with
  // distance from the shore. The unfaded wave phases are used here: a
  // flicker of sub-pixel crests reads as sparkle, not moiré.
  float gx = p.x + tear * 1.5;
  float xr = gx / uRes.x;
  float wcol = uLampDot * (0.4 + 3.0 * z) / uRes.x;
  // row 0 of uLampRow: the lamps, sharp (row 1 is their blurred pool)
  vec3 row = texture(uLampRow, vec2(xr, 0.25)).rgb * 0.4
           + (texture(uLampRow, vec2(xr - wcol, 0.25)).rgb + texture(uLampRow, vec2(xr + wcol, 0.25)).rgb) * 0.3;
  float facet = 0.6 * cos(ph1) + 0.4 * cos(ph2) + 0.5 * (vnoise(vec2(gx / (uRes.y * 0.006), phi * 0.6)) - 0.5);
  float dash = mix(1.0, smoothstep(0.1, 0.7, facet), smoothstep(0.0, uRes.y * 0.008, d));
  float fall = exp(-d / (uRes.y * 0.05 * uRough));
  col += row * dash * fall * 0.3 * uReflect;
  if (uMoonPath.y > 0.0) {
    float dx = (gx - uMoonPath.x) / (uMoonPath.y * (0.22 + 0.55 * z));
    float path = exp(-2.5 * dx * dx) * (4.0 * z * (1.0 - z));
    col += vec3(0.09, 0.14, 0.21) * path * dash * dash;
  }
  col += foam * (vec3(0.085, 0.13, 0.17) + min(refl, vec3(0.4)) * 0.58);
  col = mix(col, vec3(0.001, 0.003, 0.008), hull);
  oColor = vec4(col, 1.0);
}
`;

// ---------------------------------------------------------------- weather
// Rain streaks and snowflakes, lit by what is around them: the sky, the
// street, and the light field (a drop beside a letter glows its colour).
// vRect: quad. vA: segment start x, y, end x, y (screen px). vB: half
// width px, alpha, 0 rain / 1 snow, 0. vD.w: z.
export const PARTICLE_FS = COMMON + /* glsl */ `
in vec2 vPx;
in vec2 vScr;
flat in vec4 vRect, vA, vB, vC, vD, vE;
out vec4 oColor;
uniform sampler2D uIrr;
uniform vec3 uTint;      // the theme's weather colour (linear)
void main(){
  vec2 a = vA.xy, b = vA.zw, pa = vPx - a, ba = b - a;
  float h = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-4), 0.0, 1.0);
  float dist = length(pa - ba * h);
  float hw = vB.x;
  // coverage of a thin stroke or a small disc (sub-pixel strokes fade)
  float cov = clamp(hw + 0.5 - dist, 0.0, 1.0) * min(1.0, hw * 2.0 + 0.25);
  if (cov <= 0.0) discard;
  vec3 irr = texture(uIrr, uvOf(vScr)).rgb;
  float street = exp(-max(0.0, uHorizon - vPx.y) / (uRes.y * 0.08));
  // Blending happens in linear light, so a drop needs real radiance to read
  // as the light streak (or white flake) it is against the night sky.
  vec3 lit = vB.z > 0.5
    ? mix(uTint, vec3(0.92, 0.94, 1.0), 0.5) * 0.62 + irr * 3.0 + uStreet * street * 3.0
    : uTint * 0.2 + irr * 2.0 + uStreet * street * 3.0;
  float aa = vB.y * cov;
  oColor = vec4(lit * aa, aa);
}
`;

// Fog: soft horizontal bands of lit mist. vA: centre y, height, alpha, 0.
export const FOG_FS = COMMON + /* glsl */ `
in vec2 vPx;
flat in vec4 vRect, vA, vB, vC, vD, vE;
out vec4 oColor;
uniform vec3 uTint;
void main(){
  float t = 1.0 - abs(vPx.y - vA.x) / (vA.y * 0.5);
  float a = vA.z * clamp(t, 0.0, 1.0);
  vec3 c = uTint * 0.3 + uHaze * 2.0;
  oColor = vec4(c * a, a);
}
`;

// The near shore, painted once on a 2D canvas (railing, posts, trees,
// lamps) and composited here so it is graded with everything else.
export const FG_FS = COMMON + /* glsl */ `
in vec2 vPx;
flat in vec4 vRect, vA, vB, vC, vD, vE;
out vec4 oColor;
uniform sampler2D uTex;
vec3 lin(vec3 c){ return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(0.04045, c)); }
void main(){
  vec2 uv = (vPx - vRect.xy) / vRect.zw;
  vec4 t = texture(uTex, uv);
  oColor = vec4(lin(t.rgb) * t.a, t.a);
}
`;

// ---------------------------------------------------------------- bloom
export const DOWN_FS = /* glsl */ `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 oColor;
uniform sampler2D uSrc;
uniform vec2 uTexel;       // source texel size
uniform float uThreshold;  // < 0: no threshold
float luma(vec3 c){ return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
void main(){
  vec2 t = uTexel;
  vec3 a = texture(uSrc, vUv + t * vec2(-2, -2)).rgb, b = texture(uSrc, vUv + t * vec2(0, -2)).rgb, c = texture(uSrc, vUv + t * vec2(2, -2)).rgb;
  vec3 d = texture(uSrc, vUv + t * vec2(-2, 0)).rgb, e = texture(uSrc, vUv).rgb, f = texture(uSrc, vUv + t * vec2(2, 0)).rgb;
  vec3 g = texture(uSrc, vUv + t * vec2(-2, 2)).rgb, h = texture(uSrc, vUv + t * vec2(0, 2)).rgb, i = texture(uSrc, vUv + t * vec2(2, 2)).rgb;
  vec3 j = texture(uSrc, vUv + t * vec2(-1, -1)).rgb, k = texture(uSrc, vUv + t * vec2(1, -1)).rgb;
  vec3 l = texture(uSrc, vUv + t * vec2(-1, 1)).rgb, m = texture(uSrc, vUv + t * vec2(1, 1)).rgb;
  vec3 s;
  if (uThreshold >= 0.0) {
    // Karis average of the five 13-tap groups: one blazing texel cannot
    // flicker the whole bloom.
    vec3 g0 = (j + k + l + m) * 0.25, g1 = (a + b + d + e) * 0.25, g2 = (b + c + e + f) * 0.25;
    vec3 g3 = (d + e + g + h) * 0.25, g4 = (e + f + h + i) * 0.25;
    float w0 = 0.5 / (1.0 + luma(g0)), w1 = 0.125 / (1.0 + luma(g1)), w2 = 0.125 / (1.0 + luma(g2));
    float w3 = 0.125 / (1.0 + luma(g3)), w4 = 0.125 / (1.0 + luma(g4));
    s = (g0 * w0 + g1 * w1 + g2 * w2 + g3 * w3 + g4 * w4) / (w0 + w1 + w2 + w3 + w4);
    float br = max(s.r, max(s.g, s.b));
    float knee = uThreshold * 0.6;
    float soft = clamp(br - uThreshold + knee, 0.0, 2.0 * knee);
    soft = soft * soft / (4.0 * knee + 1e-4);
    s *= max(soft, br - uThreshold) / max(br, 1e-4);
  } else {
    s = (j + k + l + m) * 0.125 + (a + c + g + i) * 0.03125 + (b + d + f + h) * 0.0625 + e * 0.125;
  }
  oColor = vec4(s, 1.0);
}
`;

export const UP_FS = /* glsl */ `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 oColor;
uniform sampler2D uSrc;    // the smaller level
uniform sampler2D uBase;   // this level's downsample
uniform vec2 uTexel;
uniform float uMix;
uniform float uBaseK;
void main(){
  vec2 t = uTexel;
  vec3 s = texture(uSrc, vUv + t * vec2(-1, -1)).rgb + texture(uSrc, vUv + t * vec2(1, -1)).rgb
         + texture(uSrc, vUv + t * vec2(-1, 1)).rgb + texture(uSrc, vUv + t * vec2(1, 1)).rgb
         + 2.0 * (texture(uSrc, vUv + t * vec2(0, -1)).rgb + texture(uSrc, vUv + t * vec2(0, 1)).rgb
                + texture(uSrc, vUv + t * vec2(-1, 0)).rgb + texture(uSrc, vUv + t * vec2(1, 0)).rgb)
         + 4.0 * texture(uSrc, vUv).rgb;
  oColor = vec4(texture(uBase, vUv).rgb * uBaseK + s / 16.0 * uMix, 1.0);
}
`;

// ---------------------------------------------------------------- final
export const FINAL_FS = COMMON + /* glsl */ `
in vec2 vUv;
out vec4 oColor;
uniform sampler2D uScene;
uniform sampler2D uBloom;
uniform float uExposure, uBloomK, uVignette, uGrain;
uniform vec3 uShadowTint;
float shoulder(float x){ const float k = 0.6; return x <= k ? x : k + (1.0 - k) * (1.0 - exp(-(x - k) / (1.0 - k))); }
vec3 toSrgb(vec3 c){ return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }
void main(){
  vec2 p = vec2(vUv.x, 1.0 - vUv.y) * uRes;
  vec3 c = texture(uScene, vUv).rgb;
  vec3 b = texture(uBloom, vUv).rgb;
  // Compress dense overlapping halos in the letter interiors. Faint
  // scattered light in the sky and around isolated lamps stays intact.
  float bloom = uBloomK / (1.0 + 4.0 * uBloomK * luma(b));
  c = (c + b * bloom) * uExposure;
  // Tone map: a linear toe (dark values are designed, not crushed) and a
  // soft shoulder. Mostly hue-preserving, with a share per channel that
  // burns the very brightest light toward white, like film.
  // U19d: the hue-preserving part scales by the brightest channel, not by
  // luminance. Scaled by luminance, a warm highlight's red and green went
  // past 1 and clipped, so every letter, lamp and room read as cream white.
  // The per-channel share drops from 0.55 to 0.3; the white-hot centre of a
  // letter pane is now part of the emitter (WINDOW_FS).
  float M = max(c.r, max(c.g, c.b));
  vec3 hp = c * (shoulder(M) / max(M, 1e-5));
  vec3 pc = vec3(shoulder(c.r), shoulder(c.g), shoulder(c.b));
  c = mix(hp, pc, 0.3);
  c = min(c, vec3(1.0));
  // Grade: deep shadows lean toward the sky's hue.
  float s = 1.0 - smoothstep(0.0, 0.06, luma(c));
  c = mix(c, luma(c) * uShadowTint, s * 0.35);
  // Vignette (in linear light, gentle).
  vec2 q = vUv - 0.5; q.x *= uRes.x / uRes.y;
  c *= 1.0 - uVignette * 0.55 * smoothstep(0.25, 1.1, dot(q, q) * 2.2);
  vec3 o = toSrgb(clamp(c, 0.0, 1.0));
  // Grain at native resolution (never stretched) + triangular dither.
  float g = hash21(p + fract(uTime * 7.31) * 113.0) + hash21(p * 1.37 + 7.7) - 1.0;
  o += g * (uGrain * 0.05 + 1.0 / 255.0);
  oColor = vec4(o, 1.0);
}
`;

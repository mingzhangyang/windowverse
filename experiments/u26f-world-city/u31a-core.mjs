// U31a. Only the fixed synthetic U30c letter is accepted. No link, shader
// source, storage state or arbitrary resolution crosses this boundary.
export const sizes = ["320x568", "360x640", "390x693", "412x731", "414x736", "540x960", "640x1136", "1080x1920"];
export const effects = { text:"正文", ambient:"环境窗灯", bloom:"光晕", weather:"天气", reflection:"江面城市倒影" };
export const views = { final:"最终合成", depth:"相机深度", atlas:"窗格灯光图集" };
export const conditions = {
  clear:{kind:"clear", intensity:0}, rain:{kind:"light-rain", intensity:.6},
  snow:{kind:"snow", intensity:.8}, fog:{kind:"fog", intensity:.5},
};
export const initial = {
  version:1, seed:20261129, sample:"U30c-scroll", size:sizes[0], bodyMs:6000,
  camera:"track", weather:"clear", view:"final", off:[],
};
export function preset(value) {
  const valid = value && typeof value === "object" && !Array.isArray(value)
    && Object.keys(value).sort().join() === Object.keys(initial).sort().join()
    && value.version === initial.version && value.seed === initial.seed && value.sample === initial.sample
    && sizes.includes(value.size) && ["track","fixed"].includes(value.camera)
    && Number.isInteger(value.bodyMs) && value.bodyMs >= 0 && value.bodyMs < 11852
    && typeof value.weather === "string" && Object.hasOwn(conditions,value.weather)
    && typeof value.view === "string" && Object.hasOwn(views,value.view)
    && Array.isArray(value.off) && value.off.length === new Set(value.off).size
    && value.off.every(k => typeof k === "string" && Object.hasOwn(effects,k));
  if (!valid) throw Error("预设无效，请检查版本、画幅、时间和开关");
  return { ...value, off:[...value.off].sort() };
}

export function filterFrame(frame, off) {
  if (!off.includes("ambient") && !off.includes("text")) return frame;
  const lit = new Map([...frame.lit].filter(([,v]) => !off.includes(v.isText ? "text" : "ambient")));
  return { ...frame, lit,
    ...(off.includes("text") ? { textCount:0, maxTextBrightness:0 } : {}),
    ...(off.includes("ambient") ? { ambientCount:0, maxAmbientBrightness:0 } : {}) };
}

// The water pass samples mediumGlow and wideGlow even without bloom.
// Keep the chain alive. NO_BLOOM belongs ONLY in the final program.
export function shaderVariant(src, shader, view, off) {
  if (view === "depth") {
    const header = "#version 300 es\nprecision highp float;\nout vec4 pixel;\n";
    if (src === shader.solidFS || src === shader.shoreFS) return header +
      "void main(){ float z=1./gl_FragCoord.w; pixel=vec4(vec3(clamp(1.-z/2200.,0.,1.)),1.); }";
    if (src === shader.sky) return header + "void main(){pixel=vec4(0.,0.,0.,1.);}";
    if (src === shader.finish) return header +
      "uniform sampler2D scene; in vec2 uv; void main(){pixel=texture(scene,uv);}";
  }
  if (src !== shader.finish) return src;
  if (off.includes("reflection")) {
    // Keep sky colour, water, ripples and quay lamps. Cut only city reprojection.
    const line = /^ *image=mix\(image,\.7\*decode\(mirror\.rgb\),[^;]+;$/gm;
    if (src.match(line)?.length !== 1) throw Error("倒影着色器已变动");
    src = src.replace(line,"");
  }
  return off.includes("bloom") ? shader.withCosts(src,{bloom:false}) : src;
}

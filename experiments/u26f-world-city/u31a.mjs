import { prepare } from "../u30c-portrait/study.ts";
import { createRenderer } from "../../src/engine/renderer/world/renderer.ts";
import * as shaders from "../../src/engine/renderer/world/shaders.ts";
import { Lights } from "../../src/engine/renderer/world/lights.ts";
import { atlasWidth } from "../../src/engine/renderer/world/world.ts";
import { scrollOffsetAt, scrollPlacements, facadeColumns } from "../../src/engine/mapping/scroll.ts";
import { messagePanePairs, paneContrast } from "../../tests/e2e/paneContrast.ts";
import { preset, initial, effects, conditions, views, sizes, filterFrame, shaderVariant } from "./u31a-core.mjs";

const $ = id => document.getElementById(id);
const canvas = () => document.createElement("canvas");

// This detached canvas owns its context. Never patch a prototype or another
// renderer. Only intercept synchronous compilation of the initial programs.
function variant(c, view, off) {
  if (view === "final" && !off.includes("bloom") && !off.includes("reflection")) return createRenderer(c);
  const gl = c.getContext("webgl2",{alpha:false,antialias:false,depth:false,preserveDrawingBuffer:true});
  if (!gl) throw Error("需要 WebGL2");
  const own = Object.getOwnPropertyDescriptor(gl, "shaderSource");
  const original = gl.shaderSource;
  let found = false;
  gl.shaderSource = (s,src) => {
    if (src === shaders.finish) found = true;
    original.call(gl,s,shaderVariant(src,shaders,view,off));
  };
  try {
    const r = createRenderer(c);
    if (!found) { r.destroy(); throw Error("无法定位合成着色器"); }
    return r;
  } finally {
    if (own) Object.defineProperty(gl, "shaderSource", own);
    else delete gl.shaderSource;
  }
}

function atlas(out,world,frame) {
  const lamps = new Lights(world.indices);
  lamps.update(frame);
  out.width = atlasWidth;
  out.height = lamps.rows;
  const ctx = out.getContext("2d");
  const image = ctx.createImageData(out.width,out.height);
  // Alpha is packed data, not opacity. Show the decoded powers with
  // separate colours for text and ordinary lamps. Row zero is at the top.
  for (let i=0; i<lamps.bytes.length; i+=4) {
    const a = lamps.bytes[i+3], v = (a & 127)*2;
    image.data.set(a & 128 ? [v,.82*v,.44*v,255] : [.4*v,.7*v,v,255],i);
  }
  ctx.putImageData(image,0,0);
}

function probes(s,renderer,shot,t,bodyMs) {
  const u = s.engine.units[0], strip = u.strip;
  const offset = scrollOffsetAt(bodyMs/s.duration,"rtl",strip.cols,u.scrollFacadeLen);
  const { placements } = scrollPlacements(s.engine.city,strip,offset,"rtl");
  const { buildings, offsets } = facadeColumns(s.engine.city);
  const start = new Map(buildings.map((b,i)=>[b.id,offsets[i]]));
  const first = placements.filter(p => start.get(p.buildingId)+p.col-Math.floor(offset)<24);
  const rects = renderer.paneRects(shot,t,placements.map(p=>[p.buildingId,p.row,p.col].join(":")));
  const all = messagePanePairs(placements,rects);
  const wo = messagePanePairs(first,rects);
  return {all,wo};
}

function score(out,groups) {
  const w = out.width, h = out.height;
  const d = out.getContext("2d").getImageData(0,0,w,h).data;
  function one(pairs) {
    if (!pairs.length) return null;
    const c = paneContrast({w,h,d},pairs);
    const passed = Math.round(c.count*c.coverage);
    const noSample = pairs.filter(p=>!p).length;
    return {...c, passed, noSample, otherFailure:c.count-passed-noSample};
  }
  return { all:one(groups.all), wo:one(groups.wo) };
}

async function mount() {
  const s = await prepare("scroll"), e = s.engine;
  if (s.duration !== 11852 || e.config.seed !== initial.seed || e.openingMs !== 10000 ||
      e.effectiveWeather.kind !== "clear" || e.units[0].strip?.rows !== 24 ||
      e.units[0].scrollDirection !== "rtl") throw Error("U30c 基线发生变化");
  const c = canvas(), a = $("city"), b = canvas();
  let renderer, last, lost = false;
  c.addEventListener("webglcontextlost",()=>{lost=true;});
  function draw(p, out, frame, shot, t, off, view) {
    if (lost) throw Error("WebGL 上下文已丢失，请刷新页面");
    if (view === "atlas") { atlas(out,s.world,frame); return; }
    const key = [view,off.includes("bloom"),off.includes("reflection")].join();
    const [w,h] = p.size.split("x").map(Number);
    if (!renderer || key !== last) {
      renderer?.destroy();
      renderer = undefined;
      c.width = w; c.height = h;
      renderer = variant(c,view,off);
      renderer.setCity(e.city,s.world);
      last = key;
    }
    renderer.resize(w,h);
    const weather = view === "depth" || off.includes("weather") ? conditions.clear : conditions[p.weather];
    renderer.draw(frame,t,shot,false,weather,e.config.lighting.glow);
    const gl = renderer.gl;
    if (gl.isContextLost() || gl.getError() || gl.drawingBufferWidth!==w || gl.drawingBufferHeight!==h)
      throw Error("绘制失败或尺寸不符");
    out.width=w; out.height=h;
    out.getContext("2d",{willReadFrequently:true}).drawImage(c,0,0);
  }

  document.title = "U31a · 鎏金水岸";
  const article = document.querySelector("article");
  article.innerHTML = `<style>
  #pair {display:flex;align-items:flex-start;gap:12px;margin:16px auto}
  figure{margin:0;min-width:0;flex:1;text-align:center}
  figure canvas{display:block;width:100%;max-width:540px;margin:8px auto}
  figure canvas[data-atlas=true]{image-rendering:pixelated}
  #options{display:flex;gap:10px;flex-wrap:wrap;align-items:center}
  #options input{min-width:0} #options label,select,button{min-height:44px}
  #options label{display:inline-flex;gap:6px;align-items:center}
  select,input,textarea{font:16px system-ui;background:#101c31;color:inherit;border:1px solid #45526a}
  textarea{width:100%} #ms{width:6em} a{color:#ffdda1}
  </style><small>WINDOWVERSE　/　U31a　·　20261129</small>
  <h1>鎏金水岸 · 我想你了</h1><a href="/experiments/u26f-world-city/">回到 U26f</a>
  <p>正文从 10 秒开始。两侧共用同一帧。勾选的效果在右侧保留。</p>
  <div id="options">
  <label>画幅<select id="size"></select></label>
  <label>正文 ms<input id="ms" type="number" min="0" max="11851"></label>
  <label>镜头<select id="cam"><option value="track">导演 3</option><option value="fixed">固定正面</option></select></label>
  <label>天气<select id="weather"></select></label><label>右图<select id="view"></select></label>
  </div><section id="pair"><figure id="left">基线 · 全开</figure><figure id="right">候选</figure></section>
  <p id="status" role="status"></p>
  <nav><button id="reset">复位</button><button id="pngA">基线 PNG</button><button id="pngB">候选 PNG</button>
  <button id="save">导出预设</button><button id="load">导入下方 JSON</button></nav>
  <textarea id="json" rows="5" aria-label="预设 JSON"></textarea>`;
  $("left").append(a); $("right").append(b);
  for (const size of sizes) $("size").add(new Option(size,size));
  for (const [k,title] of Object.entries(views)) $("view").add(new Option(title,k));
  for (const [k,title] of Object.entries({clear:"晴",rain:"小雨",snow:"雪",fog:"雾"}))
    $("weather").add(new Option(title,k));
  for (const [k,title] of Object.entries(effects)) {
    const label=document.createElement("label");
    const box=Object.assign(document.createElement("input"),{type:"checkbox",id:"on-"+k});
    label.append(box,title); $("options").append(label);
  }
  function render(input) {
    const p = preset(input);
    const t = e.openingMs+p.bodyMs;
    const shot = p.camera==="track" ? s.track : "fixed";
    const frame = s.frame(p.bodyMs);
    draw(p,a,frame,shot,t,[],"final");
    const groups = probes(s,renderer,shot,t,p.bodyMs);
    const baseline = score(a,groups);
    draw(p,b,filterFrame(frame,p.off),shot,t,p.off,p.view);
    const candidate = p.view==="final" && !p.off.includes("text") ? score(b,groups) : null;
    b.dataset.atlas = String(p.view==="atlas");
    fit();
    const describe = c => c ? c.passed+"/"+c.count+"（无采样 "+c.noSample+"）" : "无样本";
    const summary = c => "整句 "+describe(c.all)+" · 我 "+describe(c.wo);
    const hint = p.view==="depth" ? "深度按相机距离映射，近白远黑，2200 截断" :
      p.view==="atlas" ? "原始图集位置，金色为正文，蓝色为环境，亮度为低七位" : "已隐藏正文";
    $("status").textContent = t+" ms · 基线 "+summary(baseline)+" ｜ "+(candidate ? summary(candidate) : hint);
    $("size").value=p.size; $("ms").value=p.bodyMs; $("cam").value=p.camera;
    $("view").value=p.view; $("weather").value=p.weather;
    for (const k in effects) $("on-"+k).checked=!p.off.includes(k);
    $("json").value=JSON.stringify(p);
    return {preset:p,showMs:t,weather:conditions[p.weather],baseline,candidate};
  }
  // Never enlarge a small frame with smoothing: it would blur the very gaps
  // being judged. When shrunk, keep the browser's filter so none drop out.
  function fit() {
    for (const out of [a,b]) {
      const plain = out.dataset.atlas !== "true";
      out.style.maxWidth = plain ? Math.min(540,out.width)+"px" : "";
      out.style.imageRendering = plain && out.clientWidth*devicePixelRatio >= out.width ? "pixelated" : "";
    }
  }
  const guard = fn => () => { try { fn(); } catch(err) { $("status").textContent=String(err); } };
  $("options").onchange=guard(()=>render({...initial,size:$("size").value,bodyMs:$("ms").valueAsNumber,
    camera:$("cam").value,weather:$("weather").value,view:$("view").value,
    off:Object.keys(effects).filter(k=>!$("on-"+k).checked)}));
  $("reset").onclick=guard(()=>render(initial));
  $("load").onclick=guard(()=>render(JSON.parse($("json").value)));
  function save(href,download) { Object.assign(document.createElement("a"),{href,download}).click(); }
  $("save").onclick=guard(()=>save("data:application/json;charset=utf-8,"+
    encodeURIComponent(JSON.stringify(preset(JSON.parse($("json").value)),null,2)),"u31a.json"));
  $("pngA").onclick=()=>save(a.toDataURL(),"baseline.png");
  $("pngB").onclick=()=>save(b.toDataURL(),"candidate.png");
  window.addEventListener("resize",fit);
  window.addEventListener("pagehide",()=>{renderer?.destroy();renderer=undefined;e.destroy();},{once:true});
  render(initial);
  window.u31a={render,a,b,initial,get gl(){ return renderer.gl; }};
}
mount().catch(err=>{document.querySelector("article").textContent=String(err);console.error(err);window.u31aError=String(err);});

import { CityLightEngineImpl, messageClearance } from "../../src/engine/engine";
import { createDefaultShowConfig } from "../../src/engine/config/showConfig";
import { CanvasRenderer } from "../../src/engine/renderer/renderer";
import { prepareGl, setRendererPreference } from "../../src/engine/renderer/gl/glSupport";
import { computeSceneGeometry } from "../../src/engine/renderer/sceneGeometry";
import { messagePanePairs, paneContrast } from "../../tests/e2e/paneContrast";
import { createCity, defaults } from "../u26-cinematic-city/city";
import { makeRenderer, type View } from "./renderer";

const main=document.querySelector("main")!;
const status=document.querySelector("p")!;
const slider=document.querySelector("input")!;
const play=document.querySelector<HTMLButtonElement>("#play")!;
const modes=document.querySelectorAll<HTMLButtonElement>("[data-mode]");
const width=1280, height=720;
const names=["Canvas 2D","生产 WebGL2","U26 · 2.5D","U26d · 3D"];
const stages=names.map(name=>{
  const fig=document.createElement("figure");
  const caption=document.createElement("figcaption");
  caption.textContent=name;
  const canvas=Object.assign(document.createElement("canvas"),{width,height});
  fig.append(canvas,caption);
  fig.hidden=main.children.length!==3;
  main.append(fig);
  return canvas;
});
const canvas=stages[3]!;
type Mode=View | "compare";

async function init(){
  const engine=new CityLightEngineImpl(undefined,true);
  const config=createDefaultShowConfig();
  config.scenes=[{text:"我想你了"}];
  config.camera.mode="fixed";
  Object.assign(config.playback,{mode:"whole",enter:"fade-in",hold:"static",exit:"fade"});
  await engine.load(config);
  const city=engine.city!;
  const geom=computeSceneGeometry(city,width,height,engine.theme);
  const clear=messageClearance(city,engine.units);
  let world=makeRenderer(canvas,city,geom,clear);
  let proto:ReturnType<typeof createCity>|undefined;
  let layered:WebGL2RenderingContext|null=null;
  const refs=stages.slice(0,2).map(c=>new CanvasRenderer(c));
  let mode:Mode="film";
  let playing=false,last=0,animation=0;
  let unavailable=false;
  const output=document.querySelector("output")!;
  // Callers share one in-flight setup, so a restore and a click on 对照
  // cannot build the 2.5D scene twice. Waiters resume in call order.
  let preparing:Promise<void>|undefined;
  function prepare(){
    if(proto) return Promise.resolve();
    return preparing??=(async()=>{
      setRendererPreference("webgl");
      await prepareGl(config.theme);
      layered=stages[2]!.getContext("webgl2",{alpha:false, antialias:false,preserveDrawingBuffer:true});
      if(!layered) throw Error("无法启动 2.5D 对照");
      if(layered.isContextLost()) throw Error("2.5D 上下文丢失，等待恢复");
      proto=createCity(layered,city,geom,clear);
    })().finally(()=>{preparing=undefined;});
  }
  function draw(ms:number,selection:Mode=mode){
    if(unavailable) throw Error("3D 上下文丢失");
    // Stage the same letter after the fly-through, leaving a long hold.
    const time=selection==="film" ? ms<7500 ? ms*.29 : 2175+(ms-7500)*.315 : ms;
    const {unit,frame}=engine.frameAt(time);
    if(selection==="compare"){
      refs.forEach((ref,i)=>{
        setRendererPreference(i?"webgl":"canvas2d");
        ref.renderFrame(city,frame,{timeMs:ms,camera:engine.cameraAtTime(ms),quality:0,theme:config.theme,
          weather:engine.effectiveWeather,clearTopRows:clear,bloom:engine.theme.post.bloom*(.35+.65*config.lighting.glow)});
        stages[i]!.nextElementSibling!.textContent=i && ref.backend!=="webgl2" ? "生产 · 回退 Canvas 2D" : names[i]!;
      });
      // While the 2.5D context is lost its panel keeps the last frame.
      if(proto && !layered?.isContextLost()) proto.draw(frame,{s:1,tx:0,ty:0},ms,defaults);
    }
    world.draw(frame,ms,selection==="compare"?"fixed":selection);
    output.value=(ms/1000).toFixed(2)+" s";
    return {unit,frame};
  }
  function redraw(){ if(!unavailable) draw(+slider.value); }
  function stop(){playing=false;cancelAnimationFrame(animation);play.textContent="播放";}
  function tick(now:number){
    slider.value=String(Math.min(+slider.max,+slider.value+now-last));
    last=now;
    redraw();
    if(+slider.value>=+slider.max) stop();
    else animation=requestAnimationFrame(tick);
  }
  let firstPlay=true;
  play.onclick=()=>{
    if(unavailable) return;
    if(playing){stop();return;}
    if(firstPlay || +slider.value>=+slider.max) slider.value="0";
    firstPlay=false;
    playing=true;
    play.textContent="暂停";
    last=performance.now();
    animation=requestAnimationFrame(tick);
  };
  slider.oninput=()=>{firstPlay=false;redraw();};
  const describe=()=>{
    const text={film:"15 秒航拍 · 穿过街区，抵达河岸",orbit:"拖动旋转或俯仰，滚轮缩放",fixed:"正面机位 · 字形与窗格对齐",compare:"同一城市与时间 · 左上至右下依次为 2D、生产 WebGL2、2.5D、3D"};
    status.textContent=text[mode]+"　/　"+(world.stats.hdr?"HDR":"RGBA8")+"　/　"+world.stats.windows+" 扇映射窗格";
  };
  // 四方对照 waits for the production renderer to load. A click made in the
  // meantime wins: the older request may neither switch views nor report.
  let request=0;
  for(const button of modes) button.onclick=async()=>{
    stop();
    const next=button.dataset.mode as Mode;
    const id=++request;
    if(next==="compare") {
      status.textContent="正在准备四方对照…";
      try {await prepare();} catch(e){if(id===request) status.textContent=String(e);return;}
      if(id!==request) return;
    }
    mode=next;
    firstPlay=mode==="film";
    slider.value=firstPlay?"10500":"4000";
    main.classList.toggle("grid",mode==="compare");
    stages.forEach((s,i)=>s.parentElement!.hidden=i!==3 && mode!=="compare");
    modes.forEach(b=>b.setAttribute("aria-pressed",String(b===button)));
    if(mode==="orbit") world.orbit.angle=-.58;
    canvas.style.cursor=mode==="orbit"?"grab":"default";
    describe();
    redraw();
  };
  canvas.onpointerdown=e=>{if(mode==="orbit") canvas.setPointerCapture(e.pointerId);};
  canvas.onpointermove=e=>{
    if(mode!=="orbit"||!canvas.hasPointerCapture(e.pointerId)) return;
    world.orbit.angle+=e.movementX*.005;
    world.orbit.altitude=Math.min(890,Math.max(60,world.orbit.altitude+e.movementY*1.7));
    redraw();
  };
  canvas.onwheel=e=>{
    if(mode!=="orbit") return;
    e.preventDefault();
    world.orbit.radius=Math.max(465,Math.min(1040,world.orbit.radius+e.deltaY*.45));
    redraw();
  };
  document.querySelector<HTMLButtonElement>("#full")!.onclick=()=>main.requestFullscreen();
  canvas.addEventListener("webglcontextlost",e=>{
    e.preventDefault();
    stop();
    unavailable=true;
    // Release the old renderer while its context is still lost. Deleting
    // the old handles after restore is invalid in the new GL context.
    world.destroy();
    status.textContent="3D 上下文丢失，等待恢复";
  });
  canvas.addEventListener("webglcontextrestored",()=>{
    const pose=world.orbit;
    world=makeRenderer(canvas,city,geom,clear);
    Object.assign(world.orbit,pose);
    unavailable=false;
    describe();redraw();
  });
  // The 2.5D panel of 四方对照 has its own context. Same rule as above:
  // free its handles while lost, rebuild after restore.
  stages[2]!.addEventListener("webglcontextlost",e=>{
    e.preventDefault();
    proto?.destroy();
    proto=undefined;
    if(mode==="compare"){stop();status.textContent="2.5D 上下文丢失，等待恢复";}
  });
  stages[2]!.addEventListener("webglcontextrestored",()=>{
    // Outside 四方对照, prepare() rebuilds it on the next visit.
    if(mode!=="compare") return;
    // The view may have changed while it rebuilt; only 四方对照 shows the result.
    prepare().then(()=>{if(mode==="compare"){describe();redraw();}},
      e=>{if(mode==="compare") status.textContent=String(e);});
  });
  describe();
  redraw();
  Object.assign(window,{u26d:{
    draw,canvas,config,font:engine.fontStatus,stats:()=>world.stats,get orbit(){return world.orbit;},
    async compare(){
      await prepare();
      const {unit}=draw(4000,"compare");
      if(unit?.kind!=="unit" || refs.some(r=>r.lastCameraClamp?.clamped)) throw Error("Unexpected framing");
      const pairs=messagePanePairs(unit.map.placements,geom.winGeom);
      const ctx=Object.assign(document.createElement("canvas"),{width,height}).getContext("2d",{willReadFrequently:true})!;
      const metrics=stages.map(c=>{
        ctx.drawImage(c,0,0);
        return paneContrast({w:width,h:height,d:ctx.getImageData(0,0,width,height).data},pairs);
      });
      return {metrics,images:stages.map(c=>c.toDataURL()),backends:refs.map(r=>r.backend)};
    },
  }});
}
init().catch(e=>{status.textContent=String(e);console.error(e);});

import { CityLightEngineImpl, messageClearance } from "../../src/engine/engine";
import { createDefaultShowConfig } from "../../src/engine/config/showConfig";
import { GOLD_LAYOUT } from "../../src/engine/city/city";
import { CanvasRenderer } from "../../src/engine/renderer/renderer";
import { prepareGl, setRendererPreference } from "../../src/engine/renderer/gl/glSupport";
import { computeSceneGeometry } from "../../src/engine/renderer/sceneGeometry";
import { createRenderer } from "./renderer";
import type { View } from "./camera";

const canvas=document.querySelector<HTMLCanvasElement>("#city")!;
const ref=document.querySelector<HTMLCanvasElement>("#ref")!;
const status=document.querySelector("p")!;
const slider=document.querySelector("input")!;
const output=document.querySelector("output")!;
const play=document.querySelector<HTMLButtonElement>("#play")!;
const buttons=document.querySelectorAll<HTMLButtonElement>("[data-view]");
const params=new URLSearchParams(location.search);
const height=Math.min(1440,Math.max(360,Math.round(Number(params.get("height"))||720)));
const width=Math.round(height*16/9);
for(const c of [canvas,ref]) {c.width=width; c.height=height;}
type Mode=View|"reference";

async function init(){
  const engine=new CityLightEngineImpl(undefined,true);
  const cfg=createDefaultShowConfig();
  cfg.city.layout=GOLD_LAYOUT;
  cfg.scenes=[{text:"我想你了"}];
  cfg.camera.mode="fixed";
  Object.assign(cfg.playback,{mode:"whole",enter:"fade-in",hold:"static",exit:"fade",holdMs:11500,loop:false});
  await engine.load(cfg);
  const city=engine.city!;
  const geom=computeSceneGeometry(city,width,height,engine.theme);
  const clear=messageClearance(city,engine.units);
  const reference=new CanvasRenderer(ref);
  let world=createRenderer(canvas);
  world.setCity(city,geom);
  let mode:Mode="film", lost=false, clock=0, request=0, firstPlay=true;
  function draw(ms:number,view:Mode=mode){
    if(lost) throw Error("上下文丢失");
    const sample=engine.frameAt(ms);
    if(view==="reference"){
      reference.renderFrame(city,sample.frame,{timeMs:ms,quality:0,theme:cfg.theme,clearTopRows:clear,
        camera:engine.cameraAtTime(ms),weather:engine.effectiveWeather,
        bloom:engine.theme.post.bloom*(.35+.65*cfg.lighting.glow)});
    } else world.draw(sample.frame,ms,view);
    return sample;
  }
  function refresh(){
    if(lost)return;
    const ms=+slider.value;
    draw(ms);
    output.value=(ms/1000).toFixed(2)+" s";
    const {instances,panes,draws}=world.stats;
    status.textContent=mode==="reference" ? (reference.backend==="webgl2"?"生产 WebGL2":"生产路径已回退 Canvas 2D")
      : (mode==="orbit"?"拖动改变机位，滚轮缩放　·　":"")+width+" × "+height+"　·　"+instances+" 个实体　·　"+panes+" 扇窗　·　"+draws+" 次绘制";
  }
  function stop(){cancelAnimationFrame(clock);clock=0;play.textContent="播放";}
  play.onclick=()=>{
    if(lost||clock){stop();return;}
    if(firstPlay||+slider.value>=15000) slider.value="0";
    firstPlay=false;
    const start=performance.now()-Number(slider.value);
    play.textContent="暂停";
    const step=(now:number)=>{
      slider.value=String(now-start);refresh();
      if(+slider.value>=15000) stop();
      else clock=requestAnimationFrame(step);
    };
    clock=requestAnimationFrame(step);
  };
  slider.oninput=()=>{stop();firstPlay=false;refresh();};
  for(const b of buttons) b.onclick=async()=>{
    stop();
    const id=++request, next=b.dataset.view as Mode;
    if(next==="reference"){
      setRendererPreference("webgl");
      await prepareGl(cfg.theme);
      if(id!==request||lost)return;
    }
    mode=next;
    for(const item of buttons) item.setAttribute("aria-pressed",String(item===b));
    canvas.style.display=mode==="reference"?"none":"block";
    ref.style.display=mode==="reference"?"block":"none";
    canvas.style.cursor=mode==="orbit"?"grab":"default";
    refresh();
  };
  canvas.onpointerdown=e=>{if(mode==="orbit")canvas.setPointerCapture(e.pointerId);};
  canvas.onpointermove=e=>{
    if(mode!=="orbit"||!canvas.hasPointerCapture(e.pointerId))return;
    const o=world.orbit;
    o.angle=Math.max(-.76,Math.min(.76,o.angle+e.movementX*.004));
    o.altitude=Math.max(105,Math.min(640,o.altitude+e.movementY*1.5));
    refresh();
  };
  canvas.onwheel=e=>{
    if(mode!=="orbit")return;
    e.preventDefault();
    const o=world.orbit;
    o.radius=Math.max(910,Math.min(1640,o.radius+e.deltaY*.56));refresh();
  };
  document.querySelector<HTMLButtonElement>("#full")!.onclick=()=>document.querySelector("main")!.requestFullscreen();
  canvas.addEventListener("webglcontextlost",e=>{
    e.preventDefault(); ++request; stop();lost=true;world.destroy();status.textContent="上下文丢失，等待恢复…";
  });
  canvas.addEventListener("webglcontextrestored",()=>{
    const last=world.orbit;
    world=createRenderer(canvas); world.setCity(city,geom);
    Object.assign(world.orbit,last);lost=false;refresh();
  });
  refresh();
  Object.assign(window,{u26e:{draw,canvas,ref,city,geom,clear,engine,reference,get world(){return world;},get lost(){return lost;}}});
}
init().catch(e=>{status.textContent=String(e);console.error(e);});

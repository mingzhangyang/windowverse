// Run from the repository root. Writes only local measurements and stills.
import { chromium } from "playwright";
import { mkdir, writeFile } from "node:fs/promises";
import { createServer } from "vite";
import { build } from "esbuild";
import { gzipSync } from "node:zlib";
import assert from "node:assert/strict";

const dir="test-results/u26e";
await mkdir(dir,{recursive:true});
const entries=["u26d-city-3d","u26e-golden-quay"];
const sizes={};
for(const name of entries){
  const {outputFiles:[file]}=await build({entryPoints:["experiments/"+name+"/renderer.ts"],
    bundle:true,format:"esm",target:"es2022",minify:true,write:false});
  sizes[name]={raw:file.contents.length,gzip:gzipSync(file.contents,{level:9}).length};
}
const server=await createServer({server:{host:"127.0.0.1",port:5186}});
await server.listen();
let browser;
try {
  browser=await chromium.launch({executablePath:process.env.CHROMIUM || undefined,
    args:process.env.HARDWARE ? [] : ["--use-angle=swiftshader","--enable-unsafe-swiftshader"]});
  const page=await browser.newPage();
  page.on("pageerror",e=>console.error(e));
  page.on("console",m=>{if(m.type()==="error")console.error(m.text());});
  // Inspect the handles owned by this canvas only, across scene swaps,
  // context restoration (new handles) and final disposal.
  await page.addInitScript(()=>{
    const tracked=new Map();
    const proto=WebGL2RenderingContext.prototype;
    for(const type of ["Buffer","Shader","Program","Texture","Framebuffer","Renderbuffer","VertexArray"]){
      const fn=proto["create"+type];
      proto["create"+type]=function(...args){
        const handle=fn.apply(this,args);
        if(this.canvas.id==="city"&&handle) tracked.set(handle,type);
        return handle;
      };
    }
    window.liveGL=()=>{
      const gl=document.querySelector("#city").getContext("webgl2");
      const live={};
      for(const [handle,type] of tracked) if(gl["is"+type](handle)) live[type]=(live[type]??0)+1;
      return live;
    };
  });
  const height=Number(process.env.HEIGHT||720);
  const samples=Number(process.env.SAMPLES||15);
  await page.goto(server.resolvedUrls.local[0]+"experiments/u26e-golden-quay/?height="+height);
  await page.waitForFunction(()=>window.u26e||document.querySelector("p").textContent.includes("Error"));
  if (!await page.evaluate(()=>!!window.u26e)) throw Error(await page.locator("p").textContent());
  await page.click('[data-view="reference"]');
  await page.waitForSelector("#ref",{state:"visible"});
  const report=await page.evaluate(async()=>{
    const api=window.u26e;
    const {canvas,world,engine,geom,ref,reference,draw}=api;
    const {messagePanePairs,paneContrast}=await import("/tests/e2e/paneContrast.ts");
    const gl=world.gl;
    const debug=gl.getExtension("WEBGL_debug_renderer_info");
    const gpu=debug ? gl.getParameter(debug.UNMASKED_RENDERER_WEBGL) : "unknown";
    const w=canvas.width,h=canvas.height;
    const ctx=Object.assign(document.createElement("canvas"),{width:w,height:h}).getContext("2d",{willReadFrequently:true});
    const views={};
    const images={};
    for(const [mode,time] of [["reference",4000],["fixed",4000],["film",4200],["film",12000]]){
      const {unit}=draw(time,mode);
      const src=mode==="reference"?ref:canvas;
      const key=mode+time;
      images[key]=src.toDataURL();
      ctx.drawImage(src,0,0);
      let rects=geom.winGeom;
      if(mode==="film"){
        // Project the original, unmodified message rectangles. Use the
        // common vertical slice of adjacent panes as in U19e.
        rects=new Map();
        function point(x,y){
          const p=world.cam.project((x-w/2)*720/h,(geom.horizon-y)*720/h,0);
          return {x:w/2+p.x*h/720,y:h/2-p.y*h/720};
        }
        for(const [id,r] of geom.winGeom){
          const l=point(r.x,r.y+r.h/2),right=point(r.x+r.w,r.y+r.h/2);
          const top=point(r.x+r.w/2,r.y),bottom=point(r.x+r.w/2,r.y+r.h);
          rects.set(id,{x:l.x,y:top.y,w:right.x-l.x,h:bottom.y-top.y});
        }
      }
      if(unit?.kind!=="unit")throw Error("Missing message");
      const pairs=messagePanePairs(unit.map.placements,rects);
      views[key]=paneContrast({w,h,d:ctx.getImageData(0,0,w,h).data},pairs);
    }
    // Hold the light atlas and camera still. This strip sees only water
    // between the two bridges, below the projected bank in the fixed gate.
    const frame=engine.frameAt(4000).frame;
    function water(ms){
      world.draw(frame,ms,"fixed");
      const row=new Uint8Array(4*256*8);
      gl.readPixels((w>>1)-128,Math.floor(.07*h),256,8,gl.RGBA,gl.UNSIGNED_BYTE,row);
      return row;
    }
    const start=water(4000), later=water(4500);
    const waterChange=start.reduce((sum,x,i)=>sum+Math.abs(x-later[i]),0)/(256*8*3);
    draw(4000,"fixed");
    const seek=images.fixed4000===canvas.toDataURL();
    draw(4000,"fixed");
    return {gpu,w,h,backend:reference.backend,images,views,seek,waterChange,stats:{...world.stats},initial:window.liveGL(),
      error:gl.getError(),font:engine.fontStatus.status};
  });
  const {images,...data}=report;
  for(const [key,url] of Object.entries(images)) await writeFile(dir+"/"+key+".png",Buffer.from(url.split(",")[1],"base64"));
  console.log(data);
  assert.equal(data.font,"loaded");
  assert.equal(data.backend,"webgl2");
  assert.equal(data.error,0);
  assert(data.seek);
  assert(data.waterChange>1,"water remained static at fixed lighting");
  assert.equal(data.stats.draws,6);
  assert.equal(data.stats.upload,0);
  data.bundle=sizes;
  data.browser=browser.version();
  if(process.env.FILM) {
    await mkdir(dir+"/frames",{recursive:true});
    for(let i=0;i<360;i++){
      const jpg=await page.evaluate(i=>{
        const {draw,canvas}=window.u26e;
        draw(i*1000/24,"film");
        return canvas.toDataURL("image/jpeg",.97).split(",")[1];
      },i);
      await writeFile(dir+"/frames/"+String(i).padStart(3,"0")+".jpg",Buffer.from(jpg,"base64"));
    }
  }
  if(samples>0) {
    data.timings=await page.evaluate(async n=>{
      const {canvas,ref,world,city,geom,clear,engine,draw,reference}=window.u26e;
      const {makeRenderer}=await import("/experiments/u26d-city-3d/renderer.ts");
      const c=Object.assign(document.createElement("canvas"),{width:canvas.width,height:canvas.height});
      // U26d divides the horizon by .78 to infer gate height. Supply its
      // nominal gate without altering any projected window coordinates.
      const old=makeRenderer(c,city,{...geom,horizon:c.height*.78},clear);
      const pixel=new Uint8Array(4);
      const paths=["production","u26d","u26e"];
      const out={};
      function sample(path,ms){
        const start=performance.now();
        if(path==="u26d")old.draw(engine.frameAt(ms).frame,ms,"fixed");
        else draw(ms,path==="production"?"reference":"fixed");
        const submitted=performance.now();
        if(path==="production"){
          ref.getContext("2d").getImageData(0,0,1,1);
          if(reference.backend!=="webgl2")throw Error("Unexpected fallback");
        } else {
          const gl=path==="u26d"?c.getContext("webgl2"):world.gl;
          gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel);
        }
        return [submitted-start,performance.now()-start].map(x=>Math.round(x*100)/100);
      }
      for(const path of paths) {
        out[path]=[];
        for(let i=0;i<3;i++)sample(path,3800+16*i);
      }
      for(let i=0;i<n;i++)for(let j=0;j<paths.length;j++){
        const path=paths[(i+j)%paths.length];
        out[path].push(sample(path,4000+16*i));
      }
      const result={};
      for(const path of paths){
        const stats=k=>{
          const sorted=out[path].map(row=>row[k]).sort((a,b)=>a-b);
          return {p50:sorted[Math.ceil(.5*n)-1],p95:sorted[Math.ceil(.95*n)-1]};
        };
        result[path]={submit:stats(0),sync:stats(1),raw:out[path]};
      }
      result.oldStats={...old.stats};
      old.destroy();
      return result;
    },samples);
    console.log(data.timings);
  }
  data.lifecycle=await page.evaluate(async()=>{
    const api=window.u26e;
    const {world,draw,canvas,city,geom,engine}=api;
    const {cityForShow}=await import("/src/engine/animation/schedule.ts");
    const {computeSceneGeometry}=await import("/src/engine/renderer/sceneGeometry.ts");
    const {gl}=world;
    const frames=[];
    for(let i=0;i<10;i++){
      const next=cityForShow({...engine.config,seed:i});
      world.setCity(next,computeSceneGeometry(next,canvas.width,canvas.height,next.blueprint.theme));
      draw(4000,"fixed");
      frames.push(window.liveGL());
    }
    world.setCity(city,geom);
    draw(4000,"fixed");
    const before=canvas.toDataURL();
    const ext=gl.getExtension("WEBGL_lose_context");
    const error=gl.getError();
    if(ext) await new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>reject(Error("context restore timeout")),15000);
      canvas.addEventListener("webglcontextlost",()=>setTimeout(()=>ext.restoreContext(),120),{once:true});
      canvas.addEventListener("webglcontextrestored",()=>{clearTimeout(timer);resolve();},{once:true});
      ext.loseContext();
    });
    draw(4000,"fixed");
    const same=before===canvas.toDataURL();
    const live=window.liveGL();
    api.world.destroy();
    return {switches:frames.length,stable:frames.every(f=>JSON.stringify(f)===JSON.stringify(live)),
      restored:!!ext,same,error,after:gl.getError(),remaining:window.liveGL()};
  });
  console.log(data.lifecycle,sizes);
  await writeFile(dir+"/report.json",JSON.stringify(data,null,2)+"\n");
  assert(data.lifecycle.stable && data.lifecycle.same && data.lifecycle.restored);
  assert.equal(data.lifecycle.error+data.lifecycle.after,0);
  assert.deepEqual(data.lifecycle.remaining,{});
  for(const m of Object.values(data.views)) assert(m.count>=20 && m.mean>.28 && m.coverage>=.8);
  assert(data.views.fixed4000.mean>=data.views.reference4000.mean,"fixed-view contrast fell below production");
  assert(sizes["u26e-golden-quay"].gzip<=32768);
}finally{
  await browser?.close();
  await server.close();
}

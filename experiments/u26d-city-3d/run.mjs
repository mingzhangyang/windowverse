// Run from the repo root after installing the isolated experiment dependencies.
import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { chromium } from "@playwright/test";
import { createServer } from "vite";

const dir="test-results/u26d";
await mkdir(dir,{recursive:true});
const server=await createServer({server:{host:"127.0.0.1",port:5197,hmr:false},logLevel:"error"});
let browser;
try {
  await server.listen();
  browser=await chromium.launch({
    executablePath:process.env.CHROMIUM,
    args:process.env.SWIFTSHADER?["--use-angle=swiftshader","--enable-unsafe-swiftshader"]:[],
  });
  const page=await browser.newPage();
  const errors=[];
  page.on("pageerror",e=>errors.push(String(e)));
  page.on("console",m=>{if(m.type()==="error"){errors.push(m.text());console.error(m.text());}});
  await page.goto(server.resolvedUrls.local[0]+"experiments/u26d-city-3d/");
  await page.waitForFunction(()=>window.u26d);
  assert.equal(await page.evaluate(()=>window.u26d.font.status),"loaded");
  if(process.env.FILM) {
    for(let i=0;i<360;i++) {
      const jpg=await page.evaluate(t=>{
        const {draw,canvas}=window.u26d;
        draw(t,"film");
        return canvas.toDataURL("image/jpeg",.97).split(",")[1];
      },1000*i/24);
      await writeFile(dir+"/frame-"+i+".jpg",Buffer.from(jpg,"base64"));
      if(i%24===0) console.log("Rendered",i,"of 360");
    }
  } else {
    // Hold the production GL chunk that 四方对照 waits for, then click 对照
    // and 正面. When the chunk arrives, the later choice must still stand.
    let release,held=false;
    const gate=new Promise(resolve=>{release=resolve;});
    const chunk=/\/src\/engine\/renderer\/gl\/glBackend\.ts/;
    await page.route(chunk,async route=>{held=true;await gate;await route.continue();});
    await page.locator('[data-mode="compare"]').click();
    for(let waited=0;!held;waited+=20) {
      assert(waited<10000,"四方对照 did not request the GL chunk");
      await new Promise(resolve=>setTimeout(resolve,20));
    }
    await page.locator('[data-mode="fixed"]').click();
    release();
    // compare() joins the pending setup and resumes after the stale click.
    await page.evaluate(()=>window.u26d.compare());
    await page.unroute(chunk);
    const view=await page.evaluate(()=>({
      pressed:[...document.querySelectorAll("[data-mode]")].filter(b=>b.getAttribute("aria-pressed")==="true").map(b=>b.dataset.mode),
      grid:document.querySelector("main").classList.contains("grid"),
      status:document.querySelector("p[role=status]").textContent,
    }));
    assert.deepEqual(view.pressed,["fixed"],"A stale 四方对照 request replaced 正面");
    assert(!view.grid && view.status.startsWith("正面机位"),"A stale request changed the view: "+view.status);
    const {images,...report}=await page.evaluate(async()=>{
      const api=window.u26d;
      const gl=api.canvas.getContext("webgl2");
      const debug=gl.getExtension("WEBGL_debug_renderer_info");
      const gpu=debug?gl.getParameter(debug.UNMASKED_RENDERER_WEBGL):"unknown";
      const result=await api.compare();
      return {...result,gpu,stats:api.stats(),config:api.config,error:gl.getError()};
    });
    assert.deepEqual(report.backends,["canvas2d","webgl2"]);
    assert.equal(report.error,0);
    report.browser=browser.version();
    report.staleCompareIgnored=true;
    for(const [i,img] of images.entries()){
      await writeFile(dir+"/"+["canvas","production","layers","three"][i]+".png",Buffer.from(img.split(",")[1],"base64"));
    }
    console.table(report.metrics);
    const m=report.metrics[3];
    assert(m.count>=20 && m.mean>.28 && m.coverage>=.80,"U19e pane contrast gate");
    // Seek away and back. Neither the cached environment nor visibility
    // changes for the fireworks may leave a history-dependent frame.
    const repeat=await page.evaluate(()=>{
      const api=window.u26d;
      api.draw(12700,"film");
      api.draw(4000,"fixed");
      return api.canvas.toDataURL();
    });
    assert(repeat===images[3],"Non-deterministic render");
    report.seek=true;
    await page.locator('[data-mode="orbit"]').click();
    const area=await page.locator("canvas").last().boundingBox();
    assert(area);
    await page.mouse.move(area.x+260,area.y+90);
    await page.mouse.down();
    await page.mouse.move(area.x+295,area.y+125);
    await page.mouse.up();
    const pose=await page.evaluate(()=>window.u26d.orbit);
    assert(pose.angle>-.58 && pose.altitude>330,"Orbit did not respond");
    await page.locator('[data-mode="fixed"]').click();
    const restored=await page.evaluate(()=>{
      const canvas=window.u26d.canvas;
      const gl=canvas.getContext("webgl2");
      const extension=gl.getExtension("WEBGL_lose_context");
      if(!extension) return null;
      return new Promise((resolve,reject)=>{
        const id=setTimeout(()=>reject(Error("Restore timed out")),30000);
        canvas.addEventListener("webglcontextlost",()=>setTimeout(()=>extension.restoreContext(),150),{once:true});
        canvas.addEventListener("webglcontextrestored",()=>{
          clearTimeout(id);
          resolve({img:canvas.toDataURL(),error:gl.getError()});
        },{once:true});
        extension.loseContext();
      });
    });
    if(restored) {
      assert.equal(restored.error,0);
      assert(restored.img===images[3],"Frame after restore differs");
    }
    report.restored=restored?true:null;
    const samples=await page.evaluate(()=>{
      const {draw,canvas}=window.u26d;
      const gl=canvas.getContext("webgl2"), pixel=new Uint8Array(4), raw=[];
      for(let i=-5;i<30;i++) {
        const start=performance.now();
        draw(4000+i*16,"fixed");
        gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel);
        if(i>=0) raw.push(performance.now()-start);
      }
      const sorted=raw.slice().sort((a,b)=>a-b);
      return {p50:sorted[14],p95:sorted[28],raw};
    });
    report.samples=samples;
    console.log(report.gpu,report.stats,samples.p50,samples.p95);
    // Lose the 2.5D panel while 四方对照 is open. Only the page's own handlers
    // may rebuild and redraw it: wait for its status to leave the lost state,
    // then read the displayed canvas without calling compare(), prepare() or draw().
    await page.locator('[data-mode="compare"]').click();
    await page.waitForFunction(()=>document.querySelector("main").classList.contains("grid"));
    const layered=await page.evaluate(()=>{
      const canvas=document.querySelectorAll("canvas")[2];
      const status=document.querySelector("p[role=status]");
      const gl=canvas.getContext("webgl2");
      const extension=gl.getExtension("WEBGL_lose_context");
      if(!extension) return null;
      const lost="2.5D 上下文丢失，等待恢复";
      return new Promise((resolve,reject)=>{
        const id=setTimeout(()=>reject(Error("2.5D panel not rebuilt: "+status.textContent)),30000);
        canvas.addEventListener("webglcontextlost",()=>{
          // The page's listener ran first and must have reported the loss.
          if(status.textContent!==lost) reject(Error("Loss not reported: "+status.textContent));
          setTimeout(()=>extension.restoreContext(),150);
        },{once:true});
        canvas.addEventListener("webglcontextrestored",()=>{
          const poll=()=>{
            if(status.textContent===lost) {requestAnimationFrame(poll);return;}
            clearTimeout(id);
            resolve({image:canvas.toDataURL(),error:gl.getError(),status:status.textContent});
          };
          poll();
        },{once:true});
        extension.loseContext();
      });
    });
    if(layered) {
      assert(layered.status.startsWith("同一城市与时间"),"Status after restore: "+layered.status);
      assert.equal(layered.error,0);
      assert(layered.image===images[2],"2.5D frame after restore differs");
    }
    report.layeredRestored=layered?true:null;
    await writeFile(dir+"/report.json",JSON.stringify(report,null,2)+"\n");
  }
  assert.deepEqual(errors,[]);
} finally {
  await browser?.close();
  await server.close();
}

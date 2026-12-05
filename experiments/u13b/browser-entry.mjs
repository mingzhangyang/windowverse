import { CityLightEngineImpl } from "../../src/engine/engine";
import { createDefaultShowConfig } from "../../src/engine/config/showConfig";
import { renderFrameExportCanvas } from "../../src/app/frameExport";
import { CASES, configFor, timeFor } from "../../scripts/u13a-cases.mjs";
import { setPilotAssets } from "./hybrid.mjs";
const runtime = { createDefaultShowConfig };
const names = {sky:"sky.webp",far:"far.webp",near:"near.webp",wall:"wall.webp",water:"water.webp",crown:"crown.svg"};
const canvas = (w,h) => Object.assign(document.createElement("canvas"), {width:w,height:h});
const raw = c => c.getContext("2d").getImageData(0,0,c.width,c.height).data;
async function hash(c) {
  const data = raw(c);
  const digest = await crypto.subtle.digest("SHA-256",data);
  return Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,"0")).join("");
}
async function loadAssets() {
  const start=performance.now();
  const values=await Promise.all(Object.entries(names).map(async ([key,name])=>{
    const img=new Image();
    img.src=new URL("assets/"+name,document.baseURI).href;
    await img.decode();
    if(!img.naturalWidth||!img.naturalHeight)throw Error("Empty asset "+name);
    if(key==="far"||key==="near"){
      const probe=canvas(img.naturalWidth,img.naturalHeight);
      const ctx=probe.getContext("2d");ctx.drawImage(img,0,0);
      const pixels=raw(probe);let clear=0,solid=0,bottom=0;
      for(let i=3;i<pixels.length;i+=4){if(pixels[i]===0)clear++;if(pixels[i]>128)solid++;if(i>=pixels.length-img.naturalWidth*4&&pixels[i]>128)bottom++;}
      if(!clear||!solid||bottom<img.naturalWidth*.98)throw Error("Invalid transparent, bottom-anchored skyline "+name);
    }
    return [key,img];
  }));
  return {images:Object.fromEntries(values),ms:performance.now()-start};
}
const flush=c=>c.getContext("2d").getImageData(0,0,1,1);
const next=()=>new Promise(resolve=>requestAnimationFrame(resolve));
async function blob(c,type) {
  const data=await new Promise(resolve=>c.toBlob(resolve,type,.92));
  if(!data||!data.size||data.type!==type)throw Error("Invalid "+type+" export");
  const image=await createImageBitmap(data);
  if(image.width!==c.width||image.height!==c.height)throw Error("Export dimensions changed");
  image.close();
  return data.size;
}
window.runPilot=async ({variant,key,width,height,coldOnly=false,record=false,measure=true})=>{
  const shot=CASES.find(s=>s.key===key);
  if(!shot)throw Error("Unknown fixture "+key);
  const asset=variant==="hybrid"?await loadAssets():{images:null,ms:0};
  setPilotAssets(asset.images);
  const c=canvas(width??shot.width,height??shot.height);
  document.body.append(c);
  const e=new CityLightEngineImpl(c);
  const cfg=configFor(runtime,shot);
  try {
    await e.load(cfg);
    e.quality.level=0;
    e.lowMotion=shot.lowMotion??false;
    const t=timeFor(e,shot);
    e.renderAt(t);flush(c);
    await next();await next();
    const firstFrameMs=performance.now();
    const resources=performance.getEntriesByType("resource").filter(x=>x.name.includes("/assets/")).map(x=>({name:x.name.split("/").at(-1),transferSize:x.transferSize,encodedBodySize:x.encodedBodySize,durationMs:x.duration}));
    if(coldOnly)return {firstFrameMs,assetLoadDecodeMs:asset.ms,resources};
    const still=await hash(c);
    const png=c.toDataURL("image/png").split(",")[1];
    const frame=e.lastFrame;
    const mapping=JSON.stringify(e.units.map(u=>({kind:u.kind,map:u.map,strip:u.strip,firework:u.firework})));
    const lit=JSON.stringify([...frame.lit]);
    const city=JSON.stringify(e.city);
    const cameras=[];
    // Same phase at golden time, plus seek around both ends and through camera motion.
    for(const f of [0,.25,.5,.75,1]) {
      const time=e.durationMs*f;
      e.renderAt(time);
      const pixels=raw(c);
      for(let i=3;i<pixels.length;i+=4)if(pixels[i]!==255)throw Error("Transparent edge during camera move");
      cameras.push({time,hash:await hash(c),camera:e.cameraAtTime(time)});
    }
    e.renderAt(t);
    if(await hash(c)!==still)throw Error("Seek changed pixels "+key);
    const exportMs=[];
    const exports=[];
    for(const scale of [1,2]){
      const start=performance.now();
      const off=await renderFrameExportCanvas(cfg,t,c.width,c.height,scale,{quality:0,reducedMotion:e.lowMotion});
      const size=await blob(off,"image/png"),jpegSize=await blob(off,"image/jpeg");
      if(scale===1&&await hash(off)!==still)throw Error("Stage and offscreen PNG pixels differ "+key);
      const direct=canvas(c.width*scale,c.height*scale),fresh=new CityLightEngineImpl(direct);
      try {
        await fresh.load(cfg);fresh.quality.level=0;fresh.lowMotion=e.lowMotion;fresh.renderAt(t);
        if(await hash(direct)!==await hash(off))throw Error("Independent export mismatch "+key);
      }finally{fresh.destroy();}
      exports.push({scale,pngBytes:size,jpegBytes:jpegSize});
    }
    const samples=[];
    if(measure){
      for(let i=0;i<5;i++){e.renderAt(t+i*16);flush(c);}
      for(let i=0;i<30;i++){const start=performance.now();e.renderAt(t+i*16);flush(c);samples.push(performance.now()-start);}
      for(let i=-1;i<10;i++){const start=performance.now();const off=await renderFrameExportCanvas(cfg,t,c.width,c.height,1,{quality:0,reducedMotion:e.lowMotion});await blob(off,"image/png");if(i>=0)exportMs.push(performance.now()-start);}
    }
    // Smoke-test browser capture of moving frames; not a substitute for
    // recorder UI, poster, Safari or real-device export review.
    let capture=null;
    if(record){
      if(typeof c.captureStream!=="function"||typeof MediaRecorder!=="function")throw Error("Capture unavailable");
      const stream=c.captureStream(15),chunks=[];
      try{
        const rec=new MediaRecorder(stream);
        const ended=new Promise((resolve,reject)=>{rec.onstop=resolve;rec.onerror=reject;rec.ondataavailable=ev=>chunks.push(ev.data);});
        rec.start();
        for(let i=0;i<12;i++){e.renderAt(t+i*67);await new Promise(r=>setTimeout(r,67));}
        rec.stop();await ended;
        const data=new Blob(chunks,{type:rec.mimeType});
        if(!data.size)throw Error("Empty recording");
        capture={bytes:data.size,mime:rec.mimeType};
      }finally{stream.getTracks().forEach(tr=>tr.stop());}
    }
    return {key,t,durationMs:e.durationMs,city,mapping,lit,hash:still,png,cameras,firstFrameMs,assetLoadDecodeMs:asset.ms,resources,samples,exportMs,exports,capture,textCount:frame.textCount,fireworkCount:frame.firework?.sparks.length??0};
  }finally{e.destroy();c.remove();setPilotAssets(null);}
};

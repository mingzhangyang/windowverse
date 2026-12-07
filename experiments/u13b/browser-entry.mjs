import { CityLightEngineImpl } from "../../src/engine/engine";
import { createDefaultShowConfig } from "../../src/engine/config/showConfig";
import { renderFrameExportCanvas } from "../../src/app/frameExport";
import { CASES, configFor, timeFor } from "../../scripts/u13a-cases.mjs";
import { setPilotOptions } from "./hybrid.mjs";
const runtime = { createDefaultShowConfig };
const names = {sky:"sky.webp"};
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
    return [key,img];
  }));
  return {images:Object.fromEntries(values),ms:performance.now()-start};
}
// Run once in a separate browser context, never in a timed cold trial.
window.validatePilotAssets=async ()=>{
  const {images,ms}=await loadAssets();
  const start=performance.now();
  // Opaque sky plate: every pixel must cover the background it replaces.
  const img=images.sky,probe=canvas(img.naturalWidth,img.naturalHeight),ctx=probe.getContext("2d");
  ctx.drawImage(img,0,0);
  const pixels=raw(probe);
  for(let i=3;i<pixels.length;i+=4)if(pixels[i]!==255)throw Error("Sky plate is not opaque");
  return {assetLoadDecodeMs:ms,validationMs:performance.now()-start};
};
const flush=c=>c.getContext("2d").getImageData(0,0,1,1);
const next=()=>new Promise(resolve=>requestAnimationFrame(resolve));
async function blob(c,type) {
  const data=await new Promise(resolve=>c.toBlob(resolve,type,.92));
  if(!data||!data.size||data.type!==type)throw Error("Invalid "+type+" export");
  const image=await createImageBitmap(data);
  try{if(image.width!==c.width||image.height!==c.height)throw Error("Export dimensions changed");}
  finally{image.close();}
  return data;
}
async function artifact(name,data){
  const base64=await new Promise((resolve,reject)=>{
    const reader=new FileReader();reader.onload=()=>resolve(String(reader.result).split(",")[1]);reader.onerror=()=>reject(reader.error);reader.readAsDataURL(data);
  });
  return {name,mime:data.type,bytes:data.size,base64};
}
// Decode and play a recording before handing its exact bytes to the runner.
async function verifyVideo(data,w,h){
  const video=document.createElement("video"),url=URL.createObjectURL(data);
  video.muted=true;video.preload="auto";
  let timer;
  try{
    await new Promise((resolve,reject)=>{
      timer=setTimeout(()=>reject(Error("Recording decode timeout")),10000);
      video.onloadeddata=resolve;video.onerror=()=>reject(Error("Recording decode failed"));video.src=url;
    });
    clearTimeout(timer);
    if(video.videoWidth!==w||video.videoHeight!==h||video.readyState<2)throw Error("Recording dimensions/decode mismatch");
    await new Promise((resolve,reject)=>{
      timer=setTimeout(()=>reject(Error("Recording playback timeout")),10000);
      video.ontimeupdate=()=>{if(video.currentTime>0)resolve();};
      video.onerror=()=>reject(Error("Recording playback failed"));
      video.play().catch(reject);
    });
  }finally{clearTimeout(timer);video.pause();video.removeAttribute("src");video.load();URL.revokeObjectURL(url);}
}
window.runPilot=async ({variant,key,width,height,coldOnly=false,record=false,measure=true,retain=false,sweep=false})=>{
  if(retain&&(coldOnly||measure))throw Error("Evidence must be collected outside timed trials");
  const files=[];
  const shot=CASES.find(s=>s.key===key);
  if(!shot)throw Error("Unknown fixture "+key);
  if(!["procedural","sky-only","hybrid"].includes(variant))throw Error("Unknown pilot variant "+variant);
  const asset=variant!=="procedural"?await loadAssets():{images:null,ms:0};
  setPilotOptions(asset.images,variant==="hybrid");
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
      if(retain)files.push(await artifact("camera-"+Math.round(f*100)+".png",await blob(c,"image/png")));
    }
    e.renderAt(t);
    const repeated=await hash(c);
    if(repeated!==still)throw Error(`Seek changed pixels ${key} (${variant}, ${c.width}x${c.height}): ${still} != ${repeated}`);
    const exportMs=[],exportRenderMs=[];
    const exports=[];
    for(const scale of [1,2]){
      const off=await renderFrameExportCanvas(cfg,t,c.width,c.height,scale,{quality:0,reducedMotion:e.lowMotion});
      const pngBlob=await blob(off,"image/png"),jpegBlob=await blob(off,"image/jpeg");
      if(retain){files.push(await artifact("export-"+scale+"x.png",pngBlob),await artifact("export-"+scale+"x.jpg",jpegBlob));}
      if(scale===1&&await hash(off)!==still)throw Error("Stage and offscreen PNG pixels differ "+key);
      const direct=canvas(c.width*scale,c.height*scale),fresh=new CityLightEngineImpl(direct);
      try {
        await fresh.load(cfg);fresh.quality.level=0;fresh.lowMotion=e.lowMotion;fresh.renderAt(t);
        if(await hash(direct)!==await hash(off))throw Error("Independent export mismatch "+key);
      }finally{fresh.destroy();}
      exports.push({scale,pngBytes:pngBlob.size,jpegBytes:jpegBlob.size});
    }
    const samples=[];
    if(measure){
      for(let i=0;i<5;i++){e.renderAt(t+i*16);flush(c);}
      // Held frame by default; sweep renders 60 frames across the whole shot so
      // camera-dependent caches are exercised as the camera actually moves.
      for(let i=0;i<(sweep?60:30);i++){const time=sweep?e.durationMs*i/59:t+i*16;const start=performance.now();e.renderAt(time);flush(c);samples.push(performance.now()-start);}
      // Total export time, split into render and PNG encode: a richer image
      // encodes more slowly even when rendering costs the same.
      for(let i=-1;i<10;i++){const start=performance.now();const off=await renderFrameExportCanvas(cfg,t,c.width,c.height,1,{quality:0,reducedMotion:e.lowMotion});flush(off);const mid=performance.now();await blob(off,"image/png");if(i>=0){exportMs.push(performance.now()-start);exportRenderMs.push(mid-start);}}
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
        await verifyVideo(data,c.width,c.height);
        const format=data.type.split(";")[0],ext=format==="video/webm"?"webm":format==="video/mp4"?"mp4":null;
        if(!ext)throw Error("Unsupported recording format "+data.type);
        if(retain)files.push(await artifact("motion."+ext,data));
        capture={bytes:data.size,mime:data.type};
      }finally{stream.getTracks().forEach(tr=>tr.stop());}
    }
    return {key,t,durationMs:e.durationMs,city,mapping,lit,hash:still,png,cameras,files,firstFrameMs,assetLoadDecodeMs:asset.ms,resources,samples,exportMs,exportRenderMs,exports,capture,textCount:frame.textCount,fireworkCount:frame.firework?.sparks.length??0};
  }finally{e.destroy();c.remove();setPilotOptions(null);}
};

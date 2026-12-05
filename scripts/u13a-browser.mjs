import * as base from "./base.mjs";
import * as head from "./head.mjs";
import { PERF_PROFILES } from "./u13a-cases.mjs";
import { benchmarkPair } from "./u13a-perf.mjs";
const makeCanvas=(w,h)=>Object.assign(document.createElement("canvas"),{width:w,height:h});
const encodePNG=c=>new Promise((resolve,reject)=>c.toBlob(b=>b?resolve(b):reject(Error("PNG encode failed")),"image/png"));
const run=document.querySelector("#run"), download=document.querySelector("#download"), result=document.querySelector("#result");
let report;
run.onclick=async()=>{
  run.disabled=true;download.disabled=true;result.textContent="Measuring both engine versions…";
  try{
    const profile=PERF_PROFILES.find(p=>p.id===document.querySelector("#profile").value);
    const rows=await benchmarkPair(base,head,makeCanvas,encodePNG,[profile]);
    const source=await (await fetch("./source.json")).json();
    report={...source,backend:"browser Canvas2D",userAgent:navigator.userAgent,dpr:devicePixelRatio,hardwareConcurrency:navigator.hardwareConcurrency,viewport:{width:innerWidth,height:innerHeight},deviceMemory:navigator.deviceMemory,recordedAt:new Date().toISOString(),rows};
    result.textContent=JSON.stringify(report,null,2);download.disabled=false;
  }catch(e){result.textContent=String(e);}finally{run.disabled=false;}
};
download.onclick=()=>{
  const url=URL.createObjectURL(new Blob([JSON.stringify(report,null,2)],{type:"application/json"}));
  const a=document.createElement("a");a.href=url;a.download="u13a-device-baseline.json";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
};
